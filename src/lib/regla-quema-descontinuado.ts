import { db } from "@/lib/db";
import { leerEtiquetasCreadas } from "@/lib/etiquetas";
import { registrarEliminadosPorEtiqueta } from "@/lib/productos-eliminados-etiqueta";

// ═══════════════════════════════════════════════════════════════════════════
// REGLA DEL DUEÑO — QUEMA STOCK / DESCONTINUADO con saldo CERO se ELIMINA
//
// "todos os codigos productos sua linha fila inteira relacionada a este
//  codigo que seja quema de stock o descontinuado que tenha saldo ZERO
//  pode eliminar da base, nao importa se é abaixo de cem mil ou acima de
//  cem mil... deixe esta regra definida"
//
// O sea: producto etiquetado QUEMA STOCK (rojo) o DESCONTINUADO (dorado)
// con saldo cero se borra de la Base ENTERO, sin importar el código
// (esta regla manda por encima de la de códigos >= 100.000 que se
// conservan siempre en la importación de stock).
//
// Cuándo se aplica (automático, sin que nadie apriete nada):
//   · Al abrir LA BASE (admin/supremo): limpia los que ya estaban así.
//   · Al etiquetar una fila QUEMA STOCK / DESCONTINUADO: si el saldo ya
//     es cero, la fila se elimina en el acto y la pantalla avisa.
//   · Al importar stock: los que quedaron en cero se eliminan al final.
//   · Al guardar una edición que deja el stock en cero.
//
// Seguridad (para no borrar de más):
//   · Saldo cero = stock global <= 0 Y ningún saldo positivo en ninguna
//     sucursal (MATRIZ/NE/KAT/LAP/SDG). Si hay mercadería en algún lado,
//     el producto NO se toca.
//   · Producto que está dentro de un presupuesto guardado (QuoteItem) NO
//     se borra: se conserva para no perder el historial, igual que hace
//     ELIMINAR TODO. Queda contado como "conservado".
//   · Se limpian también las tablas satélite del producto (stock por
//     sucursal, hashtag, capacidad, cores, min/max, etc.).
//   · Si algo falla, la operación principal (abrir la Base, etiquetar,
//     importar) sigue igual: esta limpieza jamás la rompe.
// ═══════════════════════════════════════════════════════════════════════════

// Etiquetas fijas: dorado = DESCONTINUADO, rojo = QUEMA STOCK.
export const ETIQUETAS_QUEMA_DESCONTINUADO = ["dorado", "rojo"] as const;

const NOMBRES_QUEMA_DESCONTINUADO = new Set([
  "DESCONTINUADO",
  "QUEMA STOCK",
  "QUEMA DE STOCK",
  // 2026-12-22 (pedido del dueño, imagen de las 3 etiquetas): VIZA
  // LIQUIDA sigue la misma regla — saldo cero, fuera de la Base.
  "VIZA LIQUIDA",
]);

// ¿El nombre de una etiqueta creada es QUEMA STOCK / DESCONTINUADO?
// (por si el Supremo creó una con ese nombre además de las fijas)
export function esNombreQuemaODescontinuado(
  nombre: string | null | undefined
): boolean {
  const n = String(nombre ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
  return NOMBRES_QUEMA_DESCONTINUADO.has(n);
}

export interface ResultadoReglaQuema {
  eliminados: number;
  eliminadosIds: string[];
  conservadosEnPresupuestos: number;
}

let ultimaLimpieza = 0;
const FRENO_MS = 10 * 60 * 1000;

async function idsEtiquetasRegla(): Promise<string[]> {
  const ids: string[] = [...ETIQUETAS_QUEMA_DESCONTINUADO];
  try {
    const creadas = await leerEtiquetasCreadas();
    for (const e of creadas) {
      if (esNombreQuemaODescontinuado(e.nombre)) ids.push(e.id);
    }
  } catch {
    // sin etiquetas creadas: quedan las dos fijas de siempre
  }
  return ids;
}

export async function eliminarQuemaDescontinuadoSinStock(
  forzar = false
): Promise<ResultadoReglaQuema> {
  const vacio: ResultadoReglaQuema = {
    eliminados: 0,
    eliminadosIds: [],
    conservadosEnPresupuestos: 0,
  };
  const ahora = Date.now();
  if (!forzar && ahora - ultimaLimpieza < FRENO_MS) return vacio;
  ultimaLimpieza = ahora;

  try {
    const etiquetaIds = await idsEtiquetasRegla();

    // Candidatos: etiquetados QUEMA/DESCONTINUADO con stock global <= 0,
    // sin importar el código (abajo o arriba de 100.000, da igual).
    const candidatos = await db.product.findMany({
      where: {
        etiquetaColor: { in: etiquetaIds },
        stock: { lte: 0 },
      },
      select: { id: true, sku: true, name: true, etiquetaColor: true },
    });
    if (candidatos.length === 0) return vacio;
    const idsCandidatos = candidatos.map((p) => p.id);

    // Con presupuesto guardado NO se borra (historial intacto).
    const enPresupuestos = await db.quoteItem.findMany({
      where: { productId: { in: idsCandidatos } },
      select: { productId: true },
      distinct: ["productId"],
    });
    const idsEnPresupuestos = new Set(enPresupuestos.map((q) => q.productId));

    // Con saldo positivo en alguna sucursal NO se borra, aunque el stock
    // global diga cero (el saldo real manda).
    const idsConSaldoSucursal = new Set<string>();
    try {
      const conSaldo = await db.stockSucursal.findMany({
        where: { productId: { in: idsCandidatos }, saldo: { gt: 0 } },
        select: { productId: true },
        distinct: ["productId"],
      });
      for (const r of conSaldo) idsConSaldoSucursal.add(r.productId);
    } catch {
      // Tabla StockSucursal aún no creada: manda el stock global.
    }

    const idsABorrar = idsCandidatos.filter(
      (id) => !idsEnPresupuestos.has(id) && !idsConSaldoSucursal.has(id)
    );
    const conservadosEnPresupuestos = idsCandidatos.filter((id) =>
      idsEnPresupuestos.has(id)
    ).length;
    if (idsABorrar.length === 0) {
      return { ...vacio, conservadosEnPresupuestos };
    }

    // Limpiar tablas satélite (cada una best-effort: si una tabla
    // auto-gestionada todavía no existe, las demás siguen igual).
    const satelites = [
      () => db.stockSucursal.deleteMany({ where: { productId: { in: idsABorrar } } }),
      () => db.costoEditado.deleteMany({ where: { productId: { in: idsABorrar } } }),
      () => db.productHashtag.deleteMany({ where: { productId: { in: idsABorrar } } }),
      () => db.productCapacidad.deleteMany({ where: { productId: { in: idsABorrar } } }),
      () => db.productCores.deleteMany({ where: { productId: { in: idsABorrar } } }),
      () => db.productStockIdeal.deleteMany({ where: { productId: { in: idsABorrar } } }),
      () => db.productMinMax.deleteMany({ where: { productId: { in: idsABorrar } } }),
    ];
    for (const borrarSatelite of satelites) {
      try {
        await borrarSatelite();
      } catch {
        // tabla satélite inexistente o error menor: el borrado sigue
      }
    }

    // Borrado final RE-VALIDANDO la regla en el mismo where (etiqueta,
    // stock <= 0, sin presupuestos): si algo cambió en el medio, ese
    // producto queda fuera y no se borra.
    const resultado = await db.product.deleteMany({
      where: {
        id: { in: idsABorrar },
        etiquetaColor: { in: etiquetaIds },
        stock: { lte: 0 },
        quoteItems: { none: {} },
      },
    });

    if (resultado.count > 0) {
      console.log(
        `Regla QUEMA/DESCONTINUADO sin stock: ${resultado.count} producto(s) eliminados de la Base`
      );
    }
    // Qué ids salieron de verdad (por si la re-validación dejó alguno).
    const quedan = await db.product.findMany({
      where: { id: { in: idsABorrar } },
      select: { id: true },
    });
    const idsQuedan = new Set(quedan.map((p) => p.id));
    // MEMORIA (2026-12-22): anotar los eliminados con su etiqueta para
    // que la importación de stock no los recree con saldo cero.
    await registrarEliminadosPorEtiqueta(
      candidatos
        .filter((p) => !idsQuedan.has(p.id))
        .map((p) => ({
          sku: p.sku,
          etiquetaColor: p.etiquetaColor,
          nombre: p.name,
        }))
    );
    return {
      eliminados: resultado.count,
      eliminadosIds: idsABorrar.filter((id) => !idsQuedan.has(id)),
      conservadosEnPresupuestos,
    };
  } catch (error) {
    // La limpieza jamás rompe la operación principal.
    console.error("Error en la regla QUEMA/DESCONTINUADO sin stock:", error);
    return vacio;
  }
}
