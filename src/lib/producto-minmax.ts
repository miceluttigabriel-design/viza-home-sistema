// ─── MIN / MAX DE STOCK POR PRODUCTO (pedido del dueño) ───
//
// Columnas NUEVAS "MIN" y "MAX" en la Base, a la DERECHA de STOCK. El admin
// anota, por producto, el stock MÍNIMO (punto de reposición) y el MÁXIMO
// (techo de compra). Es dato de trabajo: no dispara nada por sí solo.
//
// ¿Por qué tabla APARTE y no dos columnas más del modelo Product?
// Misma lección de la casa que ProductCapacidad / ProductCores /
// ProductStockIdeal: tocar Product con columnas nuevas rompía la app
// cuando el `prisma db push` no se había ejecutado. Con una tabla
// AUTO-GESTIONADA (mismo patrón ya en producción):
//   · si la tabla todavía no existe, la PRIMERA operación que la usa la
//     crea sola con SQL idempotente (mismos nombres que generaría el
//     `prisma db push` del schema, así que correrlo después no ve
//     ninguna diferencia);
//   · si algo falla, leerMinMax devuelve mapa vacío (la Base sigue
//     funcionando igual, sin MIN/MAX) y guardarMinMax devuelve false —
//     nada más se ve afectado.
//
// Lib server-side (usa Prisma). La UI la ve como los campos "stockMin" y
// "stockMax" de cada producto (GET /api/products los fusiona, igual que
// capacidad y cores).
import { db } from "@/lib/db";

export interface MinMaxProducto {
  min: number;
  max: number;
}

// Estado por instancia de serverless (evita repetir el DDL en cada request).
let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

// Prisma avisa con P2021/P2022 cuando la tabla/columna todavía no existe.
const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2021" || code === "P2022";
};

// Crea la tabla si no existe. Idempotente e inofensiva: SOLO agrega una
// tabla nueva, jamás toca datos existentes. Mismos nombres que el schema.
export async function ensureTablaProductMinMax(): Promise<boolean> {
  if (estadoTabla === "lista") return true;
  if (estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "ProductMinMax" (
         "id" TEXT NOT NULL,
         "productId" TEXT NOT NULL,
         "stockMin" INTEGER NOT NULL DEFAULT 0,
         "stockMax" INTEGER NOT NULL DEFAULT 0,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "ProductMinMax_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "ProductMinMax_productId_key"
         ON "ProductMinMax"("productId")`
    );
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

// ─── Lectura: MIN/MAX de una página de productos ───
// Devuelve Map productId → { min, max }. Si la tabla no existe todavía →
// se crea sola y se reintenta una vez; si aun así falla, devuelve el mapa
// vacío y la app sigue funcionando igual que siempre.
export async function leerMinMax(
  productIds: string[]
): Promise<Map<string, MinMaxProducto>> {
  const intentar = async (): Promise<Map<string, MinMaxProducto>> => {
    const mapa = new Map<string, MinMaxProducto>();
    if (productIds.length === 0) return mapa;
    const filas = await db.productMinMax.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, stockMin: true, stockMax: true },
    });
    for (const f of filas) {
      mapa.set(f.productId, { min: f.stockMin, max: f.stockMax });
    }
    return mapa;
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return new Map();
    if (!(await ensureTablaProductMinMax())) return new Map();
  }
  try {
    return await intentar();
  } catch {
    return new Map();
  }
}

// ─── Lectura global: qué productos tienen MIN/MAX configurados ───
// El motor de compra necesita descubrir productos que ya tienen MIN/MAX
// pero todavía NO aparecen en StockSucursal (stock 0 en las 5 sucursales).
// Sin esta lectura, un producto con MIN 15 / MAX 45 y STOCK TOTAL 0 quedaría
// fuera del análisis y el botón COMPRAS no lo mostraría — justo el caso que
// el dueño quiere detectar. Misma tolerancia a tabla ausente que leerMinMax.
export async function leerMinMaxConfigurados(): Promise<Map<string, MinMaxProducto>> {
  const intentar = async (): Promise<Map<string, MinMaxProducto>> => {
    const mapa = new Map<string, MinMaxProducto>();
    const filas = await db.productMinMax.findMany({
      where: {
        OR: [{ stockMin: { gt: 0 } }, { stockMax: { gt: 0 } }],
      },
      select: { productId: true, stockMin: true, stockMax: true },
    });
    for (const f of filas) {
      mapa.set(f.productId, { min: f.stockMin, max: f.stockMax });
    }
    return mapa;
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return new Map();
    if (!(await ensureTablaProductMinMax())) return new Map();
  }
  try {
    return await intentar();
  } catch {
    return new Map();
  }
}

// ─── Escritura: MIN/MAX de UN producto ───
// Los dos valores se guardan siempre (0 es un valor válido: "sin mínimo /
// sin máximo configurado"). Si la tabla no existe todavía → se crea sola y
// se reintenta una vez. Si aun así falla devuelve false (el PUT responde
// igual y el guardado principal no se ve afectado).
export async function guardarMinMax(
  productId: string,
  stockMin: number,
  stockMax: number
): Promise<boolean> {
  const entero = (v: unknown): number => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const min = entero(stockMin);
  const max = entero(stockMax);

  const intentar = async (): Promise<boolean> => {
    await db.productMinMax.upsert({
      where: { productId },
      create: { productId, stockMin: min, stockMax: max },
      update: { stockMin: min, stockMax: max },
    });
    return true;
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return false;
    if (!(await ensureTablaProductMinMax())) return false;
  }
  try {
    return await intentar();
  } catch {
    return false;
  }
}
