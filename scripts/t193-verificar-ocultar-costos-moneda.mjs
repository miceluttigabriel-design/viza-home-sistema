// Verificación: botoncito para ocultar COSTO R$ / R$ A GS / COSTO US$ / US$ A GS.
//   node scripts/t193-verificar-ocultar-costos-moneda.mjs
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

check("existe el bloque de 4 columnas de moneda",
  base.includes('COLS_COSTO_MONEDA = ["costBR", "rsToGs", "costUS", "usToGs"]'));
check("existe el botoncito de costos moneda", base.includes('id="btn-toggle-costos-moneda"'));
check("sigue existiendo el botoncito de sucursales", base.includes('id="btn-toggle-stock-sucursales"'));
check("la preferencia se recuerda", base.includes("viza-base-costos-moneda"));
check("columnasVisibles filtra ambos bloques",
  base.includes("costosMonedaVisibles") && base.includes("sucursalesVisibles"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
