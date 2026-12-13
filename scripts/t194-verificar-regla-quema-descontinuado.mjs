// Verificación: regla QUEMA STOCK / DESCONTINUADO con saldo cero se elimina.
//   node scripts/t194-verificar-regla-quema-descontinuado.mjs
import { readFileSync } from "node:fs";

const leer = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

const regla = leer("src/lib/regla-quema-descontinuado.ts");
check("etiquetas de la regla: dorado y rojo", regla.includes('"dorado", "rojo"'));
check("saldo cero: stock global <= 0", regla.includes("stock: { lte: 0 }"));
check("sin importar el código (sin corte 100.000)", !regla.includes("100000") && !regla.includes("CORTE"));
check("con saldo en sucursal no se borra", regla.includes("saldo: { gt: 0 }"));
check("en presupuestos no se borra", regla.includes("quoteItems: { none: {} }"));

check("se aplica al abrir la Base", leer("src/app/api/products/route.ts").includes("eliminarQuemaDescontinuadoSinStock()"));
check("se aplica al etiquetar", leer("src/app/api/products/[id]/label/route.ts").includes("eliminarQuemaDescontinuadoSinStock(true)"));
check("se aplica al importar stock", leer("src/app/api/products/import-stock/apply/route.ts").includes("eliminarQuemaDescontinuadoSinStock(true)"));
check("la pantalla avisa y saca la fila", leer("src/components/viza/admin-panel.tsx").includes("data.eliminado"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
