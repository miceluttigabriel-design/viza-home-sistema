// ═══════════════════════════════════════════════════════════════════
// REGLA DEL DUEÑO — códigos bajos y saldo
//
// El informe de inventario del CTR ahora se exporta SIN el filtro
// predeterminado "Saldo: Mayor que '0'" (el agente lo quita antes de
// exportar). Eso hace que lleguen también los códigos con saldo 0, que
// antes faltaban en la base.
//
// Para no llenar la base de códigos viejos sin mercadería, el dueño pidió:
//   - código < 100.000  → se conserva SOLO si el saldo es mayor a cero.
//                          Con saldo 0 (o negativo) se descarta / elimina.
//   - código >= 100.000 → se conserva SIEMPRE, aunque el saldo sea 0
//                          (así no se pierde la correlatividad de
//                          seguimiento de los códigos con sus productos).
//
// Esta función es el único lugar donde vive esa regla: la usan el preview
// y el apply de import-stock para que nunca se desincronicen.
// ═══════════════════════════════════════════════════════════════════

export const CORTE_CODIGO_BAJO = 100000;

export function esCodigoBajoSinSaldo(
  sku: string | number | null | undefined,
  stock: number | null | undefined
): boolean {
  const codigo = Number(sku);
  // Códigos no numéricos (ej. "ABC-1") no entran en esta limpieza.
  if (!Number.isFinite(codigo) || codigo >= CORTE_CODIGO_BAJO) return false;

  const saldo = Number(stock);
  if (!Number.isFinite(saldo)) return true; // sin saldo legible = descartar
  return saldo <= 0;
}
