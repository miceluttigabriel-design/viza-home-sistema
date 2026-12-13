// Rellena la MARGEN MAYORISTA vacía con la mitad del % CONTADO y completa
// el VALOR MAYORISTA vacío (pedido del dueño). El sistema ya lo hace solo
// al abrir LA BASE; este script es para correrlo a mano cuando se quiera:
//
//   bunx tsx scripts/rellenar-margen-mayorista.ts
//
// No pisa ninguna MARGEN MAYORISTA ni VALOR MAYORISTA ya cargados.
import { rellenarMargenMayoristaVacios } from "../src/lib/margen-mayorista-server";

async function main() {
  const { margenes, valores } = await rellenarMargenMayoristaVacios(true);
  console.log(`MARGEN MAYORISTA rellenadas: ${margenes}`);
  console.log(`VALOR MAYORISTA completados: ${valores}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
