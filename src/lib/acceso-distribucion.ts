// ─── ACCESO AL DEPARTAMENTO DISTRIBUCIÓN/LOGÍSTICA ────────────────────────
// STOCK GENERAL quedó eliminado. La API de distribución sigue re-validando
// por EMAIL en una lista única (mismo patrón que src/lib/usuarios-consulta.ts),
// no por rol: el supremo y los admin entran por su rol, y VILMAR entra por
// estar en esta lista.

export const EMAILS_ACCESO_DISTRIBUCION = ["viza@viza.com.py"];

export function puedeUsarDistribucion(email?: string | null): boolean {
  if (!email) return false;
  return EMAILS_ACCESO_DISTRIBUCION.includes(email.trim().toLowerCase());
}
