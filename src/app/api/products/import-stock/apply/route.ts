import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { leerProductosProtegidos } from "@/lib/costo-editado";
import { naceConMargenDefault } from "@/lib/gasto-adm";
import {
  calcularValorMayorista,
  margenMayoristaDesdeContado,
} from "@/lib/margen-mayorista";
import { getTasasCambio, TASAS_DEFAULT, TasasCambio } from "@/lib/tasas-cambio";
import { guardarStockPorSucursal, type GuardarSaldosResultado } from "@/lib/stock-sucursal"; // Task 98
import { registrarImportacionStock } from "@/lib/stock-import-log"; // Task 105
import { esCodigoBajoSinSaldo } from "@/lib/regla-codigo-saldo";
import { eliminarQuemaDescontinuadoSinStock } from "@/lib/regla-quema-descontinuado";
import {
  leerEliminadosPorEtiqueta,
  olvidarEliminadosPorEtiqueta,
} from "@/lib/productos-eliminados-etiqueta";
import { Prisma } from "@prisma/client";
import {
  computeDbMarginStats,
  pickPromedio,
  computeDbSafraStats,
  pickSafraPromedio,
  formatSafra,
  type MarginStats,
  type SafraStats,
} from "../../import-margins/shared";

// ─────────────────────────────────────────────────────────────
// POST /api/products/import-stock/apply
// Recibe: JSON { nuevos: [...], actualizados: [...] }
// Aplica:
//   - Para cada item en `nuevos`: CREATE nuevo Product (sku/name/referencia/
//     subGrupo/stock/costProd + MÁRGENES AUTOMÁTICAS + SAFRA automática)
//   - Para cada item en `actualizados`: UPDATE SOLO costo (COSTO GS) + stock.
//     REGLA DE ORO (pedido del usuario): al importar y re-importar, lo ÚNICO
//     que se actualiza en un producto existente es el COSTO y el STOCK.
//     Márgenes, porcentajes, precios editados, descripciones, SAFRA,
//     fabricante, etiquetas… TODO lo demás queda intocado. Lo único que
//     cambia en cascada son los campos AUTOMÁTICOS de la cadena de costos
//     (sub-costo, Costo Prod., cuotas y precios), que se recalculan con las
//     mismas márgenes que el producto ya tenía — idéntico a cuando el admin
//     edita la celda COSTO GS a mano en la tabla.
//   - REGLA NUEVA (costos editados por el admin): los productos que tienen
//     algún costo editado a mano y guardado por el admin (registrado en la
//     tabla aparte CostoEditado) NUNCA reciben costo de la planilla: solo se
//     les actualiza el STOCK. Así el costo que el admin fijó queda siempre
//     igual aunque el Excel traiga otro — esas celdas se pintan de DORADO
//     VIBRANTE en la tabla.
//
// ─── OPTIMIZACIÓN CRÍTICA (anti-timeout de Vercel Hobby 10s) ───
// En vez de hacer 1 operación de DB por producto (2000+ ops = timeout),
// usamos operaciones SQL BULK:
//   1. Una sola consulta findMany para saber qué SKUs ya existen (1 round trip)
//   2. Una sola operación createMany para TODOS los productos nuevos (1 round trip)
//   3. Para updates, SQL crudo con CASE WHEN en lotes de 200 (1 round trip por lote)
//
// Total round trips: ~12 para 2000 productos (vs 2000+ antes).
// Tiempo esperado: ~2-3 segundos (vs 60s+ antes).
// ─────────────────────────────────────────────────────────────

interface NuevoItem {
  sku: string;
  name: string | null;
  referencia: string | null;  // ← Codigo Fabrica del Excel
  subGrupo: string | null;
  // Task 155/157: PROVEEDOR y MARCA del Excel (columnas "Proveedor"/"Marca").
  // Al crear el código nuevo → Product.fabricante (columna PROVEDOR) y
  // Product.marca. En productos existentes solo se completan si están vacíos.
  proveedor?: string | null;
  marca?: string | null;
  stock: number;
  costProd: number | null;
}

interface ActualizadoItem {
  sku: string;
  nameActual: string | null;
  stockActual: number;
  stockNuevo: number;
  // COSTO GS actual en la BD (informativo, viene del preview)
  costoActual?: number | null;
  // Costo que trae el Excel (COSTO UNIT. ULTIMA COMPRA). null/0 = la fila no
  // trae costo → ese producto solo actualiza stock (nunca se borra el costo).
  costoNuevo?: number | null;
  // Task 157: PROVEEDOR/MARCA. Se completan SOLO cuando el campo de la BD está
  // vacío (null/"") y el Excel trae valor. Nunca pisan un dato ya cargado.
  proveedor?: string | null;
  marca?: string | null;
}

interface ApplyBody {
  nuevos: NuevoItem[];
  actualizados: ActualizadoItem[];
  // ─── Task 98 (OPCIONAL, pedido del dueño): reparto del saldo por SUCURSAL ───
  // { sku: { "CENTRAL": 3, "KATUETE": 1, ... } }. Lo manda el preview de la
  // MISMA planilla (columna SUCURSAL del ERP). Si no viene (cliente viejo o
  // planilla sin esa columna) NO se toca nada por sucursal — exactamente
  // igual que antes. CENTRAL = depósito central; el resto, sucursales.
  stockPorSucursal?: Record<string, Record<string, number>>;
}

// Tamaño de lote para SQL bulk UPDATE con CASE WHEN.
const UPDATE_BATCH_SIZE = 200;
// Lote más chico para el update de costo+cadena (45 columnas por producto).
const COST_UPDATE_BATCH_SIZE = 100;

// ─────────────────────────────────────────────────────────────
// Valor de una columna numérica para el CASE del update de costo.
//
// IMPORTANTE (bug 42804 "column rsToGs is of type double precision but
// expression is of type text"): Prisma manda los parámetros NULL con tipo
// TEXTO, y Postgres termina armando el CASE entero como TEXT → rechaza la
// asignación a una columna double precision y TODO el lote de costo falla
// (por eso los costos no se actualizaban). Solución: los NULL van como
// literal NULL (sin parámetro) y los valores SIEMPRE como número, nunca
// como texto.
// ─────────────────────────────────────────────────────────────
function valorNumericoSql(v: unknown): Prisma.Sql | number {
  if (v === null || v === undefined || v === "") return Prisma.raw("NULL");
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return Prisma.raw("NULL");
  return n;
}

// ─────────────────────────────────────────────────────────────
// recalcExistingWithNewCostGs: recalcula la cadena de costos de un producto
// EXISTENTE cuando la planilla trae un costo nuevo (COSTO UNIT. ULTIMA COMPRA
// → COSTO GS), SIN TOCAR las márgenes ni los porcentajes que el admin ya
// editó en el sistema. Es exactamente lo mismo que pasa cuando el admin edita
// la celda COSTO GS a mano: las márgenes quedan como están y todos los
// campos AUTOMÁTICOS (sub-costo, Costo Prod., cuotas, precios) se recalculan
// a partir del costo nuevo.
//
// Todos los inputs vienen de la BD (costBR/costUS/% DESC/% ADD/GASTOS ADM/
// VALOR DESC/VALOR ADD/% CONTADO y marginC1..30); del Excel solo entran el
// costo nuevo y el stock. marginC1..30 NO se reescriben (no dependen del
// costo; se toman tal cual la BD para calcular las cuotas).
// Precedencia del sistema (col H = IF D>0, D, F): si el producto tiene
// COSTO R$ o COSTO US$, la cadena usa ese costo y el COSTO GS queda como
// dato de inventario — igual que al editar a mano.
// ─────────────────────────────────────────────────────────────
function recalcExistingWithNewCostGs(
  dbp: any,
  newCostGs: number,
  newStock: number,
  tasas: TasasCambio = TASAS_DEFAULT
): Record<string, number | null> {
  // Task 87: tasas activas de la base (antes fijas 1100/6000).
  const cambioRS = tasas.cambioRS;
  const cambioUS = tasas.cambioUS;

  const d = dbp.costBR && dbp.costBR > 0 ? dbp.costBR * cambioRS : null;
  const f = dbp.costUS && dbp.costUS > 0 ? dbp.costUS * cambioUS : null;
  const rsNoUS = d && d > 0 ? d : f;
  const calcCost = rsNoUS && rsNoUS > 0 ? rsNoUS : newCostGs;

  const minusDisc = calcCost - calcCost * (dbp.discountPct || 0);
  const plusAdd = minusDisc + minusDisc * (dbp.addPct || 0);
  const plusAdd2 = plusAdd + plusAdd * (dbp.admPct || 0);
  const minusDescV = plusAdd2 - (dbp.valorDesc || 0);
  const baseCosto = minusDescV + (dbp.valorAdd || 0);
  const costProd = Math.round(baseCosto / 1000) * 1000;

  const t = costProd ?? 0;
  const mContado = Number(dbp.marginContado) || 0;

  const data: Record<string, number | null> = {
    stock: newStock,
    costGs: newCostGs,
    rsToGs: d,
    usToGs: f,
    rsNoUS: rsNoUS ?? null,
    usNoGs: calcCost,
    subCost: calcCost,
    minusDisc,
    plusAdd,
    plusAdd2,
    minusDescV,
    costProd,
    priceContado: Math.round((t + t * mContado) / 1000) * 1000,
  };
  for (let i = 1; i <= 30; i++) {
    const margin = Number(dbp[`marginC${i}`]) || 0;
    data[`price${i}`] = Math.round((t + t * margin) / 1000 / i) * 1000;
  }
  // Campos legados de compatibilidad del catálogo
  data.price = data.priceContado ?? null;
  data.cost = costProd;
  return data;
}

// Columnas que se actualizan en un producto existente cuando la planilla trae
// costo nuevo (el orden define el SQL generado por lotes).
const COST_UPDATE_COLS: string[] = [
  "stock",
  "costGs",
  "rsToGs",
  "usToGs",
  "rsNoUS",
  "usNoGs",
  "subCost",
  "minusDisc",
  "plusAdd",
  "plusAdd2",
  "minusDescV",
  "costProd",
  "priceContado",
  ...Array.from({ length: 30 }, (_, i) => `price${i + 1}`),
  "price",
  "cost",
];

// ─────────────────────────────────────────────────────────────
// recalculateFull: cadena de cálculo COMPLETA, idéntica a la de la edición
// manual (PUT /api/products/[id]) y a la del alta de producto.
//
// El "COSTO UNIT. ULTIMA COMPRA" del Excel viene en Guaraníes, por eso se
// guarda como costGs (campo de ENTRADA). A partir de ahí se calculan TODAS
// las columnas automáticas: sub-costo, descuentos, adicionales, costProd,
// márgenes 1..30 y precios.
//
// Antes se guardaba directo en costProd (campo calculado) y las demás
// columnas quedaban vacías; además, al editar un margen el sistema
// recalculaba desde costGs (vacío) y ponía el costo y los precios en 0.
// ─────────────────────────────────────────────────────────────
function recalculateFull(p: any, tasas: TasasCambio = TASAS_DEFAULT): void {
  // Task 87: tasas activas de la base (antes fijas 1100/6000).
  const cambioRS = tasas.cambioRS;
  const cambioUS = tasas.cambioUS;

  // Entrada: costo importado (Gs)
  p.costGs = p.costProd ?? null;

  const d = p.costBR && p.costBR > 0 ? p.costBR * cambioRS : null;
  const f = p.costUS && p.costUS > 0 ? p.costUS * cambioUS : null;
  p.rsNoUS = d && d > 0 ? d : f;
  const calcCost = p.rsNoUS && p.rsNoUS > 0 ? p.rsNoUS : (p.costGs ?? 0);
  p.usNoGs = calcCost;
  p.subCost = calcCost;
  p.rsToGs = d;
  p.usToGs = f;

  p.minusDisc = calcCost - calcCost * (p.discountPct || 0);
  p.plusAdd = p.minusDisc + p.minusDisc * (p.addPct || 0);
  p.plusAdd2 = p.plusAdd + p.plusAdd * (p.admPct || 0);
  p.minusDescV = p.plusAdd2 - (p.valorDesc || 0);
  const baseCosto = p.minusDescV + (p.valorAdd || 0);
  p.costProd = Math.round(baseCosto / 1000) * 1000;

  const y = Number(p.pct1A6) || 0;
  const z = Number(p.pct7A13) || 0;
  const aa = Number(p.pct14A30) || 0;
  const mContado = Number(p.marginContado) || 0;

  const t = p.costProd ?? 0;
  p.priceContado = Math.round((t + t * mContado) / 1000) * 1000;

  let last = mContado;
  for (let i = 1; i <= 30; i++) {
    const base = i <= 6 ? y : i <= 13 ? z : aa;
    last = last + base;
    p[`marginC${i}`] = last;
    p[`price${i}`] = Math.round((t + t * last) / 1000 / i) * 1000;
  }

  // Campos legados de compatibilidad catálogo
  p.price = p.priceContado ?? 0;
  p.cost = p.costProd ?? 0;
}

// Construye el producto nuevo con MARGEN AUTOMÁTICA:
// los nuevos no vienen con márgenes en la planilla de stock, así que reciben
// el promedio de su sub-grupo (o tipo, o promedio general) de los productos
// que ya tienen margen en la BD. Si la BD aún no tiene márgenes, quedan en 0.
// Además reciben SAFRA AUTOMÁTICA (mismo criterio: promedio de su sub-grupo
// o general de los productos que ya tienen SAFRA en la BD) — el Plan SAFRA
// lee ese campo (SOLO LECTURA) como tasa de interés mensual y la planilla de
// inventario no lo trae.
function buildNuevoProduct(
  n: { sku: string; name: string | null; referencia: string | null; subGrupo: string | null; proveedor?: string | null; marca?: string | null; stock: number; costProd: number | null; etiquetaColor?: string | null },
  stats: MarginStats | null,
  safraStats?: SafraStats | null,
  tasas?: TasasCambio
): any {
  const p: any = {
    sku: n.sku,
    name: n.name || `PRODUCTO ${n.sku}`,
    referencia: n.referencia,
    subGrupo: n.subGrupo,
    // Task 155/157: PROVEEDOR y MARCA del Excel → `fabricante` (la tabla del
    // admin lo muestra como PROVEDOR) y `marca`. Si la planilla no los trae,
    // null (igual que antes).
    fabricante: n.proveedor?.trim() || null,
    marca: n.marca?.trim() || null,
    stock: n.stock,
    costProd: n.costProd,
    // Eliminado por etiqueta que volvió con saldo: nace con su etiqueta
    // original (DESCONTINUADO/QUEMA STOCK/VIZA LIQUIDA), no como nuevo.
    etiquetaColor: n.etiquetaColor ?? null,
    showInCatalog: false,
    brand: null,
    category: n.subGrupo,
    subcategory: n.subGrupo,
    description: n.name,
    // Márgenes default en 0 — se reemplazan por el promedio si hay datos
    marginContado: 0,
    pct1A6: 0,
    pct7A13: 0,
    pct14A30: 0,
  };
  if (stats) {
    const pick = pickPromedio(stats, { subGrupo: n.subGrupo, tipo: null });
    if (pick) {
      p.marginContado = pick.avg.m;
      p.pct1A6 = pick.avg.y;
      p.pct7A13 = pick.avg.z;
      p.pct14A30 = pick.avg.aa;
    }
  }
  // SAFRA automática: mismo criterio de las márgenes (sub-grupo → general).
  // NO participa de la cadena de costos; se guarda tal cual (string limpio).
  if (safraStats) {
    const pickSafra = pickSafraPromedio(safraStats, { subGrupo: n.subGrupo, tipo: null });
    if (pickSafra) {
      p.safra = formatSafra(pickSafra.avg);
    }
  }
  // Task 96/96b (pedido del dueño): los productos NUEVOS que no sean
  // TRANSPORTERS de CHACOMER/KENTON YA NACEN con % ADD = 1% y GASTOS ADM =
  // 1% en la cadena de costos (la stock-planilla no trae esas columnas).
  naceConMargenDefault(p);
  // Disparar la cadena de cálculo completa (costGs → costProd → márgenes → precios)
  recalculateFull(p, tasas ?? TASAS_DEFAULT);
  // MARGEN MAYORISTA = mitad del % CONTADO al nacer (pedido del dueño),
  // con su VALOR MAYORISTA calculado igual que en la Base.
  p.margenTecnico = margenMayoristaDesdeContado(p.marginContado);
  const valorMayoristaNuevo = calcularValorMayorista(p, p.margenTecnico);
  if (valorMayoristaNuevo !== null) p.valorTecnico = valorMayoristaNuevo;
  return p;
}

export async function POST(req: NextRequest) {
  try {
    // 1. Auth: solo supremo_admin
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if ((session.user as any)?.role !== "supremo_admin") {
      return NextResponse.json(
        { error: "Solo supremo_admin puede importar stock" },
        { status: 403 }
      );
    }

    // 2. Leer body JSON
    const body = (await req.json()) as ApplyBody;
    if (!body || !Array.isArray(body.nuevos) || !Array.isArray(body.actualizados)) {
      return NextResponse.json(
        { error: "Formato inválido. Se esperaban arreglos nuevos y actualizados." },
        { status: 400 }
      );
    }

    const errores: string[] = [];

    // ─────────────────────────────────────────────────────
    // 3. CONSULTA MASIVA: qué SKUs ya existen en la base
    // (una sola consulta, no importa si son 2000 SKUs)
    // ─────────────────────────────────────────────────────
    const allSkus: string[] = [
      ...body.nuevos.map(n => n.sku),
      ...body.actualizados.map(a => a.sku),
    ].filter(Boolean);

    const existingSkus = allSkus.length > 0
      ? await db.product.findMany({
          where: { sku: { in: allSkus } },
          select: { sku: true },
        })
      : [];
    const existingSet = new Set(existingSkus.map(p => p.sku));

    // ─────────────────────────────────────────────────────
    // 4. Determinar qué crear y qué actualizar
    // ─────────────────────────────────────────────────────
    const trulyNewFromNuevos = body.nuevos.filter(n => !existingSet.has(n.sku));
    const trulyNewFromActualizados = body.actualizados
      .filter(a => !existingSet.has(a.sku))
      .map(a => ({
        sku: a.sku,
        name: a.nameActual,
        referencia: null,
        subGrupo: null,
        // El fallback de `actualizados` no trae datos del Excel (solo costo y
        // stock), así que proveedor/marca quedan desconocidos → no se inventan.
        proveedor: null,
        marca: null,
        stock: a.stockNuevo,
        costProd: a.costoNuevo ?? null,
      }));
    const todosLosNuevos = [...trulyNewFromNuevos, ...trulyNewFromActualizados];
    // ─── MEMORIA DE ELIMINADOS POR ETIQUETA (2026-12-22) ───
    // Código eliminado por DESCONTINUADO/QUEMA STOCK/VIZA LIQUIDA con
    // saldo cero NO vuelve a la Base en la importación (antes se
    // recreaba como producto nuevo sin etiqueta). Si la planilla lo
    // trae con saldo POSITIVO, vuelve CON su etiqueta original.
    const eliminadosEtiqueta = await leerEliminadosPorEtiqueta();
    const bloqueadosEtiqueta = todosLosNuevos.filter(
      (n) => eliminadosEtiqueta.has(n.sku) && n.stock <= 0
    );
    const omitidosEliminadosEtiqueta = bloqueadosEtiqueta.length;
    const skusBloqueadosEtiqueta = new Set(
      bloqueadosEtiqueta.map((n) => n.sku)
    );
    const restauradosEtiqueta = todosLosNuevos.filter(
      (n) => eliminadosEtiqueta.has(n.sku) && n.stock > 0
    );
    for (const n of restauradosEtiqueta) {
      (n as { etiquetaColor?: string | null }).etiquetaColor =
        eliminadosEtiqueta.get(n.sku)?.etiquetaColor ?? null;
    }
    const omitidos = todosLosNuevos.filter((n) =>
      esCodigoBajoSinSaldo(n.sku, n.stock)
    ).length;
    const trulyNew = todosLosNuevos.filter(
      (n) =>
        !esCodigoBajoSinSaldo(n.sku, n.stock) &&
        !skusBloqueadosEtiqueta.has(n.sku)
    );

    // Items que ya existen → SOLO costo (COSTO GS) + stock (REGLA DE ORO del
    // usuario: al importar/re-importar nada más se toca). Se conserva el costo
    // que trae el Excel para decidir por producto si hay CAMBIO de costo
    // (recalcula la cadena automática) o solo cambio de stock.
    const updatesFromNuevos = body.nuevos
      .filter(n => existingSet.has(n.sku))
      .map(n => ({
        sku: n.sku,
        stock: n.stock,
        costoNuevo: n.costProd ?? null,
        // Task 157: proveedor/marca del Excel (se completan solo si faltan).
        proveedor: n.proveedor ?? null,
        marca: n.marca ?? null,
      }));
    const updatesFromActualizados = body.actualizados
      .filter(a => existingSet.has(a.sku))
      .map(a => ({
        sku: a.sku,
        stock: a.stockNuevo,
        costoNuevo: a.costoNuevo ?? null,
        proveedor: a.proveedor ?? null,
        marca: a.marca ?? null,
      }));
    const allUpdates = [...updatesFromNuevos, ...updatesFromActualizados];

    // ─── REGLA DEL DUEÑO: códigos < 100.000 con saldo <= 0 se ELIMINAN ───
    // (limpieza de códigos viejos/bajos). Solo se borran los que NO tienen
    // presupuestos asociados (integridad histórica). Se limpian también las
    // tablas satélite (StockSucursal, CostoEditado, etc.). Los códigos
    // >= 100.000 se conservan SIEMPRE, aunque el saldo sea 0.
    const skusAEliminar = allUpdates
      .filter((u) => esCodigoBajoSinSaldo(u.sku, u.stock))
      .map((u) => u.sku);
    let eliminados = 0;
    if (skusAEliminar.length > 0) {
      const filasEliminar = await db.product.findMany({
        where: { sku: { in: skusAEliminar } },
        select: { id: true, sku: true },
      });
      const idsEliminar = filasEliminar.map((p) => p.id);
      // Excluir los que tienen presupuestos (no romper historial).
      const conCotizacion =
        idsEliminar.length > 0
          ? await db.quoteItem.findMany({
              where: { productId: { in: idsEliminar } },
              select: { productId: true },
            })
          : [];
      const idsConCotizacion = new Set(conCotizacion.map((q) => q.productId));
      const idsABorrar = idsEliminar.filter((id) => !idsConCotizacion.has(id));
      if (idsABorrar.length > 0) {
        await db.stockSucursal.deleteMany({ where: { productId: { in: idsABorrar } } });
        await db.costoEditado.deleteMany({ where: { productId: { in: idsABorrar } } });
        await db.productHashtag.deleteMany({ where: { productId: { in: idsABorrar } } });
        await db.productCapacidad.deleteMany({ where: { productId: { in: idsABorrar } } });
        await db.productCores.deleteMany({ where: { productId: { in: idsABorrar } } });
        await db.productStockIdeal.deleteMany({ where: { productId: { in: idsABorrar } } });
        const rDel = await db.product.deleteMany({ where: { id: { in: idsABorrar } } });
        eliminados = rDel.count;
      }
    }

    // ─── RECONCILIACION: productos en la BD que NO vienen en la planilla ───
    // La planilla ahora se exporta SIN el filtro "Saldo > 0", así que debería
    // traer todos los códigos (incluso los de saldo 0). Si un código igual no
    // aparece, se asume que ya no existe en el ERP:
    //   - codigo < 100.000  -> se elimina (limpieza)
    //   - codigo >= 100.000 -> stock = 0 (se conserva el producto)
    // Solo si la planilla trae una cantidad razonable de codigos (evita
    // borrar todo por una exportacion parcial/filtrada).
    let puestosEnCero = 0;
    let huerfanosCount = 0;
    const skusEnPlanilla = new Set([
      ...body.nuevos.map((n) => n.sku),
      ...body.actualizados.map((a) => a.sku),
    ]);
    if (skusEnPlanilla.size >= 100) {
      const huerfanos = await db.product.findMany({
        where: { sku: { notIn: [...skusEnPlanilla] } },
        select: { id: true, sku: true },
      });
      huerfanosCount = huerfanos.length;
      // DEBUG: incluir en la respuesta para diagnosticar
      (globalThis as any).__debugHuerfanos = huerfanos.map((h) => h.sku).slice(0, 10);
      (globalThis as any).__debugSkusEnPlanillaSize = skusEnPlanilla.size;
      (globalThis as any).__debugTiene100458 = skusEnPlanilla.has("100458");
      const idsEliminarHuerf: string[] = [];
      const skusACero: string[] = [];
      for (const p of huerfanos) {
        if (esCodigoBajoSinSaldo(p.sku, 0)) idsEliminarHuerf.push(p.id);
        else skusACero.push(p.sku);
      }
      // Excluir los que tienen presupuestos.
      if (idsEliminarHuerf.length > 0) {
        const conCot = await db.quoteItem.findMany({
          where: { productId: { in: idsEliminarHuerf } },
          select: { productId: true },
        });
        const idsConCot = new Set(conCot.map((q) => q.productId));
        const idsABorrarH = idsEliminarHuerf.filter((id) => !idsConCot.has(id));
        if (idsABorrarH.length > 0) {
          await db.stockSucursal.deleteMany({ where: { productId: { in: idsABorrarH } } });
          await db.costoEditado.deleteMany({ where: { productId: { in: idsABorrarH } } });
          await db.productHashtag.deleteMany({ where: { productId: { in: idsABorrarH } } });
          await db.productCapacidad.deleteMany({ where: { productId: { in: idsABorrarH } } });
          await db.productCores.deleteMany({ where: { productId: { in: idsABorrarH } } });
          await db.productStockIdeal.deleteMany({ where: { productId: { in: idsABorrarH } } });
          const rDelH = await db.product.deleteMany({ where: { id: { in: idsABorrarH } } });
          eliminados += rDelH.count;
        }
      }
      // Poner en 0 el stock de los >= 100.000 que no vinieron en la planilla.
      if (skusACero.length > 0) {
        // bulk update stock = 0
        const BATCH = 200;
        for (let i = 0; i < skusACero.length; i += BATCH) {
          const lote = skusACero.slice(i, i + BATCH);
          const skuList = lote.map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
          await db.$executeRawUnsafe(
            `UPDATE "Product" SET "stock" = 0 WHERE "sku" IN (${skuList})`
          );
        }
        puestosEnCero = skusACero.length;
      }
    }

    // ─────────────────────────────────────────────────────
    // 4.b Leer los inputs ACTUALES de la BD de cada producto a actualizar
    // (costos y márgenes guardados). Sirven para recalcular la cadena con el
    // costo nuevo SIN TOCAR las márgenes/porcentajes que el admin ya editó.
    // ─────────────────────────────────────────────────────
    const existingRows = allUpdates.length > 0
      ? await db.product.findMany({
          where: { sku: { in: allUpdates.map(u => u.sku) } },
          select: {
            id: true,
            sku: true,
            costBR: true, costUS: true, costGs: true,
            // Task 157: se leen para completar proveedor/marca solo si faltan.
            fabricante: true,
            marca: true,
            discountPct: true, addPct: true, admPct: true,
            valorDesc: true, valorAdd: true, marginContado: true,
            marginC1: true, marginC2: true, marginC3: true, marginC4: true, marginC5: true,
            marginC6: true, marginC7: true, marginC8: true, marginC9: true, marginC10: true,
            marginC11: true, marginC12: true, marginC13: true, marginC14: true, marginC15: true,
            marginC16: true, marginC17: true, marginC18: true, marginC19: true, marginC20: true,
            marginC21: true, marginC22: true, marginC23: true, marginC24: true, marginC25: true,
            marginC26: true, marginC27: true, marginC28: true, marginC29: true, marginC30: true,
          },
        })
      : [];
    const existingRowsMap = new Map(existingRows.map(p => [p.sku, p]));

    // Productos con costos editados a mano y guardados por el admin (tabla
    // aparte AUTO-GESTIONADA: ver src/lib/costo-editado.ts; si aún no existe,
    // nadie va protegido y todo funciona igual que antes — nunca rompe esto).
    const protegidosIds = await leerProductosProtegidos();

    // Task 87: tasas activas de la base para TODA esta importación (una
    // sola lectura; fallback blando a 1100/6000 si aún no se configuró).
    const tasasStock = await getTasasCambio();

    // Separar los updates:
    //   - costUpdates: la planilla trae un costo DISTINTO al guardado →
    //     se actualiza COSTO GS + toda la cadena automática (con las
    //     márgenes YA guardadas, intactas) + stock.
    //   - stockOnlyUpdates: la fila no trae costo (null/0), o el costo que
    //     trae es igual al guardado → solo se actualiza el stock.
    const stockOnlyUpdates: Array<{ sku: string; stock: number }> = [];
    const costUpdates: Array<{ sku: string; data: Record<string, number | null> }> = [];
    // Cuántos códigos quedaron con el costo PROTEGIDO (celda dorada/amarilla:
    // el admin lo editó a mano). Solo se les actualiza el stock. Se informa en
    // la respuesta para poder verificar que la regla se respetó.
    let costosProtegidos = 0;
    for (const u of allUpdates) {
      const row = existingRowsMap.get(u.sku);
      const costoExcel = u.costoNuevo;
      // ─── REGLA NUEVA: productos con COSTOS EDITADOS por el admin ───
      // Si el admin editó y guardó algún costo de este producto a mano, la
      // importación NO le cambia el costo: entra directo como "solo stock",
      // sin importar lo que traiga el Excel (aunque sea un costo distinto).
      if (row && protegidosIds.has(row.id)) {
        costosProtegidos++;
        stockOnlyUpdates.push({ sku: u.sku, stock: u.stock });
        continue;
      }
      if (
        typeof costoExcel === "number" && costoExcel > 0 &&
        row && costoExcel !== (row.costGs ?? null)
      ) {
        costUpdates.push({
          sku: u.sku,
          data: recalcExistingWithNewCostGs(row, costoExcel, u.stock, tasasStock),
        });
      } else {
        stockOnlyUpdates.push({ sku: u.sku, stock: u.stock });
      }
    }

    // ─────────────────────────────────────────────────────
    // 5. BULK CREATE: una sola operación para todos los nuevos
    // ─────────────────────────────────────────────────────
    let creados = 0;
    let margenesAutomaticas = 0;
    let conSafraAutomatica = 0;
    if (trulyNew.length > 0) {
      // Promedios de márgenes de la BD (productos con margen > 0) para
      // asignar margen automática a los nuevos según su sub-grupo/tipo.
      const stats = await computeDbMarginStats();
      // SAFRA automática: promedios de la BD (productos con SAFRA usable).
      // Mismo criterio que las márgenes: sub-grupo → general.
      const safraStats = await computeDbSafraStats();
      // Construir arreglo de datos con tipo explícito para evitar error de
      // inferencia de tipos de Prisma con createMany.
      // IMPORTANTE: el "Codigo Fabrica" del Excel se guarda en el campo
      // `referencia` (columna REFERENCIA del grupo DATOS), NO en `codViza`.
      // También disparamos el cálculo automático de márgenes y precios
      // a partir del costProd importado, con margen automática por tipo.
      const nuevosData: any[] = trulyNew.map((n) => {
        const p = buildNuevoProduct(n, stats, safraStats, tasasStock);
        if (p.marginContado > 0) margenesAutomaticas++;
        if (p.safra) conSafraAutomatica++;
        return p;
      });
      try {
        // Nota: SQLite no soporta `skipDuplicates` en createMany, por eso
        // filtramos previamente los SKUs existentes con el findMany de arriba.
        // Si aún así falla por race condition, caemos al fallback individual.
        const result = await db.product.createMany({
          data: nuevosData,
        });
        creados = result.count;
      } catch (err: any) {
        // Si createMany falla, intentar crear uno por uno como fallback
        const msg = err?.message || String(err);
        errores.push(`createMany falló: ${msg}. Intentando individual…`);
        for (const n of trulyNew) {
          try {
            const p = buildNuevoProduct(n, stats, safraStats, tasasStock);
            if (p.marginContado > 0) margenesAutomaticas++;
            if (p.safra) conSafraAutomatica++;
            await db.product.create({ data: p });
            creados++;
          } catch (e2: any) {
            const m2 = e2?.message || String(e2);
            if (m2.includes("Unique constraint")) {
              try {
                await db.product.update({
                  where: { sku: n.sku },
                  data: { stock: n.stock },
                });
              } catch {}
            } else {
              errores.push(`SKU ${n.sku}: ${m2}`);
            }
          }
        }
      }
    }

    // ─────────────────────────────────────────────────────
    // 6. BULK UPDATE: SQL crudo con CASE WHEN en lotes
    //    6.a SOLO STOCK: para productos donde la planilla no trajo costo
    //        nuevo (o trajo el mismo que ya estaba guardado).
    //        1 round trip por lote de 200 items.
    // ─────────────────────────────────────────────────────
    let actualizadosCount = 0;
    for (let i = 0; i < stockOnlyUpdates.length; i += UPDATE_BATCH_SIZE) {
      const batch = stockOnlyUpdates.slice(i, i + UPDATE_BATCH_SIZE);
      if (batch.length === 0) continue;

      // Construir SQL seguro con Prisma.sql + Prisma.join
      // Genera: UPDATE "Product" SET stock = CASE
      //   WHEN sku = ? THEN ?
      //   WHEN sku = ? THEN ?
      //   ...
      // END WHERE sku IN (?, ?, ...)
      // Nota: SQLite usa ? como placeholder, Prisma se encarga del binding.
      // Sin casteo ::int (eso es sintaxis Postgres, no SQLite).
      const whenClauses = batch.map(item =>
        Prisma.sql`WHEN "sku" = ${item.sku} THEN ${item.stock}`
      );
      const caseSql = Prisma.join(whenClauses, ' ');
      const skuList = Prisma.join(batch.map(item => item.sku), ',');

      const sql = Prisma.sql`
        UPDATE "Product"
        SET "stock" = CASE ${caseSql} END
        WHERE "sku" IN (${skuList})
      `;

      try {
        const result = await db.$executeRaw(sql);
        actualizadosCount += result;
      } catch (err: any) {
        const msg = err?.message || String(err);
        errores.push(`Lote de update ${Math.floor(i / UPDATE_BATCH_SIZE) + 1}: ${msg}`);
      }
    }

    // ─────────────────────────────────────────────────────
    // 6.b COSTO + STOCK: para productos donde la planilla trajo un costo
    //     DISTINTO al guardado. Se actualizan COSTO GS + stock + TODOS los
    //     campos automáticos de la cadena (sub-costo, Costo Prod., cuotas y
    //     precios) recalculados con las márgenes YA guardadas (intactas).
    //     Las márgenes marginC1..30 NO se reescriben (no dependen del costo).
    //     Lote de 100 items × 45 columnas (CASE WHEN por columna).
    // ─────────────────────────────────────────────────────
    let conCostoActualizado = 0;
    for (let i = 0; i < costUpdates.length; i += COST_UPDATE_BATCH_SIZE) {
      const batch = costUpdates.slice(i, i + COST_UPDATE_BATCH_SIZE);
      if (batch.length === 0) continue;

      // SET "col" = CASE WHEN "sku" = ? THEN ? ... END,  para cada columna
      // Los nombres de columna salen de COST_UPDATE_COLS (constante propia,
      // nunca del usuario) → Prisma.raw es seguro acá.
      //
      // CAST EXPLÍCITO (bug 42804): aunque los valores ya van como número,
      // Postgres puede inferir el CASE como TEXT cuando hay NULLs en el lote
      // y entonces rechaza la asignación a una columna double precision
      // ("rsToGs is of type double precision but expression is of type text").
      // Con (CASE ... END)::tipo la columna recibe SIEMPRE el tipo correcto,
      // sin importar cómo se resolvió el CASE. stock es entero; el resto son
      // columnas double precision del modelo Product.
      const setFragments = COST_UPDATE_COLS.map((col) => {
        const tipo = col === "stock" ? "integer" : "double precision";
        return Prisma.sql`${Prisma.raw(`"${col}"`)} = (CASE ${Prisma.join(
          batch.map((item) =>
            // valorNumericoSql: NULL literal y números reales (nunca texto).
            Prisma.sql`WHEN "sku" = ${item.sku} THEN ${valorNumericoSql(item.data[col])}`
          ),
          ' '
        )} END)::${Prisma.raw(tipo)}`;
      });
      const skuList = Prisma.join(batch.map(item => item.sku), ',');

      const sql = Prisma.sql`
        UPDATE "Product"
        SET ${Prisma.join(setFragments, ', ')}
        WHERE "sku" IN (${skuList})
      `;

      try {
        const result = await db.$executeRaw(sql);
        actualizadosCount += result;
        conCostoActualizado += result;
      } catch (err: any) {
        const msg = err?.message || String(err);
        // Diagnóstico: si algún valor no es número, lo mostramos (máx. 5).
        // Así, si Postgres vuelve a rechazar el lote, el log dice exactamente
        // qué dato viene mal en lugar de dejarnos a ciegas.
        const raros: string[] = [];
        for (const item of batch) {
          for (const c of COST_UPDATE_COLS) {
            const v = item.data[c];
            if (v !== null && v !== undefined && typeof v !== "number" && raros.length < 5) {
              raros.push(`${item.sku}.${c}=${JSON.stringify(v)}`);
            }
          }
        }
        errores.push(
          `Lote de update costo ${Math.floor(i / COST_UPDATE_BATCH_SIZE) + 1}: ${msg}` +
            (raros.length ? ` | valores no numéricos: ${raros.join(", ")}` : "")
        );
      }
    }

    // ─────────────────────────────────────────────────────
    // 6.c COMPLETAR PROVEEDOR / MARCA EN CÓDIGOS EXISTENTES (Task 157)
    //     La planilla del ERP trae "Proveedor" y "Marca" (ej.: 100500 →
    //     COEXMA S.R.L. / CAVALETTI). En códigos que YA existen se completan
    //     SOLO si el campo de la BD está vacío (null o ""). Un dato cargado a
    //     mano NUNCA se pisa. No cuenta como "actualizado" (solo costo/stock).
    // ─────────────────────────────────────────────────────
    const fillUpdates: Array<{ sku: string; proveedor: string | null; marca: string | null }> = [];
    for (const u of allUpdates) {
      const row = existingRowsMap.get(u.sku);
      if (!row) continue;
      const prov = (u.proveedor ?? "").trim();
      const mar = (u.marca ?? "").trim();
      const faltaProv = !String(row.fabricante ?? "").trim() && prov.length > 0;
      const faltaMar = !String(row.marca ?? "").trim() && mar.length > 0;
      if (faltaProv || faltaMar) {
        fillUpdates.push({
          sku: u.sku,
          proveedor: faltaProv ? prov : null,
          marca: faltaMar ? mar : null,
        });
      }
    }
    let proveedorMarcaCompletados = 0;
    for (let i = 0; i < fillUpdates.length; i += UPDATE_BATCH_SIZE) {
      const batch = fillUpdates.slice(i, i + UPDATE_BATCH_SIZE);
      if (batch.length === 0) continue;
      // CASE ... END devuelve NULL cuando el valor no aplica; COALESCE deja el
      // valor actual del producto en ese caso (nunca borra lo que ya había).
      const provCase = Prisma.sql`COALESCE(CASE ${Prisma.join(
        batch.map((item) =>
          Prisma.sql`WHEN "sku" = ${item.sku} THEN ${item.proveedor}`
        ),
        " "
      )} END, "fabricante")`;
      const marcaCase = Prisma.sql`COALESCE(CASE ${Prisma.join(
        batch.map((item) =>
          Prisma.sql`WHEN "sku" = ${item.sku} THEN ${item.marca}`
        ),
        " "
      )} END, "marca")`;
      const skuList = Prisma.join(batch.map((item) => item.sku), ",");
      const sql = Prisma.sql`
        UPDATE "Product"
        SET "fabricante" = ${provCase}, "marca" = ${marcaCase}
        WHERE "sku" IN (${skuList})
      `;
      try {
        const result = await db.$executeRaw(sql);
        proveedorMarcaCompletados += result;
      } catch (err: any) {
        const msg = err?.message || String(err);
        errores.push(
          `Lote proveedor/marca ${Math.floor(i / UPDATE_BATCH_SIZE) + 1}: ${msg}`
        );
      }
    }

    // ─────────────────────────────────────────────────────
    // 7. STOCK POR SUCURSAL (Task 98, pedido del dueño)
    //    "tenemos que dividir bien alla amigo": el saldo de la planilla se
    //    guarda POR SUCURSAL (tabla aparte StockSucursal) además del stock
    //    global de siempre. Set absoluto por producto: después de esto, lo
    //    que hay por sucursal para los SKUs de la planilla es EXACTAMENTE
    //    lo que dice el Excel (los SKUs que no vienen quedan intocados).
    //    Solo supremo llega acá (auth de arriba), y si el body no trae el
    //    mapa (cliente viejo / planilla sin columna SUCURSAL) no se toca
    //    nada — retrocompatible al 100%.
    // ─────────────────────────────────────────────────────
    let sucursalesGuardadas: GuardarSaldosResultado | null = null;
    if (body.stockPorSucursal && typeof body.stockPorSucursal === "object") {
      // Necesito el id de cada SKU (los nuevos recién creados incluidos).
      const skusConSucursal = Object.keys(body.stockPorSucursal);
      if (skusConSucursal.length > 0) {
        try {
          const rowsIds = await db.product.findMany({
            where: { sku: { in: skusConSucursal } },
            select: { id: true, sku: true },
          });
          const skusToId = new Map(rowsIds.map((p) => [p.sku, p.id]));
          sucursalesGuardadas = await guardarStockPorSucursal(
            body.stockPorSucursal,
            skusToId
          );
          for (const e of sucursalesGuardadas.errores) {
            errores.push(`Sucursales: ${e}`);
          }
        } catch (err: any) {
          const msg = err?.message || String(err);
          errores.push(`Sucursales: no se pudo guardar el reparto por sucursal: ${msg}`);
          sucursalesGuardadas = {
            ok: false,
            filasGuardadas: 0,
            productosTocados: 0,
            sucursales: 0,
            ventasRegistradas: 0,
            errores: [msg],
          };
        }
      }
    }

    // Los restaurados con saldo ya están de vuelta en la Base con su
    // etiqueta: salen de la memoria de eliminados.
    if (restauradosEtiqueta.length > 0) {
      await olvidarEliminadosPorEtiqueta(
        restauradosEtiqueta.map((n) => n.sku)
      );
    }

    // ─── Task 105 (pedido del dueño): dejar constancia de la importación
    // para el mini cuadrito del panel de ventas ("cada vez que actualize
    // nuestro stock el ya se entera cuando fue nuestra ultima actualizacion").
    // Se registra DESPUÉS de aplicar todo, con los conteos reales de esta
    // planilla: creados (productos NUEVOS) + actualizados. Best-effort total:
    // si el registro falla, la importación ya quedó hecha y responde OK igual.
    try {
      await registrarImportacionStock({
        nuevos: creados,
        actualizados: actualizadosCount,
        usuarioEmail: (session.user as { email?: string | null })?.email || null,
      });
    } catch {
      // El cuadrito informativo jamás rompe la importación.
    }

    // REGLA DEL DUEÑO: QUEMA STOCK / DESCONTINUADO que quedó con saldo
    // cero se elimina de la Base, cualquier código (abajo o arriba de
    // 100.000; manda por encima de la conservación de códigos altos).
    const reglaQuema = await eliminarQuemaDescontinuadoSinStock(true);

    return NextResponse.json({
      ok: true,
      creados,
      actualizados: actualizadosCount,
      conCostoActualizado,
      // Códigos con costo PROTEGIDO (celda dorada/amarilla: editado a mano
      // por el admin). A estos NO se les toca el costo: solo el stock.
      costosProtegidos,
      margenesAutomaticas,
      conSafraAutomatica,
      eliminados: eliminados + reglaQuema.eliminados,
      eliminadosQuemaDescontinuado: reglaQuema.eliminados,
      puestosEnCero,
      huerfanosCount,
      omitidos,
      // Códigos eliminados por etiqueta que la planilla traía con saldo
      // cero y NO volvieron a la Base.
      omitidosEliminadosEtiqueta,
      // Task 157: códigos existentes a los que se les completó proveedor/marca
      // (solo cuando el campo estaba vacío; nunca pisa datos cargados).
      proveedorMarcaCompletados,
      // Task 98 (nuevo, opcional):
      sucursales: sucursalesGuardadas
        ? {
            ok: sucursalesGuardadas.ok,
            filasGuardadas: sucursalesGuardadas.filasGuardadas,
            productosTocados: sucursalesGuardadas.productosTocados,
            sucursales: sucursalesGuardadas.sucursales,
            ventasRegistradas: sucursalesGuardadas.ventasRegistradas,
          }
        : null,
      errores,
    });
  } catch (error) {
    console.error("Error en import-stock/apply:", error);
    const msg = (error as any)?.message || String(error);
    if (msg.toLowerCase().includes("body") && msg.toLowerCase().includes("limit")) {
      return NextResponse.json(
        { error: "El cuerpo de la solicitud es demasiado grande. Intentá importar una planilla más chica." },
        { status: 413 }
      );
    }
    return NextResponse.json(
      { error: "Error al aplicar la importación: " + msg },
      { status: 500 }
    );
  }
}
