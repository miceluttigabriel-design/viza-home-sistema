// Verificación: botón ORIGINAL/DARK también en el CRM, misma preferencia.
//   node scripts/t200-verificar-dark-crm.mjs
import { readFileSync } from "node:fs";

const leer = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

const selector = leer("src/components/viza/selector-tema.tsx");
check("selector compartido con clave única", selector.includes("viza-base-tema") && selector.includes("SelectorTema"));

const crm = leer("src/components/viza/crm-panel.tsx");
check("CRM monta el selector en el header", crm.includes("<SelectorTema"));
check("CRM dark solo de fondo", crm.includes("FONDO_DARK"));

const base = leer("src/components/viza/admin-panel.tsx");
check("la Base usa el mismo selector", base.includes("<SelectorTema") && base.includes("useTemaOscuro"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
