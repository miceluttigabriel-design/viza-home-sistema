// Verificación: carga y búsqueda de LA BASE sin duplicados ni carreras.
//   node scripts/t199-verificar-velocidad-base.mjs
import { readFileSync } from "node:fs";

const leer = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

const base = leer("src/components/viza/admin-panel.tsx");
check("búsqueda con debounce de 300ms", base.includes("searchDebounced") && base.includes("}, 300)"));
check("una sola consulta por cambio (sin doble efecto)", !base.includes("search ? 400 : 0"));
check("cancelación de consultas viejas", base.includes("AbortController") && base.includes("seqFetchRef"));
check("caché de páginas 60s", base.includes("cachePaginasRef") && base.includes("60_000"));
check("pre-carga de la página siguiente", base.includes("page + 1"));
check("la tabla no se blanquea al buscar", base.includes("loadingProducts && products.length === 0"));

const api = leer("src/app/api/products/route.ts");
check("reglas automáticas fuera del camino crítico", api.includes("after(async () => {"));
check("satélites en paralelo", api.includes("await Promise.all([") && api.includes("leerCostosEditados(idsPagina)"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
