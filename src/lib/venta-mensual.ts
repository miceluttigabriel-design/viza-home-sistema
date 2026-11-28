// ═══════════════════════════════════════════════════════════════════
// VENTAS MENSUALES — pedido del dueño (dentro del botón COMPRAS)
//
// "cada vez que la base actualiza el stock ... muestra cantidad y también
//  el historial ... la información sea MENSUAL e inicie la contagem desde
//  cero a cada inicio de mes ... figure donde se vendió ... el STOCK TOTAL
//  y STOCK DE CENTRAL no llevan en cuenta".
//
// Fuente de verdad: la BAJADA DE SALDO por sucursal. No se inventan ventas:
// si NE/KT/LP/STD baja de 8 a 5, se registraron 3 unidades vendidas en esa
// sucursal. CENTRAL y STOCK TOTAL quedan FUERA por diseño.
//
// Dos tablas APARTE y AUTO-GESTIONADAS (mismo patrón de StockSucursal /
// CompraStockHistorial): se crean solas con SQL idempotente en el primer
// uso, no tocan el modelo Product y jamás rompen la importación si fallan.
//   · VentaMensual  → total del mes por producto + sucursal (UNIQUE por mes)
//   · VentaDetalle  → cada bajada detectada, con origen yOriginId
//                     (UNIQUE por corrida evita contar dos veces un reintento)
// El corte de mes es automático: el mes va en la clave, así el 1º de cada
// mes arranca en cero sin borrar el historial de los meses anteriores.
// ═══════════════════════════════════════════════════════════════════

import { createHash } from "crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  SUCURSALES_VENTA,
  type DatosVentasMensuales,
  type VentaMensualMovimiento,
  type VentaMensualProducto,
} from "@/lib/venta-mensual-types";

const TABLA_MENSUAL = "VentaMensual";
const TABLA_DETALLE = "VentaDetalle";
const ZONA = "America/Asuncion";

const formateadorMes = new Intl.DateTimeFormat("es-PY", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
});

export function mesParaguay(fecha: Date = new Date()): string {
  const partes = formateadorMes.formatToParts(fecha);
  const anio = partes.find((p) => p.type === "year")?.value ?? "0000";
  const mes = partes.find((p) => p.type === "month")?.value ?? "01";
  return `${anio}-${mes}`;
}

export function mesValido(valor: unknown): valor is string {
  return typeof valor === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor);
}

let estadoTablas: "desconocido" | "listo" | "sinDDL" = "desconocido";

const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  const msg = String((error as { message?: string } | null)?.message || "");
  return (
    code === "P2021" ||
    code === "P2022" ||
    /no such table|does not exist|relation .* does not exist/i.test(msg)
  );
};

export async function ensureTablasVentaMensual(): Promise<boolean> {
  if (estadoTablas === "listo") return true;
  if (estadoTablas === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "${TABLA_MENSUAL}" (
         "id" TEXT NOT NULL,
         "productId" TEXT NOT NULL,
         "mes" TEXT NOT NULL,
         "sucursal" TEXT NOT NULL,
         "cantidad" INTEGER NOT NULL DEFAULT 0,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "${TABLA_MENSUAL}_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "${TABLA_MENSUAL}_producto_sucursal_mes_key"
         ON "${TABLA_MENSUAL}"("productId", "sucursal", "mes")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "${TABLA_MENSUAL}_mes_idx" ON "${TABLA_MENSUAL}"("mes")`
    );
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "${TABLA_DETALLE}" (
         "id" TEXT NOT NULL,
         "origenId" TEXT NOT NULL,
         "origen" TEXT NOT NULL,
         "productId" TEXT NOT NULL,
         "sku" TEXT NOT NULL,
         "sucursal" TEXT NOT NULL,
         "mes" TEXT NOT NULL,
         "cantidad" INTEGER NOT NULL,
         "anterior" INTEGER NOT NULL,
         "actual" INTEGER NOT NULL,
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "${TABLA_DETALLE}_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "${TABLA_DETALLE}_origen_producto_sucursal_key"
         ON "${TABLA_DETALLE}"("origenId", "productId", "sucursal")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "${TABLA_DETALLE}_mes_idx" ON "${TABLA_DETALLE}"("mes")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "${TABLA_DETALLE}_producto_fecha_idx"
         ON "${TABLA_DETALLE}"("productId", "createdAt")`
    );
    estadoTablas = "listo";
    return true;
  } catch {
    estadoTablas = "sinDDL";
    return false;
  }
}

function nuevoId(): string {
  try {
    return `vm-${globalThis.crypto.randomUUID()}`;
  } catch {
    return `vm-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function entero(valor: unknown): number {
  const n = Math.floor(Number(valor) || 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export interface RegistrarBajasStockParams {
  /** saldos ANTES de aplicar la importación (todas las sucursales) */
  anterior: Map<string, Map<string, number>>;
  /** saldos DESPUÉS de aplicar la importación (todas las sucursales) */
  actual: Map<string, Map<string, number>>;
  /** productId → sku, para que el historial siga legible aunque el producto se borre */
  idsASku: Map<string, string>;
  origen?: string;
  /** ID de corrida: si el robot reintenta el MISMO archivo, no duplica ventas. */
  origenId?: string;
  fecha?: Date;
}

export interface RegistrarBajasStockResultado {
  ok: boolean;
  movimientos: number;
  unidades: number;
  errores: string[];
}

interface BajaDetectada {
  productId: string;
  sku: string;
  sucursal: string;
  mes: string;
  cantidad: number;
  anterior: number;
  actual: number;
}

/**
 * Compara saldos y registra SOLO bajadas en las 4 sucursales de venta.
 * CENTRAL nunca entra. STOCK TOTAL nunca entra (es una suma, no un nodo).
 */
export async function registrarBajasStock(
  params: RegistrarBajasStockParams
): Promise<RegistrarBajasStockResultado> {
  const resultado: RegistrarBajasStockResultado = {
    ok: false,
    movimientos: 0,
    unidades: 0,
    errores: [],
  };
  const fecha = params.fecha ?? new Date();
  const mes = mesParaguay(fecha);
  const bajas: BajaDetectada[] = [];

  for (const [productId, antes] of params.anterior) {
    const despues = params.actual.get(productId);
    for (const sucursal of SUCURSALES_VENTA) {
      const previo = entero(antes.get(sucursal));
      const actual = entero(despues?.get(sucursal));
      const cantidad = previo - actual;
      if (cantidad <= 0) continue;
      bajas.push({
        productId,
        sku: params.idsASku.get(productId) || productId,
        sucursal,
        mes,
        cantidad,
        anterior: previo,
        actual,
      });
    }
  }

  if (bajas.length === 0) {
    resultado.ok = true;
    return resultado;
  }

  const firma = bajas
    .map((b) => `${b.productId}|${b.sucursal}|${b.cantidad}`)
    .sort()
    .join(";");
  const origenId =
    params.origenId ||
    createHash("sha1").update(`${mes}|${firma}`).digest("hex").slice(0, 32);
  const origen = String(params.origen || "IMPORTACION").slice(0, 40);

  try {
    if (!(await ensureTablasVentaMensual())) {
      resultado.errores.push("No se pudieron crear las tablas de ventas mensuales.");
      return resultado;
    }

    // 1) Detalle idempotente: el UNIQUE(origenId, productId, sucursal) hace
    //    que un reintento de la misma corrida pise la fila, no la duplique.
    const LOTE = 80; // 11 columnas × 80 = 880 parámetros (< 999 SQLite)
    for (let i = 0; i < bajas.length; i += LOTE) {
      const lote = bajas.slice(i, i + LOTE);
      const values = Prisma.join(
        lote.map(
          (b) =>
            Prisma.sql`(${nuevoId()}, ${origenId}, ${origen}, ${b.productId}, ${b.sku}, ${b.sucursal}, ${b.mes}, ${b.cantidad}, ${b.anterior}, ${b.actual}, CURRENT_TIMESTAMP)`
        ),
        ", "
      );
      await db.$executeRaw(Prisma.sql`
        INSERT INTO "${Prisma.raw(TABLA_DETALLE)}"
          ("id", "origenId", "origen", "productId", "sku", "sucursal", "mes", "cantidad", "anterior", "actual", "createdAt")
        VALUES ${values}
        ON CONFLICT ("origenId", "productId", "sucursal") DO UPDATE
        SET "sku" = EXCLUDED."sku",
            "cantidad" = EXCLUDED."cantidad",
            "anterior" = EXCLUDED."anterior",
            "actual" = EXCLUDED."actual",
            "createdAt" = CURRENT_TIMESTAMP
      `);
    }

    // 2) Recalcular el total del mes DESDE EL DETALLE. Así nunca se pierde
    //    una corrección ni se cuenta dos veces una corrida repetida.
    const totals = await db.$queryRaw<Array<{
      productId: string;
      sucursal: string;
      cantidad: bigint | number | string;
    }>>(Prisma.sql`
      SELECT "productId", "sucursal", SUM("cantidad") AS "cantidad"
        FROM "${Prisma.raw(TABLA_DETALLE)}"
       WHERE "mes" = ${mes}
       GROUP BY "productId", "sucursal"
    `);

    for (let i = 0; i < totals.length; i += LOTE) {
      const lote = totals.slice(i, i + LOTE);
      const values = Prisma.join(
        lote.map((t) => Prisma.sql`(${nuevoId()}, ${t.productId}, ${mes}, ${t.sucursal}, ${Number(t.cantidad)})`),
        ", "
      );
      await db.$executeRaw(Prisma.sql`
        INSERT INTO "${Prisma.raw(TABLA_MENSUAL)}"
          ("id", "productId", "mes", "sucursal", "cantidad")
        VALUES ${values}
        ON CONFLICT ("productId", "sucursal", "mes") DO UPDATE
        SET "cantidad" = EXCLUDED."cantidad", "updatedAt" = CURRENT_TIMESTAMP
      `);
    }

    resultado.ok = true;
    resultado.movimientos = bajas.length;
    resultado.unidades = bajas.reduce((acc, b) => acc + b.cantidad, 0);
    return resultado;
  } catch (error: unknown) {
    resultado.errores.push(
      (error as { message?: string })?.message || String(error)
    );
    return resultado;
  }
}

function iso(valor: unknown): string | null {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : new Date(String(valor));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Lee TODO lo que el modal de COMPRAS muestra: ranking, historial y resumen. */
export async function leerVentasMensuales(
  mesSolicitado?: string
): Promise<DatosVentasMensuales> {
  const mes = mesValido(mesSolicitado) ? mesSolicitado : mesParaguay();
  const vacio: DatosVentasMensuales = {
    ok: true,
    mes,
    generadoEn: new Date().toISOString(),
    sucursales: [...SUCURSALES_VENTA],
    resumen: { unidades: 0, productos: 0, sucursales: 0, movimientos: 0 },
    ranking: [],
    historial: [],
    mesesDisponibles: [mesParaguay()],
  };

  try {
    if (!(await ensureTablasVentaMensual())) return vacio;

    const [totales, detalles, meses] = await Promise.all([
      db.$queryRaw<Array<{
        productId: string;
        sucursal: string;
        cantidad: bigint | number | string;
        ultimaVenta: unknown;
      }>>(Prisma.sql`
        SELECT m."productId", m."sucursal", m."cantidad", MAX(d."createdAt") AS "ultimaVenta"
          FROM "${Prisma.raw(TABLA_MENSUAL)}" m
          LEFT JOIN "${Prisma.raw(TABLA_DETALLE)}" d
            ON d."productId" = m."productId" AND d."sucursal" = m."sucursal" AND d."mes" = m."mes"
         WHERE m."mes" = ${mes} AND m."cantidad" > 0
         GROUP BY m."productId", m."sucursal", m."cantidad"
      `),
      db.$queryRaw<Array<{
        id: string;
        createdAt: unknown;
        sku: string;
        producto: string | null;
        sucursal: string;
        cantidad: bigint | number | string;
        anterior: bigint | number | string;
        actual: bigint | number | string;
        origen: string;
        origenId: string;
      }>>(Prisma.sql`
        SELECT d."id", d."createdAt", d."sku", p."name" AS "producto",
               d."sucursal", d."cantidad", d."anterior", d."actual",
               d."origen", d."origenId"
          FROM "${Prisma.raw(TABLA_DETALLE)}" d
          LEFT JOIN "Product" p ON p."id" = d."productId"
         WHERE d."mes" = ${mes} AND d."cantidad" > 0
         ORDER BY d."createdAt" DESC, d."id" DESC
         LIMIT 500
      `),
      db.$queryRaw<Array<{ mes: string }>>(Prisma.sql`
        SELECT DISTINCT "mes" FROM "${Prisma.raw(TABLA_DETALLE)}" ORDER BY "mes" DESC
      `),
    ]);

    const ids = Array.from(new Set(totales.map((t) => t.productId)));
    const productosDb = ids.length > 0
      ? await db.product.findMany({
          where: { id: { in: ids } },
          select: { id: true, sku: true, name: true, fabricante: true, tipo: true, marca: true },
        })
      : [];
    const meta = new Map(productosDb.map((p) => [p.id, p]));

    const porProducto = new Map<string, VentaMensualProducto>();
    for (const t of totales) {
      const cantidad = Math.max(0, Math.round(Number(t.cantidad) || 0));
      if (cantidad <= 0) continue;
      const p = meta.get(t.productId);
      let fila = porProducto.get(t.productId);
      if (!fila) {
        fila = {
          productId: t.productId,
          sku: p?.sku || t.productId,
          producto: p?.name || "(producto dado de baja)",
          proveedor: String(p?.fabricante || "").trim().toUpperCase() || "SIN PROVEEDOR",
          tipo: p?.tipo ?? null,
          color: p?.marca ?? null,
          total: 0,
          porSucursal: {},
          ultimaVenta: null,
        };
        porProducto.set(t.productId, fila);
      }
      fila.total += cantidad;
      fila.porSucursal[t.sucursal] = cantidad;
      const fechaUltima = iso(t.ultimaVenta);
      if (fechaUltima && (!fila.ultimaVenta || fechaUltima > fila.ultimaVenta)) {
        fila.ultimaVenta = fechaUltima;
      }
    }

    const ranking = Array.from(porProducto.values()).sort(
      (a, b) => b.total - a.total || a.sku.localeCompare(b.sku, "es")
    );

    const historial: VentaMensualMovimiento[] = detalles.map((d) => ({
      id: d.id,
      fecha: iso(d.createdAt) || "",
      sku: d.sku,
      producto: d.producto || "(producto dado de baja)",
      sucursal: d.sucursal,
      cantidad: Math.max(0, Math.round(Number(d.cantidad) || 0)),
      anterior: Math.max(0, Math.round(Number(d.anterior) || 0)),
      actual: Math.max(0, Math.round(Number(d.actual) || 0)),
      origen: d.origen,
      origenId: d.origenId,
    }));

    const mesesDisponibles = Array.from(
      new Set([mesParaguay(), ...meses.map((m) => String(m.mes || ""))])
    )
      .filter(mesValido)
      .sort((a, b) => b.localeCompare(a));

    return {
      ok: true,
      mes,
      generadoEn: new Date().toISOString(),
      sucursales: [...SUCURSALES_VENTA],
      resumen: {
        unidades: ranking.reduce((acc, r) => acc + r.total, 0),
        productos: ranking.length,
        sucursales: new Set(totales.map((t) => t.sucursal)).size,
        movimientos: historial.length,
      },
      ranking,
      historial,
      mesesDisponibles,
    };
  } catch (error) {
    if (!esErrorTablaFaltante(error)) {
      console.warn("[VENTAS MENSUALES] No se pudo leer:", error);
    }
    return { ...vacio, mesesDisponibles: [mes] };
  }
}
