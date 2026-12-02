// ─── STOCK POR SUCURSAL (Task 98, pedido del dueño) ───
// "tenemos que hacer um filtro para poder ver por sucursal... lo que
// esta Central es nuestro deposito Central y los otros son por cada
// sucursal... tenemos que dividir bien".
//
// Se guarda en la tabla APARTE "StockSucursal" (una fila por producto
// y sucursal, con el saldo entero que trae la planilla del ERP). El
// modelo Product queda EXACTAMENTE igual que siempre (misma lección
// de CostoEditado / ProductHashtag / ProductCapacidad: tocar Product
// con columnas nuevas rompía la app cuando el db push no se había
// ejecutado).
//
// TABLA AUTO-GESTIONADA (mismo patrón que src/lib/producto-hashtag.ts):
// si la tabla todavía no existe en la base, la PRIMERA operación que la
// usa la crea SOLA con SQL idempotente (CREATE TABLE / CREATE INDEX IF
// NOT EXISTS). Así el stock por sucursal se activa SOLO, sin pasos
// manuales. Y NUNCA rompe la app: si algo falla, las funciones de
// lectura devuelven vacío / null y todo lo demás sigue funcionando
// igual que siempre.
import { createHash } from "crypto";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { registrarBajasStock } from "@/lib/venta-mensual";

export interface SucursalResumen {
  nombre: string;
  productos: number; // SKUs con saldo > 0 en esa sucursal
  unidades: number; // suma de saldos de esa sucursal
}

// Nombres CANÓNICOS de las 5 sucursales que se ven en la Base:
// STOCK CT (CENTRAL) + NE + KT + LP + STD. El ERP a veces escribe abreviado
// ("NVA ESPERANZA", "SALTOS", "CT"...). Sin normalizar, el robot importaba
// el saldo con otro nombre y la columna de la Base quedaba en 0.
const ALIAS_SUCURSAL: Record<string, string> = {
  CT: "CENTRAL",
  CENTRAL: "CENTRAL",
  "DEP CENTRAL": "CENTRAL",
  "DEPOSITO CENTRAL": "CENTRAL",
  DEPOSITO: "CENTRAL",
  NE: "NUEVA ESPERANZA",
  "NVA ESPERANZA": "NUEVA ESPERANZA",
  "NUEVA ESP": "NUEVA ESPERANZA",
  "NUEVA ESPERANZA": "NUEVA ESPERANZA",
  KT: "KATUETE",
  KATUETE: "KATUETE",
  LP: "LA PALOMA",
  PALOMA: "LA PALOMA",
  "LA PALOMA": "LA PALOMA",
  STD: "SALTOS DEL GUAIRA",
  SALTOS: "SALTOS DEL GUAIRA",
  "SALTOS GUAIRA": "SALTOS DEL GUAIRA",
  "SALTOS DEL GUAIRA": "SALTOS DEL GUAIRA",
};

export function normalizarSucursal(valor: unknown): string {
  const limpio = String(valor ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (!limpio) return "";
  return ALIAS_SUCURSAL[limpio] ?? limpio;
}

// Estado por instancia de serverless (evita repetir el DDL en cada request).
let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

// Prisma avisa con P2021/P2022 cuando la tabla/columna todavía no existe.
const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2021" || code === "P2022";
};

// Crea la tabla si no existe. Idempotente e inofensiva: SOLO agrega una
// tabla nueva, jamás toca datos existentes. Usa los mismos nombres de
// tabla/columna/índice que generaría `npx prisma db push` con el schema del
// repo, así que correr el db push después no ve ninguna diferencia.
export async function ensureTablaStockSucursal(): Promise<boolean> {
  if (estadoTabla === "lista") return true;
  if (estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "StockSucursal" (
         "id" TEXT NOT NULL,
         "productId" TEXT NOT NULL,
         "sucursal" TEXT NOT NULL,
         "saldo" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "StockSucursal_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "StockSucursal_productId_sucursal_key"
         ON "StockSucursal"("productId", "sucursal")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "StockSucursal_sucursal_idx"
         ON "StockSucursal"("sucursal")`
    );
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

// ─── Lectura: lista de sucursales con stock cargado ───
// Distinct de la columna sucursal con conteo de SKUs (saldo > 0) y suma
// de unidades. ORDEN FIJO pedido por el dueño: CENTRAL (el depósito
// central) primero, el resto alfabético. Si la tabla no existe todavía
// (nunca se importó inventario con sucursales) devuelve [] — la vista
// muestra solo "TODAS" y funciona igual que siempre.
export async function leerSucursalesStock(): Promise<SucursalResumen[]> {
  const intentar = async (): Promise<SucursalResumen[]> => {
    const filas = await db.stockSucursal.groupBy({
      by: ["sucursal"],
      _count: { _all: true },
      _sum: { saldo: true },
      where: { saldo: { gt: 0 } },
    });
    const resumen: SucursalResumen[] = filas.map((f) => ({
      nombre: f.sucursal,
      productos: f._count._all,
      unidades: Math.round(f._sum.saldo ?? 0),
    }));
    // CENTRAL (depósito central) siempre primera; el resto alfabético.
    resumen.sort((a, b) => {
      if (a.nombre === "CENTRAL") return -1;
      if (b.nombre === "CENTRAL") return 1;
      return a.nombre.localeCompare(b.nombre, "es");
    });
    return resumen;
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return [];
    if (!(await ensureTablaStockSucursal())) return [];
  }
  try {
    return await intentar();
  } catch {
    return [];
  }
}

// ─── Lectura: saldos de UNA sucursal ───
// Devuelve Map productId → saldo (SOLO filas con saldo > 0: es lo que
// la vista muestra cuando el dueño filtra por sucursal).
export async function leerSaldosSucursal(
  sucursal: string
): Promise<Map<string, number>> {
  const intentar = async (): Promise<Map<string, number>> => {
    const mapa = new Map<string, number>();
    const filas = await db.stockSucursal.findMany({
      where: { sucursal, saldo: { gt: 0 } },
      select: { productId: true, saldo: true },
    });
    for (const f of filas) {
      mapa.set(f.productId, f.saldo);
    }
    return mapa;
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return new Map();
    if (!(await ensureTablaStockSucursal())) return new Map();
  }
  try {
    return await intentar();
  } catch {
    return new Map();
  }
}

// ─── Escritura: aplica el stock por sucursal de UNA importación ───
// Recibe stockPorSucursal = { sku: { "CENTRAL": 3, "KATUETE": 1, ... } }
// y lo guarda limpio para los productos indicados:
//   1) Borra TODAS las filas de StockSucursal de esos productos (solo de
//      ellos — los productos que NO vienen en la planilla quedan
//      intocados, igual que hace el stock global de siempre).
//   2) Inserta una fila por (producto, sucursal) con el saldo del Excel.
// Regla del "set absoluto": después de importar, lo que hay en la tabla
// por esos productos es EXACTAMENTE lo que dice la planilla (coherente
// con el stock global, que también se SOBREESCRIBE con la suma).
//
// BULK por lotes (mismo motivo que el apply de import-stock: 2000+
// operaciones individuales = timeout de Vercel). SQL crudo portable
// PostgreSQL + SQLite (misma sintaxis ON CONFLICT en ambos).
export interface GuardarSaldosResultado {
  ok: boolean;
  filasGuardadas: number;
  productosTocados: number;
  sucursales: number;
  /** bajadas de NE/KT/LP/STD convertidas en ventas del mes */
  ventasRegistradas: number;
  errores: string[];
}

const LOTE_IDS = 500; // borrar por lotes de productIds
const LOTE_INSERT = 200; // insertar por lotes (200 filas × 4 params = 800 < 999 SQLite)

function nuevoId(): string {
  // id TEXT único; cuid no está disponible server-side sin helper extra,
  // y cualquier string único sirve (Prisma acepta TEXT sin formato).
  try {
    // Node 18+: crypto.randomUUID disponible como global webcrypto
    return `ss-${globalThis.crypto.randomUUID()}`;
  } catch {
    return `ss-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export async function guardarStockPorSucursal(
  stockPorSucursal: Record<string, Record<string, number>>,
  skusToId: Map<string, string>
): Promise<GuardarSaldosResultado> {
  const resultado: GuardarSaldosResultado = {
    ok: false,
    filasGuardadas: 0,
    productosTocados: 0,
    sucursales: 0,
    ventasRegistradas: 0,
    errores: [],
  };
  try {
    // Si la tabla todavía no existe, crearla ANTES de escribir.
    if (!(await ensureTablaStockSucursal())) {
      resultado.errores.push(
        "No se pudo crear/verificar la tabla StockSucursal (falta db push). El stock global se importó igual; reintente más tarde para activar el filtro por sucursal."
      );
      return resultado;
    }

    // 1) Resolver productId de cada sku (solo los que existen en la BD).
    // Agrupar por (producto, sucursal canónica): si el ERP trajo dos alias
    // de la misma sucursal, se SUMAN y se inserta una sola fila (evita
    // chocar con el índice único productId+sucursal).
    const porClave = new Map<
      string,
      { productId: string; sucursal: string; saldo: number }
    >();
    const sucursalesSet = new Set<string>();
    for (const [sku, porSuc] of Object.entries(stockPorSucursal || {})) {
      const productId = skusToId.get(sku);
      if (!productId) continue; // sku que no existe: el apply global ya lo reporta aparte
      for (const [sucursal, saldo] of Object.entries(porSuc || {})) {
        // Normalizar ANTES de guardar: el robot puede traer "NVA ESPERANZA"
        // o "CT" y la Base busca "NUEVA ESPERANZA" / "CENTRAL".
        const s = normalizarSucursal(sucursal);
        if (!s) continue;
        const n = Math.max(0, Math.floor(Number(saldo) || 0));
        sucursalesSet.add(s);
        const clave = `${productId}|${s}`;
        const actual = porClave.get(clave);
        porClave.set(clave, {
          productId,
          sucursal: s,
          saldo: (actual?.saldo ?? 0) + n,
        });
      }
    }
    const filas = Array.from(porClave.values());
    // Productos a tocar: los que tienen filas + los que vinieron con un mapa
    // VACÍO. Un mapa vacío significa "este código quedó con saldo 0 en todas
    // las sucursales" y también hay que borrarle las filas viejas (set
    // absoluto). Antes se ignoraban y el stock por sucursal quedaba viejo
    // cuando un producto caía a 0.
    const productIdsSet = new Set(filas.map((f) => f.productId));
    for (const sku of Object.keys(stockPorSucursal || {})) {
      const productId = skusToId.get(sku);
      if (productId) productIdsSet.add(productId);
    }
    const productIds = Array.from(productIdsSet);
    resultado.productosTocados = productIds.length;
    resultado.sucursales = sucursalesSet.size;

    // 1.b) VENTAS MENSUALES (pedido del dueño): tomar la foto ANTES de
    // borrar. Después se compara con lo que dejó la planilla y cada bajada
    // en NE/KT/LP/STD se convierte en una venta del mes. CENTRAL y STOCK
    // TOTAL no entran nunca en ese cálculo.
    const saldosAnteriores = new Map<string, Map<string, number>>();
    try {
      const filasViejas = await db.stockSucursal.findMany({
        where: { productId: { in: productIds } },
        select: { productId: true, sucursal: true, saldo: true },
      });
      for (const f of filasViejas) {
        let porSucursal = saldosAnteriores.get(f.productId);
        if (!porSucursal) {
          porSucursal = new Map<string, number>();
          saldosAnteriores.set(f.productId, porSucursal);
        }
        porSucursal.set(f.sucursal, Number(f.saldo) || 0);
      }
    } catch {
      // Si no se puede leer la foto, no se inventan ventas.
    }
    const saldosNuevos = new Map<string, Map<string, number>>();
    for (const id of productIds) saldosNuevos.set(id, new Map<string, number>());
    for (const f of filas) {
      saldosNuevos.get(f.productId)?.set(f.sucursal, f.saldo);
    }
    const idsASku = new Map<string, string>();
    for (const [sku, id] of skusToId) idsASku.set(id, sku);
    const firmaImportacion = filas
      .slice()
      .sort((a, b) =>
        `${a.productId}|${a.sucursal}`.localeCompare(`${b.productId}|${b.sucursal}`)
      )
      .map((f) => `${f.productId}|${f.sucursal}|${f.saldo}`)
      .join(";");
    const origenId = createHash("sha1")
      .update(`${firmaImportacion}|${resultado.productosTocados}`)
      .digest("hex")
      .slice(0, 32);

    // 2) BORRAR lo viejo de esos productos (set absoluto, solo ellos).
    for (let i = 0; i < productIds.length; i += LOTE_IDS) {
      const lote = productIds.slice(i, i + LOTE_IDS);
      try {
        await db.stockSucursal.deleteMany({
          where: { productId: { in: lote } },
        });
      } catch (err: any) {
        const msg = err?.message || String(err);
        resultado.errores.push(`Limpieza de sucursales (lote ${Math.floor(i / LOTE_IDS) + 1}): ${msg}`);
      }
    }

    // 3) INSERTAR en lotes con ON CONFLICT (reintentos seguros).
    for (let i = 0; i < filas.length; i += LOTE_INSERT) {
      const lote = filas.slice(i, i + LOTE_INSERT);
      if (lote.length === 0) continue;
      try {
        const values = Prisma.join(
          lote.map(
            (f) =>
              Prisma.sql`(${nuevoId()}, ${f.productId}, ${f.sucursal}, ${f.saldo}, CURRENT_TIMESTAMP)`
          ),
          ", "
        );
        const sql = Prisma.sql`
          INSERT INTO "StockSucursal" ("id", "productId", "sucursal", "saldo", "updatedAt")
          VALUES ${values}
          ON CONFLICT ("productId", "sucursal") DO UPDATE
          SET "saldo" = EXCLUDED."saldo", "updatedAt" = CURRENT_TIMESTAMP
        `;
        const r = await db.$executeRaw(sql);
        resultado.filasGuardadas += r;
      } catch (err: any) {
        const msg = err?.message || String(err);
        resultado.errores.push(`Lote de sucursales ${Math.floor(i / LOTE_INSERT) + 1}: ${msg}`);
      }
    }
    // 4) Registrar las ventas detectadas por la bajada de saldo. Va DESPUÉS
    //    del guardado: si esto falla, el inventario ya quedó aplicado.
    try {
      const ventas = await registrarBajasStock({
        anterior: saldosAnteriores,
        actual: saldosNuevos,
        idsASku,
        origen: "IMPORTACION",
        origenId,
      });
      resultado.ventasRegistradas = ventas.movimientos;
      for (const e of ventas.errores) {
        console.warn("[VENTAS MENSUALES] No se registraron todas las bajadas:", e);
      }
    } catch (err: any) {
      console.warn("[VENTAS MENSUALES] Fallo el registro de bajadas:", err?.message || String(err));
    }

    resultado.ok = resultado.errores.length === 0;
    return resultado;
  } catch (error: any) {
    resultado.errores.push(error?.message || String(error));
    return resultado;
  }
}
