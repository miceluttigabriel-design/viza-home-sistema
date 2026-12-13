// Verificación: panel único TOTAL + STOCK corporativo en LA BASE.
//   node scripts/t197-verificar-panel-base-info.mjs
import { readFileSync } from "node:fs";

const leer = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

const base = leer("src/components/viza/admin-panel.tsx");
check("la Base monta el panel único", base.includes("<PanelBaseInfo"));
check("sin cuadrito de stock en el header", !base.includes("StockImportInfoCard"));
check("sin chip TOTAL suelto", !base.includes("TOTAL: {total}"));

const card = leer("src/components/viza/stock-import-info-card.tsx");
check("panel corporativo azul y dorado", card.includes("PanelBaseInfo") && card.includes("#0d3d5e") && card.includes("#D9B86B"));
check("muestra total y stock juntos", card.includes("PRODUCTOS") && card.includes("ACTUALIZADOS"));
check("el panel de ventas conserva su cuadrito", card.includes("export function StockImportInfoCard"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
