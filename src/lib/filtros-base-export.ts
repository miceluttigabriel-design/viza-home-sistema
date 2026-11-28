// ═══════════════════════════════════════════════════════════════════
// FILTROS DE LA BASE — espejo único para los exports
//
// La lista de precios y el relatorio de compras tienen que bajar EXACTAMENTE
// las filas que el admin está viendo: búsqueda, etiquetas (se pueden combinar),
// filtros por columna y orden. Antes ese `where` estaba duplicado; ahora vive
// acá para que los dos exports no se desincronicen.
// ═══════════════════════════════════════════════════════════════════

import { aplicarCondicionesEtiqueta, condicionesEtiqueta } from "@/lib/filtro-etiqueta";
import { idsPorCapacidad } from "@/lib/producto-capacidad";
import { idsPorCores } from "@/lib/producto-cores";

export async function whereParaFiltrosBase(
  searchParams: URLSearchParams,
  veBaseCompleta: boolean
): Promise<Record<string, unknown>> {
  const where: Record<string, unknown> = {};

  const category = searchParams.get("category");
  const sku = searchParams.get("sku");
  const search = searchParams.get("search");
  const etiquetaColor = searchParams.get("etiquetaColor");

  if (category && category !== "Todas") where.category = category;
  if (sku) where.sku = { contains: sku };

  const condsEtiqueta = await condicionesEtiqueta(etiquetaColor, veBaseCompleta);
  aplicarCondicionesEtiqueta(where, condsEtiqueta);

  if (search) {
    const orList: Record<string, unknown>[] = [
      { name: { contains: search, mode: "insensitive" } },
      { sku: { contains: search, mode: "insensitive" } },
      { brand: { contains: search, mode: "insensitive" } },
      { subcategory: { contains: search, mode: "insensitive" } },
      { fabricante: { contains: search, mode: "insensitive" } },
      { tipo: { contains: search, mode: "insensitive" } },
      { marca: { contains: search, mode: "insensitive" } },
      { modelo: { contains: search, mode: "insensitive" } },
      { referencia: { contains: search, mode: "insensitive" } },
    ];
    const idsCap = await idsPorCapacidad(search.trim(), null);
    if (idsCap.length > 0) orList.push({ id: { in: idsCap } });
    const idsCores = await idsPorCores(search.trim(), null);
    if (idsCores.length > 0) orList.push({ id: { in: idsCores } });
    where.OR = orList;
  }

  let columnFilters: Record<string, string[]> = {};
  const filtersParam = searchParams.get("filters");
  if (filtersParam) {
    try {
      const parsed: unknown = JSON.parse(filtersParam);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (Array.isArray(v) && v.length > 0) columnFilters[k] = v.map(String);
        }
      }
    } catch {
      // filtros inválidos → se ignoran (igual que el GET /api/products)
    }
  }

  for (const [col, values] of Object.entries(columnFilters)) {
    if (col === "capacidad") {
      const idsCap = await idsPorCapacidad(null, values);
      where.id = { in: idsCap.length > 0 ? idsCap : ["__sin_coincidencia__"] };
      continue;
    }
    if (col === "cores") {
      const idsCores = await idsPorCores(null, values);
      where.id = { in: idsCores.length > 0 ? idsCores : ["__sin_coincidencia__"] };
      continue;
    }
    where[col] = { in: values };
  }

  return where;
}
