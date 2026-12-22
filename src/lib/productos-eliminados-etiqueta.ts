import { db } from "@/lib/db";

// ═══════════════════════════════════════════════════════════════════════════
// MEMORIA DE PRODUCTOS ELIMINADOS POR ETIQUETA (pedido del dueño 2026-12-22)
//
// Problema: un producto DESCONTINUADO / QUEMA STOCK / VIZA LIQUIDA con
// saldo cero se elimina de la Base, pero al actualizar la Base con la
// importación de stock el producto VOLVÍA: como la fila ya no existía,
// la planilla lo traía como código nuevo (sin etiqueta) y se recreaba.
//
// Solución: cuando la regla elimina un producto por etiqueta, su código
// queda anotado acá con la etiqueta que tenía. En la importación:
//   · Si vuelve con saldo CERO → NO se recrea (queda fuera de la Base).
//   · Si vuelve con saldo POSITIVO → se recrea CON su etiqueta original
//     (sigue marcado DESCONTINUADO/QUEMA/VIZA LIQUIDA) y sale de esta
//     memoria; si después vuelve a cero, la regla lo elimina de nuevo.
//
// Tabla auto-gestionada (mismo patrón que Etiqueta): se crea sola con
// SQL idempotente la primera vez que se usa. Todo best-effort: si algo
// falla, la operación principal (importar, etiquetar, abrir la Base)
// sigue igual que antes.
// ═══════════════════════════════════════════════════════════════════════════

export interface ProductoEliminadoEtiqueta {
  sku: string;
  etiquetaColor: string;
  nombre: string;
}

let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2021" || code === "P2022";
};

async function ensureTabla(): Promise<boolean> {
  if (estadoTabla === "lista") return true;
  if (estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "ProductoEliminadoEtiqueta" (
         "id" TEXT NOT NULL,
         "sku" TEXT NOT NULL,
         "etiquetaColor" TEXT NOT NULL,
         "nombre" TEXT NOT NULL DEFAULT '',
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "ProductoEliminadoEtiqueta_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "ProductoEliminadoEtiqueta_sku_key"
         ON "ProductoEliminadoEtiqueta"("sku")`
    );
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

// Anota los productos que la regla acaba de eliminar (sku + etiqueta).
export async function registrarEliminadosPorEtiqueta(
  productos: { sku: string; etiquetaColor: string | null; nombre?: string | null }[]
): Promise<void> {
  const filas = productos.filter(
    (p) => p.sku && p.etiquetaColor
  ) as { sku: string; etiquetaColor: string; nombre?: string | null }[];
  if (filas.length === 0) return;
  try {
    await ensureTabla();
    for (const p of filas) {
      await db.productoEliminadoEtiqueta.upsert({
        where: { sku: p.sku },
        create: {
          sku: p.sku,
          etiquetaColor: p.etiquetaColor,
          nombre: p.nombre ?? "",
        },
        update: {
          etiquetaColor: p.etiquetaColor,
          nombre: p.nombre ?? "",
        },
      });
    }
  } catch (error) {
    // La memoria jamás rompe la eliminación.
    console.error("No se pudo anotar eliminados por etiqueta:", error);
  }
}

// Lee la memoria completa como mapa sku → etiqueta que tenía.
export async function leerEliminadosPorEtiqueta(): Promise<
  Map<string, ProductoEliminadoEtiqueta>
> {
  const intentar = async () => {
    const filas = await db.productoEliminadoEtiqueta.findMany({
      select: { sku: true, etiquetaColor: true, nombre: true },
    });
    return new Map(filas.map((f) => [f.sku, f]));
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return new Map();
    if (!(await ensureTabla())) return new Map();
    try {
      return await intentar();
    } catch {
      return new Map();
    }
  }
}

// Saca de la memoria los códigos que volvieron con saldo positivo
// (ya están de nuevo en la Base, con su etiqueta restaurada).
export async function olvidarEliminadosPorEtiqueta(
  skus: string[]
): Promise<void> {
  if (skus.length === 0) return;
  try {
    await db.productoEliminadoEtiqueta.deleteMany({
      where: { sku: { in: skus } },
    });
  } catch {
    // best-effort: si queda anotado, la próxima importación con saldo
    // positivo lo vuelve a intentar; con saldo cero la regla lo elimina.
  }
}
