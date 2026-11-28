// Tipos client-safe de VENTAS MENSUALES (pedido del dueño).
// Este archivo NO importa Prisma ni db: se puede usar desde el modal de
// COMPRAS sin arrastrar servidor al bundle del navegador.

export const SUCURSALES_VENTA = [
  "NUEVA ESPERANZA",
  "KATUETE",
  "LA PALOMA",
  "SALTOS DEL GUAIRA",
] as const;

export type SucursalVenta = (typeof SUCURSALES_VENTA)[number];

export interface VentaMensualProducto {
  productId: string;
  sku: string;
  producto: string;
  proveedor: string;
  tipo: string | null;
  color: string | null;
  total: number;
  porSucursal: Record<string, number>;
  ultimaVenta: string | null;
}

export interface VentaMensualMovimiento {
  id: string;
  fecha: string;
  sku: string;
  producto: string;
  sucursal: string;
  cantidad: number;
  anterior: number;
  actual: number;
  origen: string;
  origenId: string;
}

export interface ResumenVentasMensuales {
  unidades: number;
  productos: number;
  sucursales: number;
  movimientos: number;
}

export interface DatosVentasMensuales {
  ok: boolean;
  mes: string;
  generadoEn: string;
  sucursales: string[];
  resumen: ResumenVentasMensuales;
  /** Ordenado por total descendente: es el ranking del mes. */
  ranking: VentaMensualProducto[];
  historial: VentaMensualMovimiento[];
  mesesDisponibles: string[];
}

export function etiquetaMes(mes: string): string {
  const [anio, numero] = String(mes || "").split("-");
  const n = Number(numero);
  const nombres = [
    "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
    "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
  ];
  if (!anio || !Number.isInteger(n) || n < 1 || n > 12) return String(mes || "—");
  return `${nombres[n - 1]} ${anio}`;
}
