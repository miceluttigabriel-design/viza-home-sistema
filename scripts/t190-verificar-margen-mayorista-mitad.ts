// Verificación: MARGEN MAYORISTA = mitad del % CONTADO (pedido del dueño).
//   bunx tsx scripts/t190-verificar-margen-mayorista-mitad.ts
import {
  calcularValorMayorista,
  margenMayoristaDesdeContado,
  margenMayoristaVacia,
} from "../src/lib/margen-mayorista";

let fallas = 0;
function check(nombre: string, ok: boolean) {
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}`);
  if (!ok) fallas++;
}

// Ejemplo textual del dueño: contado 10% → mayorista 5%
check("10% contado → 5% mayorista", margenMayoristaDesdeContado(0.1) === 0.05);
check("20% contado → 10% mayorista", margenMayoristaDesdeContado(0.2) === 0.1);
check("7% contado → 3.5% mayorista", margenMayoristaDesdeContado(0.07) === 0.035);
check("contado vacío → sin mayorista", margenMayoristaDesdeContado(null) === null);
check("contado 0 → sin mayorista", margenMayoristaDesdeContado(0) === null);
check("mayorista null = vacía", margenMayoristaVacia(null));
check("mayorista 0 = vacía", margenMayoristaVacia(0));
check("mayorista 5% no está vacía", !margenMayoristaVacia(0.05));

// VALOR MAYORISTA con la mitad: costo prod 1.000.000, contado 10% →
// mayorista 5% → valor 1.050.000 (producto común, base COSTO PROD.)
const valor = calcularValorMayorista(
  { categoria: "ELECTRO", tipo: "HELADERA", name: "HELADERA X", costGs: 900000, costProd: 1000000 },
  margenMayoristaDesdeContado(0.1)
);
check("valor mayorista = base * 1.05", valor === 1050000);

if (fallas > 0) {
  console.error(`\n${fallas} verificación(es) fallaron`);
  process.exit(1);
}
console.log("\nTodas las verificaciones pasaron");
