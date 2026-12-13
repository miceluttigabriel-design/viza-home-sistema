// Verificación: COPIAS + STOCK AUTO viven en GESTION OPERATIVA, no en la Base.
//   node scripts/t191-verificar-controles-gestion-operativa.mjs
import { readFileSync } from "node:fs";

const leer = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

const base = leer("src/components/viza/admin-panel.tsx");
check("la Base ya no muestra ENVIAR COPIA", !base.includes("ENVIAR COPIA"));
check("la Base ya no monta StockAutoControl", !base.includes("StockAutoControl"));
check("la Base ya no tiene la lógica de copias", !base.includes("backupActivado"));

const gestion = leer("src/components/viza/gestion-accesos.tsx");
check("GESTION OPERATIVA monta CopiasSeguridadControl", gestion.includes("<CopiasSeguridadControl />"));
check("GESTION OPERATIVA monta StockAutoControl", gestion.includes("<StockAutoControl />"));

const copias = leer("src/components/viza/copias-seguridad-control.tsx");
check("el control de copias conserva interruptor y botón", copias.includes("COPIAS:") && copias.includes("ENVIAR COPIA"));

const apiSwitch = leer("src/app/api/stock-auto/route.ts");
const apiPedido = leer("src/app/api/stock-auto/pedido/route.ts");
check("mover el interruptor exige Supremo", apiSwitch.includes("puedeEditarBackup"));
check("pedir ACTUALIZAR exige Supremo", apiPedido.includes("puedeEditarBackup"));

const apiRobot = leer("src/app/api/stock-auto/agente/route.ts");
check("el robot sigue con su permiso de siempre", apiRobot.includes("puedeControlarStockAuto"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
