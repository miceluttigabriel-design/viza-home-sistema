// ─── PERMISOS DE LA BASE DE PROVEEDORES (pedido del dueño) ───
// ¿Quién puede EDITAR y GUARDAR en la Base de Proveedores del Pedido
// Especial? SOLO:
//   · supremo_admin — siempre (dueño del sistema).
//   · viza@viza.com.py     — VILMAR CESAR ZAGO PEREIRA (admin).
//   · baltazar@viza.com.py — BALTAZAR (admin, gerente administrativo).
// Todos los demás usuarios solo VISUALIZAN la base (consulta).
//
// Regla de la casa: el control va por EMAIL en una lista única (mismo
// patrón que acceso-encargado-compra.ts), NO por rol genérico: otro
// admin que no sea Vilmar/Baltazar NO edita. La lib la usan la UI
// (muestra u oculta los botones) y la API (re-valida siempre en el
// servidor, por si llaman a mano).

export const EMAILS_QUE_EDITAN_PROVEEDORES: string[] = [
  "viza@viza.com.py", // Vilmar
  "baltazar@viza.com.py", // Baltazar
];

// true = este usuario puede editar/guardar proveedores.
export function puedeEditarProveedores(
  role?: string | null,
  email?: string | null
): boolean {
  if ((role || "").trim().toLowerCase() === "supremo_admin") return true;
  const e = (email || "").trim().toLowerCase();
  if (!e) return false;
  return EMAILS_QUE_EDITAN_PROVEEDORES.includes(e);
}
