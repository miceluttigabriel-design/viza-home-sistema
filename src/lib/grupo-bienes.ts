// ═══════════════════════════════════════════════════════════════════════════
// GRUPO "BIENES" — BLOQUEADO PARA COTIZAR (pedido del dueño)
//
// "apenas los productos que estan dentro de este grupo Bienes hay que
//  bloquear con un x no pudiendo cotar, los demas todos se pueden cotar"
//
// El GRUPO de la BASE es el campo `categoria` del producto (columna CQ
// "CATEGORIA" del Excel). Los productos de ese grupo SE SIGUEN MOSTRANDO en
// los buscadores del vendedor, pero con una X y SIN poder agregarse a ningún
// cotizador (Ventas, SAFRA, MAYORISTA, CHEQUE). El resto se cotiza normal.
//
// El chequeo es tolerante a mayúsculas, espacios y variantes del nombre
// ("BIENES", " bienes ", "BIENES DE EMPRESA"). Si `categoria` viene null,
// undefined o vacío, el producto NO está bloqueado.
//
// Se usa SOLO del lado del cliente (presentación). No toca la BD, ni el
// import/export, ni los cálculos, ni los roles/permisos.
// ═══════════════════════════════════════════════════════════════════════════

/** Texto que se muestra en la etiqueta roja del producto bloqueado. */
export const GRUPO_BIENES_ETIQUETA = "BIENES";

/** Mensaje del tooltip / aviso al intentar cotizar un producto BIENES. */
export const GRUPO_BIENES_AVISO =
  "Producto del GRUPO BIENES: no se puede cotizar";

/** true si `categoria` (GRUPO de la BASE) pertenece al grupo BIENES. */
export function esGrupoBienes(categoria: unknown): boolean {
  const valor = String(categoria ?? "")
    .trim()
    .toUpperCase();
  if (!valor) return false;
  return valor.includes("BIENES");
}
