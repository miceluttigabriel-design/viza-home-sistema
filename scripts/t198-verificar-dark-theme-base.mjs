// Verificación: selector ORIGINAL/DARK en LA BASE, dark solo de fondo.
//   node scripts/t198-verificar-dark-theme-base.mjs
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

check("selector ORIGINAL / DARK", base.includes("ORIGINAL") && base.includes("DARK") && base.includes("cambiarTema"));
const selector = readFileSync(
  new URL("../src/components/viza/selector-tema.tsx", import.meta.url),
  "utf8"
);
check("preferencia guardada", selector.includes("viza-base-tema"));
check("dark solo de fondo", base.includes("#0b1220") && base.includes("temaOscuro"));
check("textos de etiquetas claros en dark", base.includes('colorEtiqueta = temaOscuro ? "#e7e5e4"'));
check("hashtag legible en dark", base.includes('temaOscuro ? "#D9B86B" : "#0d3d5e"'));
check("sin texto podés combinar varios", !base.includes("podés combinar varios"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
