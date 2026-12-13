// Verificación: panel CAMBIO corporativo con edición embutida, sin botón/modal.
//   node scripts/t196-verificar-panel-cambio.mjs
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

check("sin botón TASA DE CAMBIO", !base.includes("btn-tasa-cambio"));
check("sin modal de tasa", !base.includes("ModalTasaCambio"));
check("panel corporativo azul y dorado", base.includes("#0d3d5e") && base.includes("#D9B86B"));
check("edición embutida con inputs", base.includes("Cambio Real a Guaraní") && base.includes("Cambio Dólar a Guaraní"));
check("confirmación antes de recalcular", base.includes("¿Recalcular toda la base?"));
check("misma API de siempre", base.includes('fetch("/api/config-cambio"'));
check("solo quien puede editar abre el editor", base.includes("puedeEditarTasaCambio(user.role, user.email)"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
