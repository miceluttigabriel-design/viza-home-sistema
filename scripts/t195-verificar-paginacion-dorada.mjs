// Verificación: sin leyenda de bolitas y paginación dorada/azul con saltos.
//   node scripts/t195-verificar-paginacion-dorada.mjs
import { readFileSync } from "node:fs";

const base = readFileSync(
  new URL("../src/components/viza/admin-panel.tsx", import.meta.url),
  "utf8"
);
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

check("sin bolita Calculado automático", !base.includes("Calculado automático\n"));
check("botones dorados de la casa", base.includes("#b89853 0%, #D9B86B"));
check("página actual azul", base.includes("#155789 0%, #1e6ba8"));
check("salto de 10 páginas", base.includes("page - 10") && base.includes("page + 10"));
check("botón PRIMERA", base.includes("PRIMERA") && base.includes("setPage(1)"));
check("botón ÚLTIMA directo", base.includes("ÚLTIMA") && base.includes("setPage(totalPages)"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
