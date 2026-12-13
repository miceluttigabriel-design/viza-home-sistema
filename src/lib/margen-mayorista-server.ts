import { db } from "@/lib/db";

// ─── RELLENO AUTOMÁTICO: MARGEN MAYORISTA vacía = mitad del % CONTADO ───
// Pedido del dueño: toda celda de MARGEN MAYORISTA sin valor se registra
// sola con la mitad del % CONTADO (10% contado → 5% mayorista).
//
// Se ejecuta al abrir LA BASE (GET /api/products con vista completa), con
// freno de 10 minutos por instancia: el primer acceso rellena todo lo que
// estaba vacío y los siguientes no encuentran nada que hacer. Es
// idempotente y NUNCA pisa una MARGEN MAYORISTA ya cargada (manual o de
// planilla): solo toca null/0. Si falla, la lista de productos carga igual.
//
// De paso completa el VALOR MAYORISTA solo donde también estaba vacío,
// con la fórmula de siempre (AIRES sobre COSTO GS, demás sobre COSTO
// PROD.; un VALOR cargado a mano jamás se toca).

let ultimoRelleno = 0;
const FRENO_MS = 10 * 60 * 1000;

export async function rellenarMargenMayoristaVacios(
  forzar = false
): Promise<{ margenes: number; valores: number }> {
  const ahora = Date.now();
  if (!forzar && ahora - ultimoRelleno < FRENO_MS) {
    return { margenes: 0, valores: 0 };
  }
  ultimoRelleno = ahora;
  try {
    const margenes = await db.$executeRawUnsafe(
      `UPDATE "Product"
          SET "margenTecnico" = "marginContado" / 2
        WHERE ("margenTecnico" IS NULL OR "margenTecnico" = 0)
          AND "marginContado" > 0`
    );
    const valores = await db.$executeRawUnsafe(
      `UPDATE "Product"
          SET "valorTecnico" =
            (CASE
               WHEN COALESCE("categoria", '') ILIKE '%AIRE%'
                 OR COALESCE("tipo", '') ILIKE 'AIRE%'
                 OR COALESCE("name", '') ILIKE 'AIRE%'
               THEN COALESCE("costGs", 0)
               ELSE COALESCE("costProd", 0)
             END) * (1 + "margenTecnico")
        WHERE ("valorTecnico" IS NULL OR "valorTecnico" = 0)
          AND "margenTecnico" > 0
          AND (CASE
                 WHEN COALESCE("categoria", '') ILIKE '%AIRE%'
                   OR COALESCE("tipo", '') ILIKE 'AIRE%'
                   OR COALESCE("name", '') ILIKE 'AIRE%'
                 THEN COALESCE("costGs", 0)
                 ELSE COALESCE("costProd", 0)
               END) > 0`
    );
    return { margenes, valores };
  } catch (error) {
    // Jamás frenar la carga de la Base por el relleno.
    console.error("Error rellenando MARGEN MAYORISTA vacías:", error);
    return { margenes: 0, valores: 0 };
  }
}
