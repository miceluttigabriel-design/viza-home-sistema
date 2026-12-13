// Aplica a mano la REGLA DEL DUEÑO: QUEMA STOCK / DESCONTINUADO con saldo
// cero se elimina de la Base (cualquier código). El sistema ya lo hace solo
// al abrir LA BASE, al etiquetar y al importar stock; este script es para
// correrlo cuando se quiera:
//
//   bunx tsx scripts/aplicar-regla-quema-descontinuado.ts
import { eliminarQuemaDescontinuadoSinStock } from "../src/lib/regla-quema-descontinuado";

async function main() {
  const r = await eliminarQuemaDescontinuadoSinStock(true);
  console.log(`Eliminados de la Base: ${r.eliminados}`);
  console.log(`Conservados por estar en presupuestos: ${r.conservadosEnPresupuestos}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
