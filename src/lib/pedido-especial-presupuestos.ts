// ============================================================
// PEDIDO ESPECIAL — HISTORIAL DE PRESUPUESTOS (Task 113 v3, pedido
// del dueño) — SERVIDOR
//
// El dueño pidió: "los encargados de sucursales quiero que ellos
// puedan ver el histórico de presupuestos de pedido especial
// generados… y la situación de los mismos, si fue generado y si está
// como aprobado… el vendedor va a tener una opción de marcar como
// aprobado… y de ahí el encargado de sucursal va a poder ver este
// como aprobado".
//
// O sea:
//   · El vendedor GUARDA su presupuesto desde la pantalla PEDIDO
//     ESPECIAL → queda con estado GENERADO.
//   · El vendedor puede MARCARLO APROBADO (botón propio).
//   · El ENCARGADO de sucursal ve el historial de SU sucursal con la
//     situación de cada uno (SOLO LECTURA: él no aprueba los de sus
//     vendedores, solo los VE).
//   · admin / supremo_admin ven TODO el historial.
//
// TABLA AUTO-GESTIONADA (mismo patrón probado de PedidoEspecialConfig /
// UsuarioSucursal / TasaCambio): si la tabla todavía no existe en la
// base, la PRIMERA operación que la usa la crea SOLA con SQL
// idempotente (CREATE TABLE IF NOT EXISTS) — sin pasos manuales y sin
// `prisma db push` obligatorio. NUNCA rompe la app: las lecturas
// devuelven lista vacía si algo falla.
//
// NÚMEROS: ESPECIAL-01, ESPECIAL-02… desde QuoteSequence (plan
// "ESPECIAL"), la MISMA mecánica de MAYOR-01 / SAFRA-01 / CHEQUE-01 —
// cuenta PROPIA por usuario.
//
// El cálculo NO se confía al cliente: la API recalcula en el servidor
// con calcularPedidoEspecial() y los % de la Base (fuente de verdad),
// y guarda el resultado congelado.
// ============================================================
import { db } from "@/lib/db";
import {
  calcularPedidoEspecial,
  diasDesdeEmision,
  diasHastaFecha,
  esMotoCheque,
  fechaISOValida,
  MAX_MESES_SAFRA,
  refuerzoFueraDePlazo,
  type PlanPedidoEspecial,
  type FilaCronogramaEspecial,
  type ChequeEspecial,
} from "@/lib/pedido-especial-calc";
import { listarCombinaciones } from "@/lib/pedido-especial";
import { porcentajesDeLaBase } from "@/lib/pedido-especial-porcentajes";
import { getTasasCambio } from "@/lib/tasas-cambio";
import { nextSequentialQuoteNumber } from "@/lib/quote-number";
import { esProductoAire } from "@/lib/margen-mayorista";

// Largo máximo de la descripción del producto.
export const DESCRIPCION_MAX = 200;

// Cuántas filas devuelve el historial (los más nuevos primero).
export const HISTORIAL_LIMITE = 200;

const PLANES_VALIDOS = new Set<PlanPedidoEspecial>([
  "contado",
  "cuotas_con_entrega",
  "cuotas_sin_entrega",
  "mayorista",
  "safra",
  "cheque",
]);

// Prisma avisa con P2021/P2022 cuando la tabla/columna todavía no existe.
const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2021" || code === "P2022";
};

const esErrorDuplicado = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === "P2002";

// Estado por instancia de serverless (evita repetir el DDL en cada request).
let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

// Crea la tabla si no existe. Idempotente e inofensiva: SOLO agrega una
// tabla nueva (y sus índices), jamás toca datos existentes. Usa los
// MISMOS nombres de tabla/columna/índice que generaría `npx prisma db
// push` con el schema del repo, así que correr el db push después no ve
// ninguna diferencia.
export async function ensureTablaPedidoEspecialPresupuestos(
  forzar = false
): Promise<boolean> {
  if (!forzar && estadoTabla === "lista") return true;
  if (!forzar && estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "PedidoEspecialPresupuesto" (
         "id" TEXT NOT NULL,
         "numero" TEXT NOT NULL,
         "vendedorEmail" TEXT NOT NULL,
         "vendedorNombre" TEXT NOT NULL DEFAULT '',
         "sucursal" TEXT NOT NULL DEFAULT '',
         "proveedor" TEXT NOT NULL,
         "grupo" TEXT NOT NULL DEFAULT '',
         "tipoProducto" TEXT NOT NULL DEFAULT '',
         "descripcion" TEXT NOT NULL DEFAULT '',
         "clienteNombre" TEXT NOT NULL DEFAULT '',
         "clienteTelefono" TEXT NOT NULL DEFAULT '',
         "clienteDocumento" TEXT NOT NULL DEFAULT '',
         "clienteObservaciones" TEXT NOT NULL DEFAULT '',
         "modoCosto" TEXT NOT NULL DEFAULT 'gs',
         "costoOriginal" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "costoGs" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "cambioUS" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "plan" TEXT NOT NULL,
         "cuotas" INTEGER NOT NULL DEFAULT 0,
         "pctContado" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "pct1A6" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "pct7A13" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "pct14A30" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "pctTecnico" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "pctSafra" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "valorContado" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "cuotaValor" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "valorTecnico" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "totalIntereses" DOUBLE PRECISION NOT NULL DEFAULT 0,
         "detalle" TEXT NOT NULL DEFAULT '',
         "estado" TEXT NOT NULL DEFAULT 'GENERADO',
         "idCtr" TEXT NOT NULL DEFAULT '',
         "fechaAprobado" TIMESTAMP(3),
         "fechaVerificado" TIMESTAMP(3),
         "verificadoPorEmail" TEXT NOT NULL DEFAULT '',
         "verificadoPorNombre" TEXT NOT NULL DEFAULT '',
         "ordenGenerada" BOOLEAN NOT NULL DEFAULT FALSE,
         "ordenNumero" TEXT NOT NULL DEFAULT '',
         "ordenFecha" TIMESTAMP(3),
         "ordenObservacion" TEXT NOT NULL DEFAULT '',
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "PedidoEspecialPresupuesto_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "PedidoEspecialPresupuesto_numero_key"
       ON "PedidoEspecialPresupuesto"("numero")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "PedidoEspecialPresupuesto_vendedorEmail_idx"
       ON "PedidoEspecialPresupuesto"("vendedorEmail")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "PedidoEspecialPresupuesto_sucursal_idx"
       ON "PedidoEspecialPresupuesto"("sucursal")`
    );
    // Columnas agregadas en versiones posteriores: si la tabla ya
    // existía, se completan solas. NO se tragan errores acá: si un
    // ALTER falla, ensure devuelve false y el guardado reintenta con
    // reparación forzada en vez de fallar siempre con P2022.
    const columnasNuevas = [
      `"grupo" TEXT NOT NULL DEFAULT ''`,
      `"clienteNombre" TEXT NOT NULL DEFAULT ''`,
      `"clienteTelefono" TEXT NOT NULL DEFAULT ''`,
      `"clienteDocumento" TEXT NOT NULL DEFAULT ''`,
      `"clienteObservaciones" TEXT NOT NULL DEFAULT ''`,
      `"idCtr" TEXT NOT NULL DEFAULT ''`,
      `"fechaVerificado" TIMESTAMP(3)`,
      `"verificadoPorEmail" TEXT NOT NULL DEFAULT ''`,
      `"verificadoPorNombre" TEXT NOT NULL DEFAULT ''`,
      `"ordenGenerada" BOOLEAN NOT NULL DEFAULT FALSE`,
      `"ordenNumero" TEXT NOT NULL DEFAULT ''`,
      `"ordenFecha" TIMESTAMP(3)`,
      `"ordenObservacion" TEXT NOT NULL DEFAULT ''`,
    ];
    for (const columna of columnasNuevas) {
      await db.$executeRawUnsafe(
        `ALTER TABLE "PedidoEspecialPresupuesto" ADD COLUMN IF NOT EXISTS ${columna}`
      );
    }
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

// ─── Fila tal como la recibe la UI (todo serializable) ───

// Ítem del pedido especial: varios ítems del MISMO proveedor, cada uno
// con descripción, cantidad y costo unitario (pedido del dueño). Van
// congelados en el JSON de `detalle` — sin migración de tabla — y el
// costo del plan es la suma cantidad × costo de todos los ítems.
export interface ItemPedidoEspecial {
  descripcion: string;
  cantidad: number;
  costo: number; // costo UNITARIO en la moneda de modoCosto
}

export const MAX_ITEMS_PEDIDO_ESPECIAL = 20;

// Desglose congelado del cálculo (JSON en la columna `detalle`).
export interface DetallePresupuesto {
  items?: ItemPedidoEspecial[];
  modoCosto?: "usd" | "gs";
  costoOriginal?: number;
  costoProd?: number;
  margenAplicado?: number;
  // CUOTAS CON ENTREGA: entrega inicial cargada por el vendedor (0 = la
  // 1ª cuota hace de entrega, comportamiento de siempre).
  entrega?: number;
  recargoSinEntregaPct?: number;
  fechaInicioPago?: string;
  safraEntrada?: number;
  safraMeses?: number;
  safraFechas?: string[];
  esMoto?: boolean;
  tasaChequePct?: number;
  plazoPromedioMeses?: number;
  cronograma?: FilaCronogramaEspecial[];
  cheques?: ChequeEspecial[];
}

export interface PresupuestoPedidoEspecial {
  id: string;
  numero: string;
  vendedorEmail: string;
  vendedorNombre: string;
  sucursal: string;
  proveedor: string;
  // GRUPO de la BASE (columna CATEGORIA) — selector principal del PEDIDO
  // ESPECIAL desde la v8 (pedido del dueño). `tipoProducto` queda OPCIONAL.
  grupo: string;
  tipoProducto: string;
  descripcion: string;
  // DATOS DEL CLIENTE (pedido del dueño: "el cuadro para completar del
  // cliente es muy importante en el plan pedido especial").
  clienteNombre: string;
  clienteTelefono: string;
  clienteDocumento: string;
  clienteObservaciones: string;
  modoCosto: string;
  costoOriginal: number;
  costoGs: number;
  cambioUS: number;
  plan: string;
  cuotas: number;
  pctContado: number;
  pct1A6: number;
  pct7A13: number;
  pct14A30: number;
  pctTecnico: number;
  pctSafra: number;
  valorContado: number;
  cuotaValor: number;
  valorTecnico: number;
  total: number;
  totalIntereses: number;
  detalle: DetallePresupuesto | null;
  estado: string; // "GENERADO" | "APROBADO" | "VERIFICADO"
  // Task 113 v5: N° de crédito ("ID CTR") anotado al APROBAR (vacío en
  // GENERADO). El encargado de sucursal lo verifica en el historial.
  idCtr: string;
  fechaAprobado: string | null;
  // Task 113 v6: VERIFICADO del encargado + ORDEN DE COMPRA generada.
  fechaVerificado: string | null;
  verificadoPorNombre: string;
  // Task 113 v7 (orden de compra): correo del encargado que verificó —
  // sale en el PDF de la orden junto a su nombre completo.
  verificadoPorEmail: string;
  ordenGenerada: boolean;
  ordenNumero: string;
  ordenFecha: string | null;
  ordenObservacion: string;
  createdAt: string;
}

// Filas crudas de Prisma → forma serializable (parsea el JSON del
// desglose con try/catch: si algo venía corrupto, detalle = null).
function aFila(f: {
  id: string;
  numero: string;
  vendedorEmail: string;
  vendedorNombre: string;
  sucursal: string;
  proveedor: string;
  grupo: string;
  tipoProducto: string;
  descripcion: string;
  clienteNombre: string;
  clienteTelefono: string;
  clienteDocumento: string;
  clienteObservaciones: string;
  modoCosto: string;
  costoOriginal: number;
  costoGs: number;
  cambioUS: number;
  plan: string;
  cuotas: number;
  pctContado: number;
  pct1A6: number;
  pct7A13: number;
  pct14A30: number;
  pctTecnico: number;
  pctSafra: number;
  valorContado: number;
  cuotaValor: number;
  valorTecnico: number;
  total: number;
  totalIntereses: number;
  detalle: string;
  estado: string;
  idCtr: string;
  fechaAprobado: Date | null;
  fechaVerificado: Date | null;
  verificadoPorNombre: string;
  verificadoPorEmail: string;
  ordenGenerada: boolean;
  ordenNumero: string;
  ordenFecha: Date | null;
  ordenObservacion?: string | null;
  createdAt: Date;
}): PresupuestoPedidoEspecial {
  let detalle: DetallePresupuesto | null = null;
  try {
    if (f.detalle) detalle = JSON.parse(f.detalle) as DetallePresupuesto;
  } catch {
    detalle = null;
  }
  return {
    id: f.id,
    numero: f.numero,
    vendedorEmail: f.vendedorEmail,
    vendedorNombre: f.vendedorNombre,
    sucursal: f.sucursal,
    proveedor: f.proveedor,
    grupo: f.grupo ?? "",
    tipoProducto: f.tipoProducto ?? "",
    descripcion: f.descripcion,
    clienteNombre: f.clienteNombre ?? "",
    clienteTelefono: f.clienteTelefono ?? "",
    clienteDocumento: f.clienteDocumento ?? "",
    clienteObservaciones: f.clienteObservaciones ?? "",
    modoCosto: f.modoCosto,
    costoOriginal: f.costoOriginal,
    costoGs: f.costoGs,
    cambioUS: f.cambioUS,
    plan: f.plan,
    cuotas: f.cuotas,
    pctContado: f.pctContado,
    pct1A6: f.pct1A6,
    pct7A13: f.pct7A13,
    pct14A30: f.pct14A30,
    pctTecnico: f.pctTecnico,
    pctSafra: f.pctSafra,
    valorContado: f.valorContado,
    cuotaValor: f.cuotaValor,
    valorTecnico: f.valorTecnico,
    total: f.total,
    totalIntereses: f.totalIntereses,
    detalle,
    estado: f.estado,
    idCtr: f.idCtr ?? "",
    fechaAprobado: f.fechaAprobado ? new Date(f.fechaAprobado).toISOString() : null,
    fechaVerificado: f.fechaVerificado ? new Date(f.fechaVerificado).toISOString() : null,
    verificadoPorNombre: f.verificadoPorNombre ?? "",
    verificadoPorEmail: f.verificadoPorEmail ?? "",
    ordenGenerada: !!f.ordenGenerada,
    ordenNumero: f.ordenNumero ?? "",
    ordenFecha: f.ordenFecha ? new Date(f.ordenFecha).toISOString() : null,
    ordenObservacion: f.ordenObservacion ?? "",
    createdAt: new Date(f.createdAt).toISOString(),
  };
}

// ─── HISTORIAL (GET) — NUNCA lanza, NUNCA rompe ───
// Task 113 v6 (pedido del dueño): "el encargado de sucursal va poder ver
// de todas las sucursales pero hay que crear un filtro nel historial
// para que el pueda ver apenas en su sucursal también para facilitar".
//   · puedeVerTodo       → ESPECIAL/ADMIN/VIP: TODOS, todas las
//     sucursales (filtro opcional; encargado arranca en la suya)
//   · resto (común)      → SOLO los propios (el filtro no aplica)
export async function listarPresupuestos(opts: {
  email: string;
  puedeVerTodo: boolean;
  sucursalFiltro?: string | null; // "" = TODAS (sin filtro)
}): Promise<PresupuestoPedidoEspecial[]> {
  const email = String(opts.email || "").trim().toLowerCase();
  const filtro = String(opts.sucursalFiltro || "").trim();
  const intentar = async (): Promise<PresupuestoPedidoEspecial[]> => {
    const puedeVerTodo = opts.puedeVerTodo;
    const where = !puedeVerTodo
      ? { vendedorEmail: email } // vendedor: solo lo propio
      : filtro
        ? { sucursal: filtro } // encargado/admin con filtro de sucursal
        : {}; // encargado/admin: TODAS las sucursales
    const filas = await db.pedidoEspecialPresupuesto.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: HISTORIAL_LIMITE,
    });
    return filas.map(aFila);
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return [];
    if (!(await ensureTablaPedidoEspecialPresupuestos())) return [];
  }
  try {
    return await intentar();
  } catch {
    return [];
  }
}

// ─── Datos de entrada para CREAR un presupuesto (lo manda la pantalla) ───
export interface DatosPresupuestoEntrada {
  proveedor: string;
  // GRUPO de la BASE (columna CATEGORIA): selector principal desde la v8.
  grupo: string;
  // TIPO de producto: OPCIONAL (el dueño pidió GRUPO como principal).
  tipoProducto: string;
  // Resumen "2× desc + 1× desc" (columna descripcion del historial).
  descripcion: string;
  items: ItemPedidoEspecial[];
  // SUCURSAL DESTINO obligatoria: a qué sucursal va el producto (puede
  // ser distinta a la del vendedor). Se guarda en la columna sucursal.
  sucursalDestino: string;
  // DATOS DEL CLIENTE (obligatorio el nombre, como en el cotizador).
  clienteNombre: string;
  clienteTelefono: string;
  clienteDocumento: string;
  clienteObservaciones: string;
  modoCosto: "usd" | "gs";
  costo: number;
  plan: PlanPedidoEspecial;
  cuotas: number;
  entrega: number; // CUOTAS CON ENTREGA: entrega inicial opcional (Gs)
  fechaInicioPago: string;
  safraEntrada: number;
  safraMeses: number;
  safraFechas: string[];
  chequesCantidad: number;
  chequesFechas: string[];
  fechaEmision: string; // "hoy" del dispositivo del vendedor (ISO)
}

// Valida el payload de POST con el motivo exacto para mostrarle al
// vendedor (antes todo caía en un error genérico y parecía que guardar
// "siempre fallaba" sin saber qué corregir).
export function validarDatosPresupuestoConError(body: any): {
  datos: DatosPresupuestoEntrada | null;
  error: string | null;
} {
  const proveedor = String(body?.proveedor ?? "").trim().slice(0, 80);
  const grupo = String(body?.grupo ?? "").trim().slice(0, 120);
  const tipoProducto = String(body?.tipoProducto ?? "").trim().slice(0, 80);
  const descripcion = String(body?.descripcion ?? "").trim().slice(0, 500);
  const sucursalDestino = String(body?.sucursalDestino ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  const SUCURSALES_DESTINO = [
    "KATUETE",
    "LA PALOMA",
    "NUEVA ESPERANZA",
    "SALTOS DEL GUAIRA",
  ];
  if (!SUCURSALES_DESTINO.includes(sucursalDestino))
    return {
      datos: null,
      error: "Elegí la SUCURSAL DESTINO del pedido (es obligatoria).",
    };
  const clienteNombre = String(body?.clienteNombre ?? "").trim().slice(0, 120);
  const clienteTelefono = String(body?.clienteTelefono ?? "").trim().slice(0, 60);
  const clienteDocumento = String(body?.clienteDocumento ?? "").trim().slice(0, 60);
  const clienteObservaciones = String(body?.clienteObservaciones ?? "")
    .trim()
    .slice(0, 500);
  // GRUPO es el selector principal y el TIPO quedó OPCIONAL: se exige al
  // menos uno de los dos (más proveedor, descripción y nombre del cliente).
  if (!proveedor) return { datos: null, error: "Elegí el proveedor del pedido." };
  if (!grupo && !tipoProducto)
    return { datos: null, error: "Elegí el GRUPO o el tipo de producto." };
  if (!clienteNombre)
    return { datos: null, error: "Escribí el nombre del cliente." };

  const modoCosto = body?.modoCosto === "usd" ? "usd" : "gs";

  // ÍTEMS del pedido (varios, mismo proveedor). Si el payload viejo no
  // trae items, se arma el ítem único de siempre con descripcion+costo.
  // El costo del plan se RECALCULA acá como suma cantidad × costo: no
  // se confía en el total que manda la pantalla.
  let items: ItemPedidoEspecial[];
  if (Array.isArray(body?.items)) {
    if (body.items.length === 0 || body.items.length > MAX_ITEMS_PEDIDO_ESPECIAL)
      return {
        datos: null,
        error: `Cargá entre 1 y ${MAX_ITEMS_PEDIDO_ESPECIAL} ítems en el pedido.`,
      };
    items = [];
    for (let i = 0; i < body.items.length; i++) {
      const raw = body.items[i] || {};
      const descItem = String(raw?.descripcion ?? "")
        .trim()
        .slice(0, DESCRIPCION_MAX);
      const cantidad = Math.floor(Number(raw?.cantidad) || 0);
      const costoItem = Number(raw?.costo);
      if (!descItem)
        return {
          datos: null,
          error: `Escribí la descripción del ítem ${i + 1}.`,
        };
      if (!Number.isFinite(cantidad) || cantidad < 1 || cantidad > 999)
        return {
          datos: null,
          error: `La cantidad del ítem ${i + 1} debe ser entre 1 y 999.`,
        };
      if (!Number.isFinite(costoItem) || costoItem <= 0)
        return {
          datos: null,
          error: `Cargá un costo mayor a cero en el ítem ${i + 1}.`,
        };
      items.push({ descripcion: descItem, cantidad, costo: costoItem });
    }
  } else {
    const costoUnico = Number(body?.costo);
    if (!descripcion)
      return { datos: null, error: "Escribí la descripción del producto." };
    if (!Number.isFinite(costoUnico) || costoUnico <= 0)
      return { datos: null, error: "Cargá un costo mayor a cero." };
    items = [{ descripcion, cantidad: 1, costo: costoUnico }];
  }
  const costo = items.reduce((acc, it) => acc + it.cantidad * it.costo, 0);
  // Resumen para la columna descripcion (historial/PDF viejos): con un
  // solo ítem queda la descripción tal cual, como siempre.
  const descripcionResumen =
    items.length === 1 && items[0].cantidad === 1
      ? items[0].descripcion
      : items
          .map((it) => `${it.cantidad}× ${it.descripcion}`)
          .join(" + ")
          .slice(0, 500);

  const plan = String(body?.plan ?? "") as PlanPedidoEspecial;
  if (!PLANES_VALIDOS.has(plan))
    return { datos: null, error: "Elegí un tipo de plan válido." };

  const cuotas = Math.max(1, Math.min(30, Math.floor(Number(body?.cuotas) || 1)));
  // Entrega inicial OPCIONAL del plan CUOTAS CON ENTREGA (Gs). 0/vacío =
  // comportamiento de siempre (la 1ª cuota hace de entrega).
  const entrega = Math.max(0, Math.round(Number(body?.entrega) || 0));
  const fechaInicioPago = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.fechaInicioPago || ""))
    ? String(body.fechaInicioPago)
    : "";
  const safraEntrada = Math.max(0, Number(body?.safraEntrada) || 0);
  const safraMeses = Math.max(1, Math.min(18, Math.floor(Number(body?.safraMeses) || 1)));
  // FECHAS de los refuerzos del SAFRA (formato del plan SAFRA del panel):
  // ISO YYYY-MM-DD, máximo 18. Si el plan es SAFRA, se exige al menos una.
  const safraFechas = Array.isArray(body?.safraFechas)
    ? (body.safraFechas as unknown[])
        .map((f) => String(f || "").slice(0, 10))
        .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))
        .slice(0, 18)
    : [];
  if (plan === "safra" && safraFechas.length === 0)
    return {
      datos: null,
      error: "Agregá al menos un refuerzo SAFRA con su fecha de pago.",
    };
  const chequesCantidad = Math.max(1, Math.min(20, Math.floor(Number(body?.chequesCantidad) || 1)));
  const chequesFechas = Array.isArray(body?.chequesFechas)
    ? (body.chequesFechas as unknown[])
        .map((f) => String(f || "").slice(0, 10))
        .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))
        .slice(0, 20)
    : [];
  const fechaEmision = fechaISOValida(String(body?.fechaEmision || ""))
    ? String(body.fechaEmision)
    : "";

  if (plan === "cuotas_sin_entrega" && !fechaISOValida(fechaInicioPago)) {
    return {
      datos: null,
      error: "Elegí la fecha de inicio de pago de CUOTAS SIN ENTREGA.",
    };
  }
  if (plan === "safra" && safraFechas.some((f) => !fechaISOValida(f))) {
    return { datos: null, error: "Revisá las fechas de los refuerzos SAFRA." };
  }
  if (plan === "cheque") {
    if (chequesFechas.length !== chequesCantidad) {
      return {
        datos: null,
        error: `Generá las fechas de los ${chequesCantidad} cheques antes de guardar.`,
      };
    }
    if (chequesFechas.some((f) => !fechaISOValida(f))) {
      return { datos: null, error: "Revisá las fechas de los cheques." };
    }
  }

  return {
    error: null,
    datos: {
    proveedor,
    grupo,
    tipoProducto,
    descripcion: descripcionResumen,
    items,
    sucursalDestino,
    clienteNombre,
    clienteTelefono,
    clienteDocumento,
    clienteObservaciones,
    modoCosto,
    costo,
    plan,
    cuotas,
    entrega,
    fechaInicioPago,
    safraEntrada,
    safraMeses,
    safraFechas,
      chequesCantidad,
      chequesFechas,
      fechaEmision,
    },
  };
}

export function validarDatosPresupuesto(
  body: any
): DatosPresupuestoEntrada | null {
  return validarDatosPresupuestoConError(body).datos;
}

// Resultado de CREAR: ok + fila, o error con mensaje para el vendedor.
export type ResultadoCreacion =
  | { ok: true; presupuesto: PresupuestoPedidoEspecial }
  | { ok: false; error: string; status: number };

// ─── CREAR un presupuesto del historial (POST) ───
// 1. Toma los % de la BASE para ese proveedor + tipo (Task 113 v4, pedido
//    del dueño: "vas a usar TODAS las lógicas de la BASE, lo único que
//    cambia es que el costo lo ponemos manualmente") — promedio real de
//    los productos del par, con el respaldo del panel del admin. Ya NO
//    exige una combinación cargada: los % de la BASE salen solos.
// 2. Toma la tasa US$→Gs ACTIVA de la Base (no confía en la del cliente).
// 3. RECALCULA en el servidor con la MISMA función de la pantalla, así
//    lo guardado es exactamente lo que el vendedor vio.
// 4. Saca el número ESPECIAL-XX de QuoteSequence y guarda la SUCURSAL
//    DESTINO elegida por el vendedor (columna sucursal).
export async function crearPresupuesto(
  datos: DatosPresupuestoEntrada,
  usuario: { id: string; email: string; nombre: string }
): Promise<ResultadoCreacion> {
  try {
    // 1) % de la BASE + respaldo del panel + tasa, en
    // paralelo para que guardar sea fluido. Antes el servidor NO pasaba
    // el respaldo de la config: si un % no salía de la BASE, la pantalla
    // calculaba con el respaldo y el servidor recalculaba distinto
    // (o directamente rechazaba el guardado).
    const normalizar = (v: string) =>
      String(v || "").trim().replace(/\s+/g, " ").toUpperCase();
    const [combinaciones, tasas] = await Promise.all([
      listarCombinaciones().catch(() => []),
      getTasasCambio(),
    ]);
    const combRespaldo =
      combinaciones.find(
        (c) =>
          normalizar(c.proveedor) === normalizar(datos.proveedor) &&
          normalizar(c.tipoProducto) === normalizar(datos.tipoProducto)
      ) ||
      combinaciones.find(
        (c) => normalizar(c.proveedor) === normalizar(datos.proveedor)
      );
    const respaldo = combRespaldo
      ? {
          pctContado: combRespaldo.pctContado,
          pct1A6: combRespaldo.pct1A6,
          pct7A13: combRespaldo.pct7A13,
          pct14A30: combRespaldo.pct14A30,
          pctTecnico: combRespaldo.pctTecnico,
          pctSafra: combRespaldo.pctSafra,
        }
      : undefined;
    const porc = await porcentajesDeLaBase(
      datos.proveedor,
      datos.grupo ?? "",
      datos.tipoProducto,
      respaldo
    );
    const cambioUS = Number(tasas?.cambioUS) > 0 ? Number(tasas.cambioUS) : 6000;
    // La columna sucursal guarda el DESTINO elegido, no la sucursal
    // del vendedor: el historial/filtro trabaja por destino.
    const sucursal = datos.sucursalDestino;

    // 3) Recálculo del servidor con la MISMA fórmula de la pantalla.
    //    "Hoy" = la fecha de emisión del dispositivo del vendedor (así
    //    los días de SIN ENTREGA y los cheques cuadran con lo que vio).
    const [ay, am, ad] = (datos.fechaEmision || "").split("-").map(Number);
    const hoyRef =
      ay && am && ad ? new Date(ay, am - 1, ad) : new Date();
    const diasSinEntrega =
      datos.plan === "cuotas_sin_entrega"
        ? diasHastaFecha(datos.fechaInicioPago, hoyRef)
        : null;
    const resultado = calcularPedidoEspecial({
      costo: datos.costo,
      modoCosto: datos.modoCosto,
      cambioUS,
      pctContado: porc.pctContado,
      pct1A6: porc.pct1A6,
      pct7A13: porc.pct7A13,
      pct14A30: porc.pct14A30,
      pctTecnico: porc.pctTecnico,
      pctSafra: porc.pctSafra,
      plan: datos.plan,
      cuotas: datos.cuotas,
      entrega: datos.plan === "cuotas_con_entrega" ? datos.entrega : 0,
      diasSinEntrega,
      safraEntrada: datos.safraEntrada,
      safraMeses: datos.safraMeses,
      safraFechas: datos.safraFechas,
      chequesCantidad: datos.chequesCantidad,
      chequesFechas: datos.chequesFechas,
      esMoto: esMotoCheque(datos.proveedor, datos.descripcion),
      esAire: esProductoAire({
        categoria: datos.grupo,
        tipo: datos.tipoProducto,
        name: datos.descripcion,
      }),
      fechaEmision: datos.fechaEmision || hoyRef.toISOString().slice(0, 10),
    });
    if (!resultado) {
      const emisionRef = fechaISOValida(datos.fechaEmision)
        ? datos.fechaEmision
        : hoyRef.toISOString().slice(0, 10);
      let error = "Los datos del plan no cierran. Revisá costo y parámetros.";
      if (datos.plan === "cuotas_sin_entrega") {
        error =
          diasSinEntrega === null || diasSinEntrega < 0
            ? "La fecha de inicio de pago no puede ser pasada."
            : "CUOTAS SIN ENTREGA permite iniciar hasta 60 días desde hoy.";
      } else if (datos.plan === "cuotas_con_entrega" && datos.entrega > 0) {
        error =
          datos.cuotas <= 1
            ? "Para cargar una entrega personalizada elegí más de 1 cuota."
            : "La entrega inicial es demasiado alta para este plan. Bajala un poco.";
      } else if (datos.plan === "safra") {
        error = datos.safraFechas.some((f) =>
          refuerzoFueraDePlazo(emisionRef, f)
        )
          ? `Las fechas SAFRA deben estar dentro de los ${MAX_MESES_SAFRA} meses desde hoy.`
          : "La ENTRADA SAFRA debe ser menor al valor al contado del plan.";
      } else if (datos.plan === "cheque") {
        error =
          "Las fechas de los cheques deben estar entre hoy y los próximos 180 días.";
      }
      return { ok: false, error, status: 400 };
    }

    const detalle: DetallePresupuesto = {
      items: datos.items,
      modoCosto: datos.modoCosto,
      costoOriginal: datos.costo,
      costoProd: resultado.costoProd,
      margenAplicado: resultado.margenAplicado,
      entrega:
        datos.plan === "cuotas_con_entrega" && resultado.entrega > 0
          ? resultado.entrega
          : 0,
      recargoSinEntregaPct: resultado.recargoSinEntregaPct,
      fechaInicioPago: datos.plan === "cuotas_sin_entrega" ? datos.fechaInicioPago : "",
      safraEntrada: datos.plan === "safra" ? datos.safraEntrada : 0,
      safraMeses: datos.plan === "safra" ? datos.safraMeses : 0,
      safraFechas: datos.plan === "safra" ? datos.safraFechas : [],
      esMoto: esMotoCheque(datos.proveedor, datos.descripcion),
      tasaChequePct: resultado.tasaChequePct,
      plazoPromedioMeses: resultado.plazoPromedioMeses,
      cronograma: resultado.cronograma,
      cheques: resultado.cheques,
    };

    const crear = async (
      numero: string
    ): Promise<PresupuestoPedidoEspecial> => {
      const f = await db.pedidoEspecialPresupuesto.create({
        data: {
          numero,
          vendedorEmail: usuario.email.trim().toLowerCase(),
          vendedorNombre: String(usuario.nombre || "").slice(0, 120),
          sucursal,
          proveedor: datos.proveedor,
          grupo: datos.grupo,
          tipoProducto: datos.tipoProducto,
          descripcion: datos.descripcion,
          clienteNombre: datos.clienteNombre,
          clienteTelefono: datos.clienteTelefono,
          clienteDocumento: datos.clienteDocumento,
          clienteObservaciones: datos.clienteObservaciones,
          modoCosto: datos.modoCosto,
          costoOriginal: datos.costo,
          costoGs: resultado.costoGs,
          cambioUS,
          plan: datos.plan,
          cuotas: resultado.cuotas,
          pctContado: porc.pctContado,
          pct1A6: porc.pct1A6,
          pct7A13: porc.pct7A13,
          pct14A30: porc.pct14A30,
          pctTecnico: porc.pctTecnico,
          pctSafra: porc.pctSafra,
          valorContado: resultado.valorContado,
          cuotaValor: resultado.cuotaValor,
          valorTecnico: resultado.valorTecnico,
          total: resultado.total,
          totalIntereses: resultado.totalIntereses,
          detalle: JSON.stringify(detalle),
          estado: "GENERADO",
        },
      });
      return aFila(f);
    };

    // CAUSA RAÍZ de muchos errores al guardar: el número ESPECIAL-XX se
    // generaba POR USUARIO (cada vendedor arrancaba en ESPECIAL-01),
    // pero la columna `numero` es ÚNICA global. El segundo vendedor que
    // guardaba chocaba con P2002 y no podía guardar nunca. Ahora la
    // secuencia ESPECIAL es GLOBAL y, si quedan números viejos por
    // usuario, se avanza hasta encontrar uno libre.
    let tablaReparada = false;
    for (let intento = 0; intento < 200; intento++) {
      const numero = await nextSequentialQuoteNumber(
        "ESPECIAL",
        "GLOBAL-ESPECIAL"
      );
      try {
        return { ok: true, presupuesto: await crear(numero) };
      } catch (error) {
        if (esErrorDuplicado(error)) continue;
        if (esErrorTablaFaltante(error) && !tablaReparada) {
          tablaReparada = true;
          if (!(await ensureTablaPedidoEspecialPresupuestos(true))) {
            return {
              ok: false,
              error:
                "No se pudo preparar el historial en la base. Probá de nuevo en unos segundos.",
              status: 503,
            };
          }
          try {
            return { ok: true, presupuesto: await crear(numero) };
          } catch (errorReintento) {
            if (esErrorDuplicado(errorReintento)) continue;
            throw errorReintento;
          }
        }
        throw error;
      }
    }
    return {
      ok: false,
      error: "No se pudo asignar un número al presupuesto. Probá de nuevo.",
      status: 503,
    };
  } catch (error) {
    console.error("crearPresupuesto:", error);
    return { ok: false, error: "No se pudo guardar el presupuesto.", status: 500 };
  }
}

// ─── MARCAR COMO APROBADO (PUT) ───
// Pueden: el PROPIETARIO del presupuesto (el vendedor que lo generó) o
// admin/supremo_admin. El encargado de sucursal NO aprueba los ajenos
// (el dueño: él los VE aprobados, solo lectura). Unidireccional:
// GENERADO → APROBADO (no se vuelve atrás, así el encargado puede
// confiar en lo que ve).
// Task 113 v5 (pedido del dueño): el ID CTR es OBLIGATORIO para aprobar:
// "para marcar como aprobado quiero que agregue un campo obligatorio
// escrito ID CTR para poner el número de crédito que después el
// encargado va verificar". Sin ID CTR la API rechaza la aprobación.
export type ResultadoAprobado =
  | { ok: true; presupuesto: PresupuestoPedidoEspecial }
  | { ok: false; error: string; status: number };

// Largo máximo del ID CTR (n° de crédito).
export const ID_CTR_MAX = 33; // "ID:" + hasta 30 dígitos

export async function aprobarPresupuesto(
  id: string,
  usuario: { email: string; esAdmin: boolean },
  idCtr: string
): Promise<ResultadoAprobado> {
  const idLimpio = String(id || "").trim();
  if (!idLimpio) return { ok: false, error: "Falta el presupuesto.", status: 400 };
  // ID CTR OBLIGATORIO (Task 113 v5): sin número de crédito no se aprueba.
  const numeroIdCtr = String(idCtr || "").replace(/\D/g, "").slice(0, 30);
  const idCtrLimpio = numeroIdCtr ? `ID:${numeroIdCtr}` : "";
  if (!idCtrLimpio) {
    return {
      ok: false,
      error: "El ID CTR es obligatorio: escribí solo el número, sin puntos ni símbolos.",
      status: 400,
    };
  }
  const email = String(usuario.email || "").trim().toLowerCase();

  const intentar = async (): Promise<ResultadoAprobado> => {
    const fila = await db.pedidoEspecialPresupuesto.findUnique({ where: { id: idLimpio } });
    if (!fila) return { ok: false, error: "Presupuesto no encontrado.", status: 404 };
    const esDueno = fila.vendedorEmail === email;
    if (!esDueno && !usuario.esAdmin) {
      return {
        ok: false,
        error: "Solo el vendedor que lo generó (o un admin) puede marcarlo aprobado.",
        status: 403,
      };
    }
    if (fila.estado === "APROBADO") {
      return { ok: true, presupuesto: aFila(fila) }; // ya está: idempotente
    }
    const f = await db.pedidoEspecialPresupuesto.update({
      where: { id: idLimpio },
      data: { estado: "APROBADO", fechaAprobado: new Date(), idCtr: idCtrLimpio },
    });
    return { ok: true, presupuesto: aFila(f) };
  };

  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) {
      console.error("aprobarPresupuesto:", error);
      return { ok: false, error: "No se pudo actualizar el presupuesto.", status: 500 };
    }
    if (!(await ensureTablaPedidoEspecialPresupuestos())) {
      return { ok: false, error: "Presupuesto no encontrado.", status: 404 };
    }
  }
  try {
    return await intentar();
  } catch (error) {
    console.error("aprobarPresupuesto (reintento):", error);
    return { ok: false, error: "No se pudo actualizar el presupuesto.", status: 500 };
  }
}

// ─── MARCAR VERIFICADO (encargado de sucursal) — Task 113 v6 ───
// El dueño: "después que el encargado vea APROBADO en el presupuesto
// quiero que tenga la opción de generar ORDEN DE COMPRA de este
// presupuesto en específico… primer el marca VERIFICADO OK y después
// que el tenga la opción de generar orden de compra".
// O sea: APROBADO → VERIFICADO lo marca el ENCARGADO DE LA SUCURSAL del
// presupuesto (o admin/supremo, la excepción de siempre). El ID CTR ya
// quedó anotado por el vendedor al aprobar — el encargado lo tiene a la
// vista en el historial al momento de verificar.
// Unidireccional como los demás estados: no se vuelve atrás.
export type ResultadoVerificado =
  | { ok: true; presupuesto: PresupuestoPedidoEspecial }
  | { ok: false; error: string; status: number };

export async function verificarPresupuesto(
  id: string,
  usuario: { email: string; nombre: string; puedeGestionar: boolean }
): Promise<ResultadoVerificado> {
  const idLimpio = String(id || "").trim();
  if (!idLimpio) return { ok: false, error: "Falta el presupuesto.", status: 400 };
  const email = String(usuario.email || "").trim().toLowerCase();

  const intentar = async (): Promise<ResultadoVerificado> => {
    const fila = await db.pedidoEspecialPresupuesto.findUnique({ where: { id: idLimpio } });
    if (!fila) return { ok: false, error: "Presupuesto no encontrado.", status: 404 };
    // Permiso: solo ESPECIAL, ADMIN/SUPREMO o VIP.
    if (!usuario.puedeGestionar) {
      return {
        ok: false,
        error: "Solo un usuario ESPECIAL, ADMIN o VIP puede marcarlo VERIFICADO.",
        status: 403,
      };
    }
    if (fila.estado === "VERIFICADO") {
      return { ok: true, presupuesto: aFila(fila) }; // ya está: idempotente
    }
    if (fila.estado !== "APROBADO") {
      return {
        ok: false,
        error: "Solo se verifica un presupuesto APROBADO (el vendedor primero lo marca aprobado con el ID CTR).",
        status: 409,
      };
    }
    const f = await db.pedidoEspecialPresupuesto.update({
      where: { id: idLimpio },
      data: {
        estado: "VERIFICADO",
        fechaVerificado: new Date(),
        verificadoPorEmail: email,
        verificadoPorNombre: String(usuario.nombre || "").slice(0, 120),
      },
    });
    return { ok: true, presupuesto: aFila(f) };
  };

  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) {
      console.error("verificarPresupuesto:", error);
      return { ok: false, error: "No se pudo actualizar el presupuesto.", status: 500 };
    }
    if (!(await ensureTablaPedidoEspecialPresupuestos())) {
      return { ok: false, error: "Presupuesto no encontrado.", status: 404 };
    }
  }
  try {
    return await intentar();
  } catch (error) {
    console.error("verificarPresupuesto (reintento):", error);
    return { ok: false, error: "No se pudo actualizar el presupuesto.", status: 500 };
  }
}

// ─── GENERAR ORDEN DE COMPRA (encargado de sucursal) — Task 113 v6 ───
// "después que el tenga la opción de generar orden de compra": sobre el
// presupuesto VERIFICADO, el encargado de la sucursal (o admin/supremo)
// genera LA ORDEN DE COMPRA de ese presupuesto en específico. La orden
// queda numerada OC-01, OC-02… (QuoteSequence plan "OC", cuenta por
// usuario) y el número + la fecha quedan en la fila: si la vuelve a
// pedir, sale SIEMPRE la misma orden (idempotente).
// Devuelve la fila actualizada (con el número de orden) o error; el PDF
// lo arma la ruta /api/pedido-especial/presupuestos/orden con la lib
// src/lib/pdf/orden-compra-pdf.ts.
export type ResultadoOrden =
  | { ok: true; presupuesto: PresupuestoPedidoEspecial }
  | { ok: false; error: string; status: number };

export async function generarOrdenPresupuesto(
  id: string,
  usuario: {
    id: string;
    email: string;
    puedeGestionar: boolean;
    observacion?: string;
  }
): Promise<ResultadoOrden> {
  const idLimpio = String(id || "").trim();
  if (!idLimpio) return { ok: false, error: "Falta el presupuesto.", status: 400 };
  const email = String(usuario.email || "").trim().toLowerCase();

  const intentar = async (): Promise<ResultadoOrden> => {
    const fila = await db.pedidoEspecialPresupuesto.findUnique({ where: { id: idLimpio } });
    if (!fila) return { ok: false, error: "Presupuesto no encontrado.", status: 404 };
    // Permiso: solo ESPECIAL, ADMIN/SUPREMO o VIP.
    if (!usuario.puedeGestionar) {
      return {
        ok: false,
        error: "Solo un usuario ESPECIAL, ADMIN o VIP puede generar la orden de compra.",
        status: 403,
      };
    }
    const observacion = String(usuario.observacion ?? "")
      .trim()
      .slice(0, 500);
    // Ya tiene orden: misma orden/mismo número; la observación se
    // actualiza si quien la genera la carga o la corrige.
    if (fila.ordenGenerada && fila.ordenNumero) {
      if (observacion !== String(fila.ordenObservacion || "")) {
        const f = await db.pedidoEspecialPresupuesto.update({
          where: { id: idLimpio },
          data: { ordenObservacion: observacion },
        });
        return { ok: true, presupuesto: aFila(f) };
      }
      return { ok: true, presupuesto: aFila(fila) };
    }
    if (fila.estado !== "VERIFICADO") {
      return {
        ok: false,
        error: "Primero hay que marcarlo VERIFICADO: la orden de compra sale del presupuesto verificado.",
        status: 409,
      };
    }
    // Número de orden OC-XX (cuenta propia por usuario, como ESPECIAL-XX).
    const ordenNumero = await nextSequentialQuoteNumber("OC", usuario.id || null);
    const ahora = new Date();
    const f = await db.pedidoEspecialPresupuesto.update({
      where: { id: idLimpio },
      data: {
        ordenGenerada: true,
        ordenNumero,
        ordenFecha: ahora,
        ordenObservacion: observacion,
      },
    });
    return { ok: true, presupuesto: aFila(f) };
  };

  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) {
      console.error("generarOrdenPresupuesto:", error);
      return { ok: false, error: "No se pudo generar la orden de compra.", status: 500 };
    }
    if (!(await ensureTablaPedidoEspecialPresupuestos())) {
      return { ok: false, error: "Presupuesto no encontrado.", status: 404 };
    }
  }
  try {
    return await intentar();
  } catch (error) {
    console.error("generarOrdenPresupuesto (reintento):", error);
    return { ok: false, error: "No se pudo generar la orden de compra.", status: 500 };
  }
}

// ─── CRM: TODOS los pedidos especiales (Task 113 v8) ───
// El dueño pidió: "en el CRM tiene que salir también los PEDIDOS ESPECIALES
// que se emitirán… de todos". Devuelve TODOS (o los de una sucursal, para
// el encargado), con su situación. NUNCA lanza: si la tabla no existe
// devuelve lista vacía.
export async function listarPresupuestosCrm(opts: {
  sucursal?: string | null;
}): Promise<PresupuestoPedidoEspecial[]> {
  const filtro = String(opts.sucursal || "").trim();
  const intentar = async (): Promise<PresupuestoPedidoEspecial[]> => {
    const filas = await db.pedidoEspecialPresupuesto.findMany({
      where: filtro ? { sucursal: filtro } : {},
      orderBy: { createdAt: "desc" },
      take: HISTORIAL_LIMITE,
    });
    return filas.map(aFila);
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) return [];
    if (!(await ensureTablaPedidoEspecialPresupuestos())) return [];
  }
  try {
    return await intentar();
  } catch {
    return [];
  }
}

// ─── BORRAR TODO EL HISTORIAL (Task 113 v8, pedido del dueño) ───
// "borra todo el historial de PEDIDO ESPECIAL": elimina TODOS los
// presupuestos/órdenes guardados. La ruta que la llama exige admin o
// supremo_admin (el permiso se valida ANTES, acá no se confía en el cliente).
// NUNCA lanza: devuelve cuántos borró (0 si no se pudo).
export async function borrarTodosPresupuestos(): Promise<number> {
  const intentar = async (): Promise<number> => {
    const r = await db.pedidoEspecialPresupuesto.deleteMany({});
    return r.count;
  };
  try {
    return await intentar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) {
      console.error("borrarTodosPresupuestos:", error);
      return 0;
    }
    if (!(await ensureTablaPedidoEspecialPresupuestos())) return 0;
  }
  try {
    return await intentar();
  } catch (error) {
    console.error("borrarTodosPresupuestos (reintento):", error);
    return 0;
  }
}
