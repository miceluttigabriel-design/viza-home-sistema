// ─── USUARIOS DE CONSULTA (SOLO LECTURA de la Base) ───
// Lista única de emails con acceso de CONSULTA al Panel ADM: pueden VER la
// base completa (buscador, filtros, orden, paginación) y el CRM (ranking de
// presupuestos) pero NADA editable: ni celdas, ni etiquetas de color, ni
// #HASHTAG, ni guardar/borrar/importar.
//
// Pedidos del dueño:
//   · Task 79: viza.compras@viza.com.py (ENC. COMPRAS, Adriano) — solo puede
//     visualizar la base, sin etiquetar ni editar nada.
//   · Task 82: filipe.campos@viza.com.py — ADM solo para VISUALIZACIÓN de la
//     Base y el CRM (misma configuración que viza.compras@: la base no la
//     puede editar).
//   · Task 147: larazago@, juliane@, julianamoleiro@ y juliozago@ — usuarios
//     VIP: ven el CRM y la Base completa, pero NADA editable (misma regla).
//
// El control va por EMAIL y NO por rol: así el modo lectura se aplica SIEMPRE
// para estos usuarios, tengan el rol que tengan en la base. El backend también
// lo rechaza en toda escritura de productos (PUT/DELETE/etiqueta/hashtag).
//
// Para dar acceso de consulta a otro usuario en el futuro: agregar su email
// (minúsculas) a la lista de abajo y nada más — todas las validaciones (UI y
// backend) leen de acá.

export const EMAILS_SOLO_LECTURA_BASE: string[] = [
  "viza.compras@viza.com.py",
  "filipe.campos@viza.com.py",
  // Task 147 — VIPs: CRM + Base solo lectura
  "larazago@viza.com.py",
  "juliane@viza.com.py",
  "julianamoleiro@viza.com.py",
  "juliozago@viza.com.py",
  // VIP REDES SOCIALES — Vivian Maite Benitez Alvarez (2026-12-18)
  "viza.redes@viza.com.py",
];

// Devuelve true si el email recibido es un usuario de consulta (solo lectura).
// Tolera null/undefined, espacios y mayúsculas/minúsculas.
//
// Task 165 (pedido del dueño): ahora el TIPO "VIP" también es SOLO LECTURA.
// El tipo se guarda en User.role = "vip" cuando el dueño lo promueve desde el
// GDA, así que se recibe el ROL de la sesión como segundo parámetro (opcional
// para no romper los llamados viejos). Un VIP ve la Base completa y el
// Orquestador, pero no puede editar NADA: ni celdas, ni etiquetas, ni hashtag,
// ni importar, ni borrar.
import { ENCARGADOS_SUCURSAL } from "@/lib/encargados-sucursal";

// Devuelve true si el email recibido es un usuario de consulta (solo lectura).
export function esEmailSoloLectura(
  email: string | null | undefined,
  role?: string | null
): boolean {
  // VIPs (rol "vip" o lista fija) y ESPECIAL (4 encargados) son solo lectura
  // de la base: ven todo pero no editan nada.
  if (role === "vip" || role === "especial") return true;
  const e = (email || "").trim().toLowerCase();
  if (!e) return false;
  if (EMAILS_SOLO_LECTURA_BASE.includes(e)) return true;
  // Los 4 encargados de sucursal (ESPECIAL) también son solo lectura de la base.
  return !!ENCARGADOS_SUCURSAL[e];
}
