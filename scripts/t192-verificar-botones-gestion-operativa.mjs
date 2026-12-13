// Verificación: CREAR ETIQUETA y ELIMINAR TODO viven en GESTION OPERATIVA.
//   node scripts/t192-verificar-botones-gestion-operativa.mjs
import { readFileSync } from "node:fs";

const leer = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let fallas = 0;
const check = (nombre, ok) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
};

const base = leer("src/components/viza/admin-panel.tsx");
check("la Base ya no muestra CREAR ETIQUETA", !base.includes("btn-crear-etiqueta"));
check("la Base ya no muestra ELIMINAR TODO", !base.includes("btn-delete-all"));
check("la Base conserva las etiquetas en filtros/filas", base.includes("etiquetasCreadas"));

const gestion = leer("src/components/viza/gestion-accesos.tsx");
check("GESTION OPERATIVA monta CrearEtiquetaControl", gestion.includes("<CrearEtiquetaControl />"));
check("GESTION OPERATIVA monta EliminarTodoControl", gestion.includes("<EliminarTodoControl />"));

const etiqueta = leer("src/components/viza/crear-etiqueta-control.tsx");
check("el control de etiqueta conserva botón y modal", etiqueta.includes("CREAR ETIQUETA") && etiqueta.includes("ModalCrearEtiqueta"));

const eliminar = leer("src/components/viza/eliminar-todo-control.tsx");
check("el control de borrado conserva botón y doble confirmación",
  eliminar.includes("ELIMINAR TODO") && eliminar.includes("deleteAllConfirmCheck"));

if (fallas) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
