"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calculator,
  Coins,
  DollarSign,
  Tag,
  Trash2,
  RefreshCw,
  Calendar,
  Landmark,
  History,
  CheckCircle2,
  Printer,
  ShieldCheck,
  ShoppingCart,
  Plus,
  Filter,
  Maximize2,
  Building2,
  ArrowLeft,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { usePedidoEspecialStore } from "@/store/pedido-especial";
import {
  calcularPedidoEspecial,
  esMotoCheque,
  generarFechasCheques,
  generarFechasRefuerzos,
  diasDesdeEmision,
  diasHastaFecha,
  formatearMontoInput,
  MAX_MESES_SAFRA,
  refuerzoFueraDePlazo,
  sumarMesesISO,
  NOMBRE_PLAN,
  type PlanPedidoEspecial,
} from "@/lib/pedido-especial-calc";
import type { CombinacionPedidoEspecial } from "@/lib/pedido-especial";
import type { PresupuestoPedidoEspecial } from "@/lib/pedido-especial-presupuestos";
import { formatPYG } from "@/lib/format";
import { esProductoAire } from "@/lib/margen-mayorista";
import { valorBasePlanEstandar } from "@/lib/entrega-inicial";
import { ClientePicker } from "./cliente-picker";
import { BaseProveedoresPantallaCompleta } from "./base-proveedores";

// === PEDIDO ESPECIAL (Task 113, pedido del dueño) ===
// Pantalla del VENDEDOR dentro del panel del cotizador:
//   1. Pone el COSTO (en US$ o en Gs — el US$ se convierte con la tasa
//      activa de la Base).
//   2. Selecciona el PROVEEDOR — lista ESTIRADA de la BASE (columna
//      FABRICANTE = "PROVEEDORES").
//   3. Selecciona el GRUPO — lista ESTIRADA de la BASE (columna CATEGORIA).
//   3b. Selecciona el TIPO DE PRODUCTO (opcional) — lista ESTIRADA de la
//      BASE (columna TIPO), filtrada por el proveedor.
//   4. Escribe la DESCRIPCIÓN del producto.
//   5. Elige el TIPO DE PLAN: TODOS los planes de VIZA (Task 113 v2,
//      pedido del dueño: "hay que agregar todos los planes que tenemos
//      incluso si es con entrega o sin entrega… los cálculos siguen la
//      lógica de cada tipo de plan"):
//        CONTADO · CUOTAS CON ENTREGA · CUOTAS SIN ENTREGA ·
//        MAYORISTA · SAFRA · CHEQUE.
//      Cada uno calcula con LA MISMA lógica que ya usa el sistema
//      (márgenes por tramos de la BASE, recargo 3% sin entrega 31-60
//      días, valor técnico del MAYORISTA, interés mensual sobre saldo
//      del SAFRA, tasa 1.5%/3% mensual del CHEQUE).
// Task 113 v3 (pedido del dueño): además de calcular en pantalla, el
// vendedor puede GUARDAR el presupuesto → queda en el HISTORIAL con
// situación GENERADO, puede MARCARLO APROBADO y puede IMPRIMIRLO (PDF
// con el mismo diseño VIZA del resto de los presupuestos). El encargado
// de sucursal ve el historial de SU sucursal con la situación de cada
// uno (el número ESPECIAL-01, 02… sale del servidor junto con el
// recálculo: lo guardado siempre es lo visto).
// Task 113 v4 (pedido del dueño): los % NO se cargan a mano — salen
// SOLOS de la BASE (promedio real de los productos del proveedor + tipo
// elegidos, calculado en el servidor; la MISMA regla de márgenes
// automáticas de la casa). El dueño: "vas a usar TODAS las lógicas de
// la BASE, lo único que cambia es que el costo lo ponemos manualmente".
// También v4: fuera los textos técnicos de la pantalla (fórmulas, %,
// tasas, plazos): el vendedor solo ve costo, datos y resultado.
// Task 113 v5 (pedido del dueño): 1) para MARCAR APROBADO el campo
// "ID CTR" es OBLIGATORIO (el n° de crédito que después el encargado
// de sucursal verifica — columna propia en el historial); 2) el PDF
// del presupuesto guardado sale con el MISMO formato del PRESUPUESTO
// DE VENTA (tabla de productos + TOTAL CONTADO + OPCIONES DE
// FINANCIACIÓN, ver src/lib/pdf/pedido-especial-pdf.ts).
// Task 113 v6 (pedido del dueño):
//   1. El ENCARGADO ve el historial de TODAS las sucursales con un
//      FILTRO por sucursal ("hay que crear un filtro nel historial para
//      que el pueda ver apenas en su sucursal también para facilitar");
//      arranca filtrado en la SUYA.
//   2. TIPO DE PRODUCTO: opción de CREAR el tipo si no está catalogado
//      ("quiero que tenga opción de crear tanbien") — queda para todos.
//   3. MARGEN conforme al PROVEEDOR (se aplica en la API de porcentajes).
//   4. FLUJO: vendedor APRUEBA (con ID CTR) → encargado marca
//      VERIFICADO → encargado GENERA LA ORDEN DE COMPRA (PDF nueva,
//      numerada OC-01, OC-02…) de ese presupuesto en específico.
//   5. El PDF del presupuesto muestra los cálculos de abajo (cronograma
//      SAFRA) CONFORME EL PANEL: mismas columnas PAGO/INTERÉS/SALDO y
//      misma fila de total del plan.
// Task 113 v9: el historial tiene su propia área compacta a pantalla
// completa dentro del Plan Pedido Especial (botón ABRIR HISTORIAL), y
// un presupuesto VERIFICADO también cuenta/se marca como APROBADO.
// Task 113 v10: rediseño corporativo de toda la pantalla (encabezado
// VIZA, secciones numeradas, campos consistentes, planes en azul marino
// con detalle dorado y resultado como panel corporativo). Solo visual.
// Task 113 v11: CUOTAS es una sola opción principal y adentro se elige
// CON ENTREGA o SIN ENTREGA; auditoría de los 6 planes contra el
// cotizador/BASE (ver pedido-especial-calc.ts).
// El campo de costo (y la entrada del SAFRA) formatean SOLOS los miles
// con puntito mientras se escribe: "15000000" → "15.000.000".

// ─── INPUT DE MONTO con puntito automático (Task 113 v3) ───
// Formatea MIENTRAS se escribe: separa miles con punto y acepta coma
// decimal (2.500,50). Cuida el cursor (mapearCaret) y el backspace
// sobre un separador (borra el dígito de una, para que no se "atasque").
function mapearCaret(viejo: string, nuevo: string, caret: number): number {
  const esSig = (c: string) => /[\d,]/.test(c);
  let sig = 0;
  for (let i = 0; i < caret && i < viejo.length; i++) {
    if (esSig(viejo[i])) sig++;
  }
  let cont = 0;
  let i = 0;
  while (i < nuevo.length && cont < sig) {
    if (esSig(nuevo[i])) cont++;
    i++;
  }
  return i;
}

function CampoMonto({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const caretRef = useRef<number | null>(null);

  // Tras cada cambio de valor, ubica el cursor donde le corresponde
  // (solo si el último onChange lo pidió: las actualizaciones externas
  // del store no mueven el cursor).
  useEffect(() => {
    if (caretRef.current !== null && ref.current) {
      try {
        ref.current.setSelectionRange(caretRef.current, caretRef.current);
      } catch {
        // inputs sin selección: nada que hacer
      }
      caretRef.current = null;
    }
  }, [value]);

  const formatear = (raw: string, caret: number) => {
    const nuevo = formatearMontoInput(raw);
    caretRef.current = mapearCaret(raw, nuevo, caret);
    onChange(nuevo);
  };

  return (
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      value={value}
      onChange={(e) =>
        formatear(e.target.value, e.target.selectionStart ?? e.target.value.length)
      }
      onKeyDown={(e) => {
        // Backspace sobre un separador ("1.500" borrando el "."):
        // el formateador lo volvería a poner y el input se atasca.
        // Solución: borrar el separador + el dígito anterior de una vez.
        if (e.key !== "Backspace" || !ref.current) return;
        const el = ref.current;
        const pos = el.selectionStart ?? el.value.length;
        const fin = el.selectionEnd ?? pos;
        if (pos === fin && pos > 0) {
          const c = el.value[pos - 1];
          if (c === "." || c === ",") {
            e.preventDefault();
            const raw = el.value.slice(0, pos - 2) + el.value.slice(pos);
            formatear(raw, pos - 2);
          }
        }
      }}
      placeholder={placeholder}
      className={className}
    />
  );
}

// === VIZA home brand palette (la de todos los planes) ===
const AZUL = "#155789";
const AZUL_OSCURO = "#0d3d5e";
const DORADO = "#D9B86B";
const DORADO_CLARO = "#e5cb8a";

// ─── Sistema visual corporativo VIZA (Task 113 v10) ───
// Una sola gramática para toda la pantalla: azul marino + dorado de la
// casa, bordes sobrios, secciones numeradas y campos consistentes. Sin
// degradados decorativos ni tarjetas genéricas: acabado de sistema
// interno corporativo.
const CLASE_SECCION =
  "bg-white rounded-[14px] border border-[#ded9ce] p-5 shadow-[0_1px_2px_rgba(13,61,94,0.05)]";
const CLASE_ETIQUETA =
  "text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] block mb-1.5";
const CLASE_CAMPO =
  "w-full h-11 px-3 rounded-[9px] border border-[#d7d2c7] bg-[#fbfaf7] text-sm font-semibold text-stone-800 shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)] focus:border-[#155789] focus:bg-white focus:ring-2 focus:ring-[#d9b86b]/35 outline-none transition-colors";
const CLASE_SELECT = `${CLASE_CAMPO} disabled:bg-stone-100 disabled:text-stone-400`;
const CLASE_CAMPO_AUTO = CLASE_CAMPO.replace("w-full ", "");
const CLASE_TEXTAREA =
  "w-full px-3 py-2.5 rounded-[9px] border border-[#d7d2c7] bg-[#fbfaf7] text-sm font-semibold text-stone-800 shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)] focus:border-[#155789] focus:bg-white focus:ring-2 focus:ring-[#d9b86b]/35 outline-none transition-colors resize-y";

function EncabezadoSeccion({
  numero,
  titulo,
  detalle,
  accion,
}: {
  numero: string;
  titulo: string;
  detalle?: string;
  accion?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-[#ece7dc] pb-3.5 mb-4">
      <span
        className="h-8 w-8 rounded-[8px] flex items-center justify-center text-[11px] font-extrabold text-white shrink-0"
        style={{ backgroundColor: AZUL }}
      >
        {numero}
      </span>
      <h2
        className="text-xs font-extrabold uppercase tracking-[0.14em]"
        style={{ color: AZUL_OSCURO }}
      >
        {titulo}
      </h2>
      {detalle && (
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8a8172]">
          {detalle}
        </span>
      )}
      {accion && <div className="ml-auto">{accion}</div>}
    </div>
  );
}

// ID CTR estándar: el vendedor escribe SOLO el número, sin puntos ni
// símbolos; el prefijo "ID:" es fijo y aparece siempre igual.
function numeroIdCtr(valor: string): string {
  return String(valor || "").replace(/\D/g, "").slice(0, 30);
}

function formatearIdCtr(valor: string): string {
  const numero = numeroIdCtr(valor);
  return numero ? `ID:${numero}` : "";
}

// Situación como segmento corporativo de flujo:
// GENERADO → APROBADO → VERIFICADO → ORDEN.
function SegmentoSituacion({ p }: { p: PresupuestoPedidoEspecial }) {
  const etapaActual = p.ordenGenerada
    ? 3
    : p.estado === "VERIFICADO"
      ? 2
      : p.estado === "APROBADO"
        ? 1
        : 0;
  const etapas = [
    { etiqueta: "GENERADO", fondo: "#fef3c7", texto: "#92400e" },
    { etiqueta: "APROBADO", fondo: "#dcfce7", texto: "#166534" },
    { etiqueta: "VERIFICADO", fondo: "#e0f2fe", texto: "#0369a1" },
    {
      etiqueta: p.ordenNumero ? `ORDEN ${p.ordenNumero}` : "ORDEN",
      fondo: AZUL_OSCURO,
      texto: "#ffffff",
    },
  ];
  return (
    <div
      className="inline-flex min-w-[330px] overflow-hidden rounded-[9px] border border-[#d7d2c7] bg-[#fbfaf7] shadow-[inset_0_1px_2px_rgba(13,61,94,0.04)]"
      title={`Situación actual: ${etapas[etapaActual].etiqueta}`}
      aria-label={`Situación actual: ${etapas[etapaActual].etiqueta}`}
    >
      {etapas.map((etapa, i) => {
        const completada = i <= etapaActual;
        const actual = i === etapaActual;
        return (
          <span
            key={etapa.etiqueta}
            className={`flex flex-1 items-center justify-center gap-1 px-2 py-1.5 text-[9px] font-extrabold uppercase tracking-[0.04em] whitespace-nowrap ${
              i > 0 ? "border-l border-white/70" : ""
            }`}
            style={
              completada
                ? {
                    backgroundColor: etapa.fondo,
                    color: etapa.texto,
                    boxShadow: actual ? "inset 0 -3px 0 #d9b86b" : undefined,
                  }
                : { backgroundColor: "#f5f1e8", color: "#a8a29e" }
            }
          >
            {completada && <CheckCircle2 className="h-3 w-3 shrink-0" />}
            {etapa.etiqueta}
          </span>
        );
      })}
    </div>
  );
}

interface CombinacionApi {
  id: string;
  proveedor: string;
  tipoProducto: string;
  pctContado: number;
  pct1A6: number;
  pct7A13: number;
  pct14A30: number;
  pctTecnico: number;
  pctSafra: number;
}

interface CatalogoApi {
  proveedores: string[];
  tiposPorProveedor: Record<string, string[]>;
  // v8: GRUPO de la BASE (columna CATEGORIA) — selector principal.
  gruposPorProveedor: Record<string, string[]>;
  grupos: string[];
  tipos: string[];
  // Task 113 v6: tipos de producto CREADOS por los usuarios desde esta
  // pantalla (no están en la BASE todavía; salen marcados con (nuevo)).
  tiposExtra: string[];
  // Task 113 v4: los % de cada par (fabricante, grupo, tipo), resueltos en
  // el servidor desde la BASE (promedio de los productos del par + respaldo
  // del panel del admin). Números LEGIBLES (10 = 10%).
  porcentajes: PorcentajesApi[];
}

interface PorcentajesApi {
  fabricante: string;
  grupo: string;
  tipo: string;
  pctContado: number;
  pct1A6: number;
  pct7A13: number;
  pct14A30: number;
  pctTecnico: number;
  pctSafra: number;
}

const CATALOGO_VACIO: CatalogoApi = {
  proveedores: [],
  tiposPorProveedor: {},
  gruposPorProveedor: {},
  grupos: [],
  tipos: [],
  tiposExtra: [],
  porcentajes: [],
};

// Planes principales que se muestran. CUOTAS agrupa las dos
// modalidades reales (con/sin entrega), que se eligen adentro.
const PLANES_PRINCIPALES = [
  { id: "contado", etiqueta: "CONTADO" },
  { id: "cuotas", etiqueta: "CUOTAS" },
  { id: "mayorista", etiqueta: "MAYORISTA" },
  { id: "safra", etiqueta: "SAFRA" },
  { id: "cheque", etiqueta: "CHEQUE" },
] as const;

// Sucursales oficiales del filtro del historial. Siempre aparecen todas,
// aunque todavía no haya presupuestos guardados de alguna (ej. LA PALOMA).
const SUCURSALES_HISTORIAL = [
  "KATUETE",
  "LA PALOMA",
  "NUEVA ESPERANZA",
  "SALTOS DEL GUAIRA",
] as const;

// Parseo tolerante del costo (mismo espíritu que la TASA DE CAMBIO):
//   "1500000" → 1500000 · "1.500.000" → 1500000 (miles)
//   "2500,5"  → 2500.5  · "1.500,50"  → 1500.5
function parseCosto(s: string): number | null {
  const limpio = String(s || "").trim().replace(/\s/g, "");
  if (!limpio) return null;
  let normalizado = limpio;
  if (limpio.includes(",")) {
    // Con coma decimal: los puntos son miles → fuera puntos, coma → punto.
    normalizado = limpio.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
    // Solo puntos con grupos de 3: miles ("1.500.000").
    normalizado = limpio.replace(/\./g, "");
  }
  const n = Number(normalizado);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Fecha de HOY en ISO local (YYYY-MM-DD), sin UTC — misma mecánica del
// panel de ventas (emisionHoy): el servidor vive en UTC, el vendedor no.
function hoyISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// "2026-05-12" → "12/05/2026" (para mostrar fechas de cheques/cuotas).
function fechaCorta(iso: string): string {
  const [y, m, d] = String(iso || "").split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

// ─── Helpers de presentación del HISTORIAL (Task 113 v3) ───

// "2026-11-02T14:30:00.000Z" → "02/11/2026" (fecha local del dispositivo).
function fmtFechaHora(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// El MONTO PRINCIPAL de cada plan (lo mismo que muestra la pantalla
// grande del resultado: contado → valorContado, cuotas → cuota, etc.).
function montoPrincipal(p: PresupuestoPedidoEspecial): number {
  switch (p.plan) {
    case "contado":
      return p.valorContado;
    case "cuotas_con_entrega":
    case "cuotas_sin_entrega":
      return p.cuotaValor;
    case "mayorista":
      return p.valorTecnico;
    case "cheque":
      return p.detalle?.cheques?.[0]?.valor || 0;
    default:
      return p.total;
  }
}

// Aclaración chica debajo del plan/valor del historial.
function lineaValorPresupuesto(p: PresupuestoPedidoEspecial): string {
  if (p.plan === "cuotas_con_entrega" || p.plan === "cuotas_sin_entrega") {
    return p.cuotas > 0 ? `${p.cuotas} × ${formatPYG(p.cuotaValor)}` : "";
  }
  if (p.plan === "cheque") {
    const n = p.detalle?.cheques?.length || p.cuotas || 0;
    return n ? `${n} cheque${n !== 1 ? "s" : ""}` : "";
  }
  if (p.plan === "safra" && p.totalIntereses > 0) {
    return `incluye ${formatPYG(p.totalIntereses)} de intereses`;
  }
  if (p.plan === "mayorista") return "valor técnico";
  if (p.plan === "contado") return "al contado";
  return "";
}

// Costo original tal cual lo puso el vendedor (para que el encargado vea
// con qué costo se trabajó: "US$ 2.500" o "Gs 15.000.000").
function modoCostoFila(p: PresupuestoPedidoEspecial): string {
  const costo = p.costoOriginal || 0;
  if (!costo) return "";
  return p.modoCosto === "usd"
    ? `costo US$ ${costo.toLocaleString("es-PY")}`
    : `costo ${formatPYG(costo)}`;
}

export function PlanEspecial({
  userEmail = "",
  puedeVerTodo = false,
  puedeAprobarTodo = false,
  puedeVerificarYOrdenar = false,
  sucursalEncargado = null,
}: {
  // Email del usuario logueado (para saber cuáles presupuestos son suyos:
  // el dueño puede marcarlos APROBADO).
  userEmail?: string;
  // true = ESPECIAL/ADMIN/VIP: el historial muestra TODAS las
  // sucursales con FILTRO por sucursal; para el encargado arranca
  // filtrado en la SUYA. El usuario común ve solo los suyos.
  puedeVerTodo?: boolean;
  // true = admin/supremo: puede aprobar cualquier presupuesto.
  puedeAprobarTodo?: boolean;
  // true = ESPECIAL/ADMIN/VIP: puede verificar y generar órdenes de
  // compra de cualquier sucursal. El usuario común no.
  puedeVerificarYOrdenar?: boolean;
  // Sucursal del ENCARGADO logueado (ENCARGADOS_SUCURSAL): filtra su
  // vista por defecto y le da el poder de VERIFICAR / generar la ORDEN
  // DE COMPRA de los presupuestos de su sucursal (Task 113 v6).
  sucursalEncargado?: string | null;
}) {
  const {
    modoCosto,
    items,
    proveedor,
    grupo,
    tipoProducto,
    sucursalDestino,
    clienteNombre,
    clienteTelefono,
    clienteDocumento,
    clienteObservaciones,
    plan,
    cuotas,
    entregaStr,
    fechaInicioPago,
    safraEntradaStr,
    safraFechas,
    safraMeses,
    chequesCantidad,
    chequesFechas,
    setModoCosto,
    setItemDescripcion,
    setItemCantidad,
    setItemCostoStr,
    addItem,
    removeItem,
    setProveedor,
    setGrupo,
    setTipoProducto,
    setSucursalDestino,
    setClienteNombre,
    setClienteTelefono,
    setClienteDocumento,
    setClienteObservaciones,
    setPlan,
    setCuotas,
    setEntregaStr,
    setFechaInicioPago,
    setSafraEntradaStr,
    setSafraFechas,
    setFechaRefuerzo,
    addSafraRefuerzo,
    removeSafraRefuerzo,
    setChequesCantidad,
    setChequesFechas,
    setFechaCheque,
    clear,
  } = usePedidoEspecialStore();

  // === Config de la Base (%) + CATÁLOGO de la Base (proveedores y tipos
  // estirados de las columnas FABRICANTE y TIPO de Product) + tasa ===
  const [combinaciones, setCombinaciones] = useState<CombinacionApi[]>([]);
  const [catalogo, setCatalogo] = useState<CatalogoApi>(CATALOGO_VACIO);
  const [cambioUS, setCambioUS] = useState(6000);
  // Task 113 v6: modal de CREAR TIPO DE PRODUCTO (si no está catalogado).
  const [modalCrearTipo, setModalCrearTipo] = useState(false);
  const [nuevoTipoStr, setNuevoTipoStr] = useState("");
  const [creandoTipo, setCreandoTipo] = useState(false);
  // Hoy se calcula en cada render: si la pantalla queda abierta de un
  // día para otro, SIN ENTREGA/SAFRA/CHEQUE no quedan validados contra
  // una fecha vieja al guardar.
  const hoy = hoyISO();
  const fechaMaximaCheque = generarFechasCheques(6, hoy)[5] || hoy;

  const cargarConfig = async (actualizar = false) => {
    try {
      const sufijo = actualizar ? "?actualizar=1" : "";
      const [resCfg, resCat, resTasa] = await Promise.all([
        fetch("/api/pedido-especial/config"),
        fetch(`/api/pedido-especial/catalogo${sufijo}`),
        fetch("/api/config-cambio"),
      ]);
      const [dataCfg, dataCat, dataTasa] = await Promise.all([
        resCfg.json().catch(() => ({})),
        resCat.json().catch(() => ({})),
        resTasa.json().catch(() => ({})),
      ]);
      setCombinaciones(Array.isArray(dataCfg.combinaciones) ? dataCfg.combinaciones : []);
      setCatalogo({
        proveedores: Array.isArray(dataCat.proveedores) ? dataCat.proveedores : [],
        tiposPorProveedor:
          dataCat.tiposPorProveedor && typeof dataCat.tiposPorProveedor === "object"
            ? dataCat.tiposPorProveedor
            : {},
        gruposPorProveedor:
          dataCat.gruposPorProveedor && typeof dataCat.gruposPorProveedor === "object"
            ? dataCat.gruposPorProveedor
            : {},
        grupos: Array.isArray(dataCat.grupos) ? dataCat.grupos : [],
        tipos: Array.isArray(dataCat.tipos) ? dataCat.tipos : [],
        tiposExtra: Array.isArray(dataCat.tiposExtra) ? dataCat.tiposExtra : [],
        porcentajes: Array.isArray(dataCat.porcentajes) ? dataCat.porcentajes : [],
      });
      const us = Number(dataTasa?.cambioUS);
      if (Number.isFinite(us) && us > 0) setCambioUS(us);
    } catch {
      // silent: la UI muestra "sin combinaciones" y la tasa default
    }
  };

  useEffect(() => {
    cargarConfig();
    // Fechas persistidas de una sesión anterior: si ya vencieron, se
    // regeneran solas para que guardar no falle por datos viejos.
    const diasInicio = diasHastaFecha(fechaInicioPago);
    if (fechaInicioPago && (diasInicio === null || diasInicio < 0 || diasInicio > 60)) {
      setFechaInicioPago("");
    }
    if (
      safraFechas.length === 0 ||
      safraFechas.some((f) => refuerzoFueraDePlazo(hoy, f))
    ) {
      setSafraFechas(
        generarFechasRefuerzos(safraFechas.length || safraMeses || 6, hoy)
      );
    }
    if (
      chequesFechas.length > 0 &&
      (chequesFechas.length !== chequesCantidad ||
        chequesFechas.some((f) => {
          const d = diasDesdeEmision(f, hoy);
          return d === null || d < 0 || d > 180;
        }))
    ) {
      setChequesFechas(generarFechasCheques(chequesCantidad, hoy));
    }
  }, []);

  // ═══ HISTORIAL de presupuestos (Task 113 v3, pedido del dueño) ═══
  // La API decide el alcance: el vendedor ve los SUYOS (con botón
  // MARCAR APROBADO), el encargado ve los de SU sucursal (solo lectura,
  // con la situación de cada uno) y el admin ve todos.
  const [historial, setHistorial] = useState<PresupuestoPedidoEspecial[]>([]);
  const [vistaHistorial, setVistaHistorial] = useState<string>("MIS");
  const [sucursalHistorial, setSucursalHistorial] = useState<string | null>(null);
  const [cargandoHistorial, setCargandoHistorial] = useState(true);
  // El historial vive en su propia área a pantalla completa dentro del
  // Plan Pedido Especial: en la pantalla del plan queda solo un acceso
  // compacto con el botón ABRIR HISTORIAL.
  const [historialAbierto, setHistorialAbierto] = useState(false);
  // BASE DE PROVEEDORES a pantalla completa (solo consulta, por ahora).
  const [proveedoresAbierto, setProveedoresAbierto] = useState(false);
  // Task 113 v6 (pedido del dueño): FILTRO POR SUCURSAL del historial.
  // El encargado/admin ve TODAS las sucursales; el filtro ("para que el
  // pueda ver apenas en su sucursal también para facilitar") arranca en
  // la sucursal del ENCARGADO y lo puede cambiar cuando quiera.
  const [filtroSucursal, setFiltroSucursal] = useState<string>("");
  const filtroInicializado = useRef(false);
  const [guardando, setGuardando] = useState(false);
  const [calculando, setCalculando] = useState(false);
  const [aprobandoId, setAprobandoId] = useState<string | null>(null);
  // v8 (pedido del dueño): BORRAR TODO el historial (solo admin/supremo).
  const [borrandoHistorial, setBorrandoHistorial] = useState(false);
  // Task 113 v6: estado de VERIFICAR y de GENERAR ORDEN DE COMPRA.
  const [verificandoId, setVerificandoId] = useState<string | null>(null);
  const [ordenId, setOrdenId] = useState<string | null>(null);
  // Task 113 v4: el último presupuesto GUARDADO (para el botón IMPRIMIR
  // que aparece justo después de guardar) y el estado del PDF en curso.
  const [ultimoGuardado, setUltimoGuardado] = useState<{ id: string; numero: string } | null>(null);
  const [imprimiendoId, setImprimiendoId] = useState<string | null>(null);
  // Task 113 v5 (pedido del dueño): para MARCAR APROBADO se exige el
  // "ID CTR" (n° de crédito) — modal con campo OBLIGATORIO; el encargado
  // de sucursal lo verifica después en el historial.
  const [modalAprobacion, setModalAprobacion] = useState<{ id: string; numero: string } | null>(null);
  const [idCtrStr, setIdCtrStr] = useState("");
  // Observación OPCIONAL de quien genera la orden de compra: se carga
  // antes de generar y sale impresa en la orden.
  const [modalOrden, setModalOrden] = useState<{
    id: string;
    numero: string;
    ordenNumero: string;
  } | null>(null);
  const [observacionOrdenStr, setObservacionOrdenStr] = useState("");

  // Área del historial a pantalla completa: bloquea el scroll de atrás
  // y se cierra con Escape (salvo que el modal de aprobación esté abierto).
  useEffect(() => {
    if (!historialAbierto) return;
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const cerrarConEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !modalAprobacion && !modalOrden)
        setHistorialAbierto(false);
    };
    window.addEventListener("keydown", cerrarConEscape);
    return () => {
      document.body.style.overflow = overflowAnterior;
      window.removeEventListener("keydown", cerrarConEscape);
    };
  }, [historialAbierto, modalAprobacion, modalOrden]);

  // Carga el historial. Task 113 v6: con FILTRO de sucursal opcional
  // (?sucursal=XXX) — el encargado/admin puede ver todas o una sola.
  const cargarHistorial = async (filtroSucursalParam?: string) => {
    setCargandoHistorial(true);
    try {
      const filtro = String(filtroSucursalParam ?? (filtroSucursal || "")).trim();
      const qs = filtro ? `?sucursal=${encodeURIComponent(filtro)}` : "";
      const res = await fetch(`/api/pedido-especial/presupuestos${qs}`);
      const data = await res.json().catch(() => ({}));
      setHistorial(Array.isArray(data.presupuestos) ? data.presupuestos : []);
      if (typeof data.vista === "string") setVistaHistorial(data.vista);
      setSucursalHistorial(typeof data.sucursal === "string" ? data.sucursal : null);
    } catch {
      // Historial inaccesible: la pantalla de cálculo sigue normal.
    } finally {
      setCargandoHistorial(false);
    }
  };

  useEffect(() => {
    cargarHistorial();
  }, []);

  // Task 113 v6: el encargado arranca viendo SU sucursal (para
  // facilitar — pedido del dueño); cambiando el filtro ve las demás.
  // Se aplica UNA sola vez, cuando la API contesta quién es.
  useEffect(() => {
    if (filtroInicializado.current) return;
    if (vistaHistorial === "TODAS" && sucursalHistorial) {
      filtroInicializado.current = true;
      setFiltroSucursal(sucursalHistorial);
      cargarHistorial(sucursalHistorial);
    }
  }, [vistaHistorial, sucursalHistorial]);

  // Cambiar el filtro de sucursal del historial ("" = TODAS).
  const cambiarFiltroSucursal = (valor: string) => {
    setFiltroSucursal(valor);
    cargarHistorial(valor);
  };

  // BORRAR TODO el historial (v8, pedido del dueño). Solo admin/supremo:
  // el botón solo aparece para ellos y la API lo vuelve a exigir.
  const borrarHistorial = async () => {
    if (borrandoHistorial) return;
    const ok = window.confirm(
      "¿BORRAR TODO el historial de PEDIDO ESPECIAL?\n\nSe eliminarán TODOS los presupuestos y órdenes de compra guardados. Esta acción NO se puede deshacer."
    );
    if (!ok) return;
    setBorrandoHistorial(true);
    try {
      const res = await fetch("/api/pedido-especial/presupuestos", {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      setHistorial([]);
      setUltimoGuardado(null);
      toast.success(
        `Historial borrado: ${Number(data?.borrados) || 0} registro(s)`
      );
      await cargarHistorial();
    } catch (error) {
      toast.error(`No se pudo borrar el historial: ${(error as Error).message}`);
    } finally {
      setBorrandoHistorial(false);
    }
  };

  // GUARDAR el presupuesto actual en el historial (queda GENERADO).
  // El servidor RECALCULA con los % de la BASE y da el número ESPECIAL-XX.
  const guardarPresupuesto = async () => {
    if (guardando) return;
    if (faltantes.length > 0) {
      toast.error(`Completá ${faltantes.join(", ")} para guardar.`);
      return;
    }
    if (!resultadoOk) {
      toast.error("Revisá los datos del plan antes de guardar.");
      return;
    }
    setGuardando(true);
    try {
      const res = await fetch("/api/pedido-especial/presupuestos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proveedor,
          grupo,
          tipoProducto,
          descripcion: descripcionResumen,
          items: items.map((it) => ({
            descripcion: it.descripcion.trim(),
            cantidad: it.cantidad,
            costo: parseCosto(it.costoStr) || 0,
          })),
          sucursalDestino,
          clienteNombre: clienteNombre.trim(),
          clienteTelefono: clienteTelefono.trim(),
          clienteDocumento: clienteDocumento.trim(),
          clienteObservaciones: clienteObservaciones.trim(),
          modoCosto,
          costo,
          plan,
          cuotas,
          entrega: entregaConEntrega,
          fechaInicioPago,
          safraEntrada,
          safraMeses,
          safraFechas,
          chequesCantidad,
          chequesFechas,
          fechaEmision: hoyISO(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      const guardado = { id: String(data?.presupuesto?.id || ""), numero: String(data?.presupuesto?.numero || "ESPECIAL") };
      setUltimoGuardado(guardado);
      toast.success(`Presupuesto ${guardado.numero} guardado (GENERADO)`);
      cargarHistorial();
    } catch (error) {
      toast.error(`No se pudo guardar: ${(error as Error).message}`);
    } finally {
      setGuardando(false);
    }
  };

  // IMPRIMIR el presupuesto guardado (Task 113 v4, pedido del dueño:
  // "después de guardar presupuesto que él tenga la opción de imprimir
  // presupuesto, el que él guardó"). El PDF sale del SERVIDOR con el
  // valor congelado de la base y el diseño VIZA de siempre.
  const imprimirPresupuesto = async (id: string) => {
    if (imprimiendoId) return;
    setImprimiendoId(id);
    try {
      const res = await fetch("/api/pedido-especial/presupuestos/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Error ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      // Se abre en pestaña nueva (imprimir como cualquier PDF); si el
      // navegador bloquea la pestaña, se descarga directo.
      const ventana = window.open(url, "_blank");
      if (!ventana) {
        const a = document.createElement("a");
        a.href = url;
        a.download = "VIZA-Pedido-Especial.pdf";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success("Presupuesto listo para imprimir");
    } catch (error) {
      toast.error(`No se pudo imprimir: ${(error as Error).message}`);
    } finally {
      setImprimiendoId(null);
    }
  };

  // MARCAR COMO APROBADO (el vendedor que lo generó, o un admin).
  // Task 113 v5: el ID CTR es OBLIGATORIO — la pantalla lo pide en el
  // modal y la API lo rechaza si falta (doble cinturón).
  const aprobarPresupuesto = async (id: string, idCtr: string) => {
    const idCtrLimpio = formatearIdCtr(idCtr);
    if (!idCtrLimpio) {
      toast.error("El ID CTR es obligatorio: escribí solo el número, sin puntos");
      return;
    }
    if (aprobandoId) return;
    setAprobandoId(id);
    try {
      const res = await fetch("/api/pedido-especial/presupuestos", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, idCtr: idCtrLimpio }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      toast.success(`Presupuesto marcado como APROBADO (${idCtrLimpio})`);
      setModalAprobacion(null);
      setIdCtrStr("");
      cargarHistorial();
    } catch (error) {
      toast.error(`No se pudo aprobar: ${(error as Error).message}`);
    } finally {
      setAprobandoId(null);
    }
  };

  const miEmail = userEmail.trim().toLowerCase();
  const puedeAprobarFila = (p: PresupuestoPedidoEspecial): boolean =>
    p.estado === "GENERADO" &&
    (puedeAprobarTodo || (!!miEmail && p.vendedorEmail === miEmail));

  // ─── VERIFICADO (Task 113 v6, pedido del dueño) ───
  // "primer el marca VERIFICADO OK": el ENCARGADO DE LA SUCURSAL del
  // presupuesto (o admin/supremo, la excepción de siempre) confirma el
  // presupuesto APROBADO — con el ID CTR ya a la vista en la fila.
  const puedeVerificarFila = (p: PresupuestoPedidoEspecial): boolean =>
    p.estado === "APROBADO" && puedeVerificarYOrdenar;

  // ─── ORDEN DE COMPRA (Task 113 v6, pedido del dueño) ───
  // "despues que el tenga la opcion de generar ordem de compra": sobre
  // el presupuesto VERIFICADO, mismo permiso que verificar. Si ya tiene
  // orden, el botón sirve para VOLVER A VERLA (misma orden, mismo n°).
  const puedeGenerarOrdenFila = (p: PresupuestoPedidoEspecial): boolean =>
    p.estado === "VERIFICADO" && puedeVerificarYOrdenar;

  // MARCAR VERIFICADO (encargado/admin). Sin modal: es un paso de
  // confirmación directo sobre el APROBADO que ya tiene su ID CTR.
  const verificarPresupuesto = async (id: string) => {
    if (verificandoId) return;
    setVerificandoId(id);
    try {
      const res = await fetch("/api/pedido-especial/presupuestos", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, accion: "verificar" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      toast.success("Presupuesto marcado como VERIFICADO");
      cargarHistorial();
    } catch (error) {
      toast.error(`No se pudo verificar: ${(error as Error).message}`);
    } finally {
      setVerificandoId(null);
    }
  };

  // GENERAR ORDEN DE COMPRA (encargado/admin) — PDF nueva numerada
  // OC-01, OC-02… de ESE presupuesto. Sale del SERVIDOR con los valores
  // congelados; si ya tenía orden, re-descarga la misma.
  const generarOrdenCompra = async (id: string, observacion = "") => {
    if (ordenId) return;
    setOrdenId(id);
    try {
      const res = await fetch("/api/pedido-especial/presupuestos/orden", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Error ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const ventana = window.open(url, "_blank");
      if (!ventana) {
        const a = document.createElement("a");
        a.href = url;
        a.download = "VIZA-Orden-Compra.pdf";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success("Orden de compra lista");
      setModalOrden(null);
      cargarHistorial();
    } catch (error) {
      toast.error(`No se pudo generar la orden: ${(error as Error).message}`);
    } finally {
      setOrdenId(null);
    }
  };

  // ─── CREAR TIPO DE PRODUCTO (Task 113 v6, pedido del dueño) ───
  // "en tipo de producto quiero que tenga opción de crear también si es
  // que no temos cadastrado este tipo de producto": si el tipo no está
  // en la BASE, se crea desde acá y queda disponible para todos.
  const crearTipoProducto = async () => {
    const nombre = nuevoTipoStr.trim();
    if (!nombre || creandoTipo) return;
    setCreandoTipo(true);
    try {
      const res = await fetch("/api/pedido-especial/catalogo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: nombre }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      const creado = String(data?.tipo || nombre);
      await cargarConfig(true);
      setTipoProducto(creado);
      setModalCrearTipo(false);
      setNuevoTipoStr("");
      toast.success(
        data?.yaExistia
          ? `El tipo ${creado} ya existía: quedó elegido`
          : `Tipo ${creado} creado y elegido`
      );
    } catch (error) {
      toast.error(`No se pudo crear el tipo: ${(error as Error).message}`);
    } finally {
      setCreandoTipo(false);
    }
  };

  // === Listas de PROVEEDOR, GRUPO y TIPO — ESTIRADAS DE LA BASE ===
  // Si el catálogo de la BASE todavía no cargó (o falla), respaldo con las
  // combinaciones que ya tienen % (así la pantalla NUNCA queda inutilizable).
  const proveedores = useMemo(() => {
    if (catalogo.proveedores.length > 0) return catalogo.proveedores;
    return Array.from(new Set(combinaciones.map((c) => c.proveedor)));
  }, [catalogo, combinaciones]);

  // GRUPO (columna CATEGORIA) del proveedor elegido — selector PRINCIPAL.
  const gruposDelProveedor = useMemo(() => {
    if (proveedor && catalogo.gruposPorProveedor[proveedor]?.length) {
      return catalogo.gruposPorProveedor[proveedor];
    }
    if (catalogo.grupos.length > 0) return catalogo.grupos;
    return Array.from(
      new Set(
        catalogo.porcentajes
          .filter((p) => p.fabricante === proveedor && p.grupo)
          .map((p) => p.grupo)
      )
    );
  }, [catalogo, proveedor]);

  const tiposDelProveedor = useMemo(() => {
    if (proveedor && catalogo.tiposPorProveedor[proveedor]?.length) {
      return catalogo.tiposPorProveedor[proveedor];
    }
    // Respaldo 1: todos los tipos de la BASE. Respaldo 2: los de la config.
    if (catalogo.tipos.length > 0) return catalogo.tipos;
    return Array.from(
      new Set(
        combinaciones
          .filter((c) => c.proveedor === proveedor)
          .map((c) => c.tipoProducto)
      )
    );
  }, [catalogo, proveedor, combinaciones]);

  const combinacionElegida = useMemo(() => {
    if (!proveedor) return null;
    if (tipoProducto) {
      return (
        combinaciones.find(
          (c) => c.proveedor === proveedor && c.tipoProducto === tipoProducto
        ) || null
      );
    }
    return combinaciones.find((c) => c.proveedor === proveedor) || null;
  }, [combinaciones, proveedor, tipoProducto]);

  // ═══ LOS % DE LA BASE, SOLOS (Task 113 v4, pedido del dueño) ═══
  // "Vas a usar TODAS las lógicas de la BASE, lo único que cambia es que
  // el costo lo ponemos manualmente". Los % vienen del catálogo de la
  // BASE: promedio REAL de los productos del proveedor + GRUPO + tipo
  // elegidos (misma regla de márgenes automáticas de la casa, calculada en
  // el servidor). Respaldo por campo: la config del panel del admin, solo
  // si algún % no aparece en la BASE.
  const porcentajesElegidos = useMemo(() => {
    // Preferencia: (FAB, GRUPO, TIPO) → (FAB, GRUPO) → (FAB, TIPO) → FAB.
    const par =
      catalogo.porcentajes.find(
        (p) =>
          p.fabricante === proveedor && p.grupo === grupo && p.tipo === tipoProducto
      ) ||
      (grupo
        ? catalogo.porcentajes.find(
            (p) => p.fabricante === proveedor && p.grupo === grupo && !p.tipo
          )
        : undefined) ||
      (tipoProducto
        ? catalogo.porcentajes.find(
            (p) => p.fabricante === proveedor && !p.grupo && p.tipo === tipoProducto
          )
        : undefined) ||
      catalogo.porcentajes.find(
        (p) => p.fabricante === proveedor && !p.grupo && !p.tipo
      );
    const cfg = combinacionElegida;
    const elegir = (deLaBase: number | undefined, delPanel: number | undefined) => {
      const base = Number(deLaBase) || 0;
      if (base > 0) return base;
      return Number(delPanel) || 0;
    };
    return {
      pctContado: elegir(par?.pctContado, cfg?.pctContado),
      pct1A6: elegir(par?.pct1A6, cfg?.pct1A6),
      pct7A13: elegir(par?.pct7A13, cfg?.pct7A13),
      pct14A30: elegir(par?.pct14A30, cfg?.pct14A30),
      pctTecnico: elegir(par?.pctTecnico, cfg?.pctTecnico),
      pctSafra: elegir(par?.pctSafra, cfg?.pctSafra),
    };
  }, [catalogo, proveedor, grupo, tipoProducto, combinacionElegida]);

  // === Ítems del pedido (varios, mismo proveedor) ===
  // Descripción resumen para esMoto/esAire, resultado e historial:
  // "2× Moto ... + 1× Casco ...".
  const descripcionResumen = items
    .map((it) => `${it.cantidad}× ${it.descripcion.trim()}`)
    .filter((t) => t.length > 3)
    .join(" + ");
  const itemsCompletos = items.every(
    (it) => it.descripcion.trim() && parseCosto(it.costoStr)
  );

  // === Parámetros específicos del plan elegido ===
  const esMoto = useMemo(
    () => esMotoCheque(proveedor, descripcionResumen),
    [proveedor, descripcionResumen]
  );
  const esAire = useMemo(
    () =>
      esProductoAire({
        categoria: grupo,
        tipo: tipoProducto,
        name: descripcionResumen,
      }),
    [grupo, tipoProducto, descripcionResumen]
  );
  const diasSinEntrega = useMemo(() => diasHastaFecha(fechaInicioPago), [fechaInicioPago]);
  const safraEntrada = useMemo(() => parseCosto(safraEntradaStr) || 0, [safraEntradaStr]);
  // Entrega inicial OPCIONAL del plan CUOTAS CON ENTREGA (0 = sin cargar).
  const entregaConEntrega = parseCosto(entregaStr) || 0;

  // === Cálculo EN VIVO (recalcula solo si cambian los % de la BASE) ===
  // Costo TOTAL del pedido = suma cantidad × costo unitario de cada
  // ítem. El plan calcula sobre ese total con el % único de la
  // combinación proveedor/grupo/tipo, igual que con un solo ítem.
  const costoTotalItems = items.reduce(
    (acc, it) => acc + it.cantidad * (parseCosto(it.costoStr) || 0),
    0
  );
  const costo = costoTotalItems > 0 ? costoTotalItems : null;
  const resultado = useMemo(() => {
    if (!costo) return null;
    return calcularPedidoEspecial({
      costo,
      modoCosto,
      cambioUS,
      pctContado: porcentajesElegidos.pctContado,
      pct1A6: porcentajesElegidos.pct1A6,
      pct7A13: porcentajesElegidos.pct7A13,
      pct14A30: porcentajesElegidos.pct14A30,
      pctTecnico: porcentajesElegidos.pctTecnico,
      pctSafra: porcentajesElegidos.pctSafra,
      plan,
      cuotas,
      entrega: parseCosto(entregaStr) || 0,
      diasSinEntrega,
      safraEntrada,
      safraMeses,
      safraFechas,
      chequesCantidad,
      chequesFechas,
      esMoto,
      esAire,
      fechaEmision: hoy,
    });
  }, [
    costo,
    porcentajesElegidos,
    modoCosto,
    cambioUS,
    plan,
    cuotas,
    entregaStr,
    diasSinEntrega,
    safraEntrada,
    safraMeses,
    safraFechas,
    chequesCantidad,
    chequesFechas,
    esMoto,
    esAire,
    hoy,
  ]);

  // Resultado ESTÁNDAR del plan CON ENTREGA (sin la entrega personalizada):
  // se usa SOLO para validar que la entrega cargada no supere el total del
  // plan. Si el plan no es con entrega o no hay entrega, no se calcula.
  const resultadoEstandarConEntrega =
    !costo || plan !== "cuotas_con_entrega" || entregaConEntrega <= 0
      ? null
      : calcularPedidoEspecial({
          costo,
          modoCosto,
          cambioUS,
          pctContado: porcentajesElegidos.pctContado,
          pct1A6: porcentajesElegidos.pct1A6,
          pct7A13: porcentajesElegidos.pct7A13,
          pct14A30: porcentajesElegidos.pct14A30,
          pctTecnico: porcentajesElegidos.pctTecnico,
          pctSafra: porcentajesElegidos.pctSafra,
          plan,
          cuotas,
          entrega: 0,
          diasSinEntrega,
          safraEntrada,
          safraMeses,
          safraFechas,
          chequesCantidad,
          chequesFechas,
          esMoto,
          esAire,
          fechaEmision: hoy,
        });

  // Resultado VÁLIDO para mostrar (cheque necesita sus fechas; safra su
  // cronograma; el resto el número principal).
  const resultadoOk = useMemo(() => {
    if (!resultado) return null;
    if (plan === "cheque" && resultado.cheques.length === 0) return null;
    if (plan === "safra" && resultado.cronograma.length === 0) return null;
    if (
      plan === "safra" &&
      safraFechas.filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)).length === 0
    )
      return null;
    return resultado;
  }, [resultado, plan, safraFechas]);

  // Valor contado de referencia para validar la ENTRADA SAFRA incluso
  // cuando el resultado SAFRA ya es null por entrada excesiva.
  const valorContadoReferencia =
    resultado?.valorContado ??
    (costo && plan === "safra"
      ? calcularPedidoEspecial({
          costo,
          modoCosto,
          cambioUS,
          pctContado: porcentajesElegidos.pctContado,
          pct1A6: porcentajesElegidos.pct1A6,
          pct7A13: porcentajesElegidos.pct7A13,
          pct14A30: porcentajesElegidos.pct14A30,
          pctTecnico: porcentajesElegidos.pctTecnico,
          pctSafra: porcentajesElegidos.pctSafra,
          plan: "contado",
          cuotas: 0,
          diasSinEntrega: null,
          safraEntrada: 0,
          safraMeses: 0,
          safraFechas: [],
          chequesCantidad: 0,
          chequesFechas: [],
          esMoto,
          esAire,
          fechaEmision: hoy,
        })?.valorContado
      : undefined);

  // Qué falta para poder calcular (hint en pantalla, nada bloqueante).
  const faltantes: string[] = [];
  if (!costo) faltantes.push("el costo de los ítems");
  if (!proveedor) faltantes.push("el proveedor");
  if (!grupo && !tipoProducto) faltantes.push("el GRUPO (o el tipo) de producto");
  if (!itemsCompletos)
    faltantes.push("la descripción y el costo de cada ítem");
  if (!sucursalDestino) faltantes.push("la SUCURSAL DESTINO");
  if (!clienteNombre.trim()) faltantes.push("el nombre del cliente");
  if (plan === "cuotas_con_entrega" && entregaConEntrega > 0 && cuotas <= 1) {
    faltantes.push("más de 1 cuota para cargar una entrega personalizada");
  } else if (
    plan === "cuotas_con_entrega" &&
    entregaConEntrega > 0 &&
    resultadoEstandarConEntrega &&
    entregaConEntrega >=
      valorBasePlanEstandar({
        cuotas: resultadoEstandarConEntrega.cuotas,
        valorPorCuota: resultadoEstandarConEntrega.cuotaValor,
        total: resultadoEstandarConEntrega.total,
      })
  ) {
    faltantes.push(
      `una entrega menor al valor base del plan (${formatPYG(
        valorBasePlanEstandar({
          cuotas: resultadoEstandarConEntrega.cuotas,
          valorPorCuota: resultadoEstandarConEntrega.cuotaValor,
          total: resultadoEstandarConEntrega.total,
        })
      )})`
    );
  }
  if (plan === "cuotas_sin_entrega") {
    if (!fechaInicioPago) faltantes.push("la fecha de inicio de pago");
    else if (diasSinEntrega !== null && diasSinEntrega < 0)
      faltantes.push("una fecha de inicio de pago que no sea pasada");
    else if (diasSinEntrega !== null && diasSinEntrega > 60)
      faltantes.push(`una fecha de inicio dentro de los 60 días (elegiste ${diasSinEntrega} días)`);
  }
  if (plan === "safra" && safraEntrada > 0 && valorContadoReferencia && safraEntrada >= valorContadoReferencia) {
    faltantes.push("una ENTRADA menor al valor al contado del plan");
  }
  if (plan === "safra") {
    const validas = safraFechas.filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f));
    if (safraFechas.length === 0) {
      faltantes.push("al menos un refuerzo con su fecha de pago");
    } else if (validas.length < safraFechas.length) {
      faltantes.push("las fechas de todos los refuerzos");
    } else if (safraFechas.some((f) => refuerzoFueraDePlazo(hoy, f))) {
      faltantes.push(
        `fechas de refuerzo dentro de los ${MAX_MESES_SAFRA} meses desde hoy`
      );
    }
  }
  if (plan === "cheque") {
    const validas = chequesFechas.filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f)).length;
    if (validas < chequesCantidad)
      faltantes.push(`las fechas de los ${chequesCantidad} cheques (botón GENERAR FECHAS)`);
    else {
      const fuera = chequesFechas.some((f) => {
        const d = diasDesdeEmision(f, hoy);
        return d === null || d < 0 || d > 180;
      });
      if (fuera) faltantes.push("fechas de cheques dentro de los 180 días desde hoy");
    }
  }

  const handleLimpiar = () => {
    if (
      items.every((it) => !it.descripcion && !it.costoStr) &&
      !proveedor &&
      !grupo &&
      !tipoProducto &&
      !clienteNombre &&
      !clienteTelefono &&
      !clienteDocumento &&
      !clienteObservaciones &&
      !fechaInicioPago &&
      !safraEntradaStr &&
      safraFechas.length === 0 &&
      chequesFechas.length === 0 &&
      !resultadoOk
    )
      return;
    clear();
    toast.success("Pedido especial limpiado");
  };

  const handleGenerarFechasCheques = () => {
    const fechas = generarFechasCheques(chequesCantidad, hoy);
    setChequesFechas(fechas);
    toast.success(
      chequesCantidad <= 6
        ? `Fechas generadas: ${chequesCantidad} cheques a 30 días entre sí`
        : `Fechas generadas: ${chequesCantidad} cheques repartidos dentro de los 180 días`
    );
  };

  // CALCULAR (igual que el plan SAFRA del panel: el vendedor aprieta y
  // recalcula). El plan RECALCULA EN VIVO solo con cada dato que cambiás;
  // el botón sirve para refrescar los % vigentes (BASE) por
  // si el admin los cambió mientras cotizabas.
  const handleCalcular = async () => {
    if (calculando) return;
    if (!costo) {
      toast.error("Cargá el costo de los ítems antes de calcular.");
      return;
    }
    setCalculando(true);
    try {
      await cargarConfig(true);
      toast.success("Plan calculado — revisá el resultado abajo.");
    } finally {
      setCalculando(false);
    }
  };

  const fmtUS = (n: number) => "US$ " + n.toLocaleString("es-PY");

  // ═══ SECCIÓN HISTORIAL (Task 113 v3, pedido del dueño) ═══
  // El encargado de sucursal ve el historial de TODAS las sucursales con
  // FILTRO por sucursal (Task 113 v6: arranca en la suya "para facilitar")
  // y la situación de cada presupuesto (GENERADO / APROBADO / VERIFICADO
  // + ORDEN GENERADA). El vendedor ve el suyo y marca APROBADO los que
  // quiera. Un solo JSX: para el encargado/admin va ARRIBA en la
  // pantalla, para el vendedor ABAJO.
  const tituloHistorial =
    filtroSucursal
      ? ` · ${filtroSucursal}`
      : vistaHistorial === "TODAS"
        ? " · TODAS LAS SUCURSALES"
        : "";
  // Opciones del filtro: TODAS + sucursales oficiales siempre (incluida
  // LA PALOMA aunque no tenga presupuestos todavía) + cualquier otra
  // sucursal que aparezca en el historial o sea la del encargado.
  const sucursalesFiltro = useMemo(() => {
    const oficiales = [...SUCURSALES_HISTORIAL];
    const extras = new Set<string>();
    for (const p of historial) {
      const sucursal = String(p.sucursal || "").trim();
      if (
        sucursal &&
        sucursal.toUpperCase() !== "CENTRAL" &&
        !(oficiales as string[]).includes(sucursal)
      ) {
        extras.add(sucursal);
      }
    }
    if (
      sucursalEncargado &&
      sucursalEncargado.toUpperCase() !== "CENTRAL" &&
      !(oficiales as string[]).includes(sucursalEncargado)
    ) {
      extras.add(sucursalEncargado);
    }
    return [
      ...oficiales,
      ...Array.from(extras).sort((a, b) => a.localeCompare(b)),
    ];
  }, [historial, sucursalEncargado]);
  const generados = historial.filter((p) => p.estado === "GENERADO").length;
  // Un VERIFICADO ya pasó por APROBADO: también cuenta y se marca como
  // aprobado (si hay 16 verificados, no puede decir 0 aprobados).
  const aprobados = historial.filter(
    (p) => p.estado === "APROBADO" || p.estado === "VERIFICADO"
  ).length;
  const verificados = historial.filter((p) => p.estado === "VERIFICADO").length;
  const ordenes = historial.filter((p) => p.ordenGenerada).length;

  const seccionHistorial = (
    <section className="overflow-hidden rounded-[14px] border border-[#ded9ce] bg-white shadow-[0_8px_24px_rgba(7,38,61,0.08)]">
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
        style={{
          backgroundColor: AZUL_OSCURO,
          boxShadow: "inset 0 -3px 0 #d9b86b",
        }}
      >
        <div>
          <p
            className="text-[9px] font-extrabold uppercase tracking-[0.24em]"
            style={{ color: DORADO_CLARO }}
          >
            VIZA HOME · Control operativo
          </p>
          <h2 className="mt-1 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.08em] text-white">
            <History className="h-4 w-4" style={{ color: DORADO_CLARO }} />
            Historial · Pedidos especiales{tituloHistorial}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          {/* FILTRO POR SUCURSAL (Task 113 v6, pedido del dueño: "hay
              que crear un filtro nel historial para que el pueda ver
              apenas en su sucursal también para facilitar") — solo para
              quien ve todas las sucursales (encargado/admin). */}
          {puedeVerTodo && sucursalesFiltro.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-stone-400" />
              <select
                value={filtroSucursal}
                onChange={(e) => cambiarFiltroSucursal(e.target.value)}
                className="h-9 px-3 rounded-[9px] border border-white/30 text-[11px] font-bold bg-white text-stone-800 focus:border-[#d9b86b] focus:ring-2 focus:ring-[#d9b86b]/35 outline-none"
                title="Filtrar el historial por sucursal"
              >
                <option value="">TODAS LAS SUCURSALES</option>
                {sucursalesFiltro.map((s) => (
                  <option key={s} value={s}>
                    {s}
                    {sucursalEncargado === s ? " (MI SUCURSAL)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            onClick={() => cargarHistorial()}
            disabled={cargandoHistorial}
            className="h-9 px-3 rounded-[9px] border border-white/30 bg-white/10 text-[11px] font-extrabold text-white hover:bg-white/20 transition-colors flex items-center gap-1.5 disabled:opacity-50"
            title="Recargar el historial"
          >
            <RefreshCw className={`h-3 w-3 ${cargandoHistorial ? "animate-spin" : ""}`} />
            Actualizar
          </button>
          {puedeAprobarTodo && historial.length > 0 && (
            <button
              onClick={borrarHistorial}
              disabled={borrandoHistorial}
              className="h-9 px-3 rounded-[9px] border border-red-300/60 bg-red-500/15 text-[11px] font-extrabold text-red-100 hover:bg-red-500/25 transition-colors flex items-center gap-1.5 disabled:opacity-50"
              title="Borrar TODO el historial de pedidos especiales (irreversible)"
            >
              <Trash2 className={`h-3 w-3 ${borrandoHistorial ? "animate-pulse" : ""}`} />
              {borrandoHistorial ? "BORRANDO…" : "BORRAR HISTORIAL"}
            </button>
          )}
        </div>
      </div>

      {cargandoHistorial ? (
        <div className="py-10 px-4 flex flex-col items-center gap-2">
          <div className="h-9 w-9 rounded-full border-4 border-stone-200 border-t-[#155789] animate-spin"></div>
          <p className="text-xs text-stone-500 font-medium">Cargando historial…</p>
        </div>
      ) : historial.length === 0 ? (
        <div className="py-10 px-4 text-center">
          <History className="h-9 w-9 text-stone-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-stone-600">
            {vistaHistorial === "MIS"
              ? "Todavía no guardaste ningún presupuesto"
              : "Todavía no hay presupuestos de pedido especial"}
          </p>
          <p className="text-xs text-stone-400 mt-1 max-w-sm mx-auto">
            {vistaHistorial === "MIS"
              ? "Completá el pedido de arriba y apretá GUARDAR PRESUPUESTO: queda acá con situación GENERADO."
              : "Cuando los vendedores guarden presupuestos de pedido especial aparecen acá, con su situación (GENERADO / APROBADO)."}
          </p>
        </div>
      ) : (
        <div className="space-y-3 p-4">
          {/* Resumen corporativo del flujo */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {[
              { etiqueta: "Presupuestos", valor: historial.length, fondo: "#fbfaf7", texto: AZUL_OSCURO },
              { etiqueta: "Generados", valor: generados, fondo: "#fffbeb", texto: "#92400e" },
              { etiqueta: "Aprobados", valor: aprobados, fondo: "#f0fdf4", texto: "#166534" },
              { etiqueta: "Verificados", valor: verificados, fondo: "#f0f9ff", texto: "#0369a1" },
              { etiqueta: "Órdenes", valor: ordenes, fondo: AZUL_OSCURO, texto: "#ffffff" },
            ].map((kpi) => (
              <div
                key={kpi.etiqueta}
                className="rounded-[10px] border border-[#e3ded2] px-3 py-2.5"
                style={{ backgroundColor: kpi.fondo, color: kpi.texto }}
                title={
                  kpi.etiqueta === "Aprobados"
                    ? "Incluye los verificados: para verificarse primero tuvieron que estar aprobados"
                    : undefined
                }
              >
                <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] opacity-75">
                  {kpi.etiqueta}
                </p>
                <p className="mt-0.5 text-xl font-extrabold leading-none">{kpi.valor}</p>
              </div>
            ))}
          </div>

          <div className="rounded-[12px] border border-[#ded9ce] overflow-x-auto shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)]">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-white uppercase text-[10px] tracking-[0.08em]" style={{ backgroundColor: AZUL_OSCURO, boxShadow: "inset 0 -3px 0 #d9b86b" }}>
                  <th className="text-left px-3 py-2 font-bold whitespace-nowrap">N°</th>
                  <th className="text-center px-3 py-2 font-bold whitespace-nowrap">FECHA</th>
                  {puedeVerTodo && (
                    <th className="text-left px-3 py-2 font-bold whitespace-nowrap">VENDEDOR</th>
                  )}
                  <th className="text-left px-3 py-2 font-bold">PRODUCTO</th>
                  <th className="text-left px-3 py-2 font-bold whitespace-nowrap">PLAN</th>
                  <th className="text-right px-3 py-2 font-bold whitespace-nowrap">VALOR</th>
                  <th className="text-center px-3 py-2 font-bold whitespace-nowrap">SITUACIÓN</th>
                  <th className="text-left px-3 py-2 font-bold whitespace-nowrap">ID CTR</th>
                  <th className="text-right px-3 py-2 font-bold whitespace-nowrap">ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {historial.map((p) => {
                  const extra = lineaValorPresupuesto(p);
                  return (
                    <tr key={p.id} className="bg-white transition-colors hover:bg-[#fbfaf7]">
                      <td className="px-3 py-2.5 font-extrabold whitespace-nowrap" style={{ color: AZUL }}>
                        {p.numero}
                      </td>
                      <td className="px-3 py-2.5 text-center text-stone-600 whitespace-nowrap">
                        {fmtFechaHora(p.createdAt)}
                      </td>
                      {puedeVerTodo && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="font-semibold text-stone-800 max-w-[140px] truncate" title={p.vendedorNombre || p.vendedorEmail}>
                            {p.vendedorNombre || p.vendedorEmail}
                          </div>
                          {p.sucursal && (
                            <div className="text-[10px] font-bold text-stone-400">DESTINO: {p.sucursal}</div>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-stone-800">
                          {p.proveedor}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {[p.grupo, p.tipoProducto].filter(Boolean).join(" · ")}
                        </div>
                        <div className="text-[11px] text-stone-500 max-w-[220px] truncate" title={p.descripcion}>
                          {p.descripcion}
                        </div>
                        {(p.detalle?.items?.length || 0) > 1 && (
                          <span
                            className="mt-0.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide"
                            style={{ backgroundColor: "#0b2a4a", color: "#D9B86B" }}
                            title={p.detalle!.items!
                              .map((it) => `${it.cantidad}× ${it.descripcion}`)
                              .join(" + ")}
                          >
                            {p.detalle!.items!.length} ítems
                          </span>
                        )}
                        {p.clienteNombre && (
                          <div className="text-[10px] text-stone-400 max-w-[220px] truncate" title={p.clienteNombre}>
                            Cliente: {p.clienteNombre}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-bold text-stone-700">{NOMBRE_PLAN[p.plan as PlanPedidoEspecial] || p.plan}</span>
                        {extra && <div className="text-[10px] text-stone-400">{extra}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <span className="font-extrabold text-stone-900">{formatPYG(montoPrincipal(p))}</span>
                        {modoCostoFila(p) && (
                          <div className="text-[10px] text-stone-400">{modoCostoFila(p)}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <SegmentoSituacion p={p} />
                        <div className="mt-1 text-[9px] font-semibold text-stone-400">
                          {p.ordenGenerada && p.ordenFecha
                            ? `Orden ${fmtFechaHora(p.ordenFecha)}`
                            : p.estado === "VERIFICADO" && p.fechaVerificado
                              ? `Verificado ${fmtFechaHora(p.fechaVerificado)}`
                              : p.estado === "APROBADO" && p.fechaAprobado
                                ? `Aprobado ${fmtFechaHora(p.fechaAprobado)}`
                                : "Esperando aprobación"}
                        </div>
                      </td>
                      {/* Task 113 v5: el ID CTR (n° de crédito) que puso el
                          vendedor al aprobar — el encargado lo verifica y
                          lo sigue viendo cuando está VERIFICADO (v6). */}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {formatearIdCtr(p.idCtr) ? (
                          <span
                            className="inline-flex items-center rounded-[8px] border border-[#d7d2c7] bg-[#fbfaf7] px-2 py-1 font-mono text-[11px] font-extrabold tracking-wide"
                            style={{ color: AZUL_OSCURO }}
                            title={`ID CTR anotado al aprobar${p.fechaAprobado ? ` el ${fmtFechaHora(p.fechaAprobado)}` : ""}`}
                          >
                            {formatearIdCtr(p.idCtr)}
                          </span>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* IMPRIMIR (Task 113 v4): el PDF del presupuesto
                              guardado, con el diseño VIZA de siempre. */}
                          <button
                            onClick={() => imprimirPresupuesto(p.id)}
                            disabled={imprimiendoId === p.id}
                            className="h-7 w-7 rounded-lg border border-stone-200 flex items-center justify-center text-stone-500 hover:text-sky-700 hover:border-sky-300 transition-colors disabled:opacity-50 shrink-0"
                            title={`Imprimir el presupuesto ${p.numero} (PDF)`}
                          >
                            <Printer
                              className={`h-3.5 w-3.5 ${imprimiendoId === p.id ? "animate-pulse" : ""}`}
                            />
                          </button>
                          {/* MARCAR VERIFICADO (Task 113 v6): el encargado
                              de la sucursal (o admin) confirma el APROBADO
                              — paso previo a la orden de compra. */}
                          {puedeVerificarFila(p) ? (
                            <button
                              onClick={() => verificarPresupuesto(p.id)}
                              disabled={verificandoId === p.id}
                              className="h-7 px-3 rounded-lg font-bold text-[10px] flex items-center gap-1 border transition-colors hover:brightness-95 disabled:opacity-50 whitespace-nowrap"
                              style={{
                                backgroundColor: "rgba(2,132,199,0.08)",
                                color: "#0369a1",
                                borderColor: "rgba(2,132,199,0.4)",
                              }}
                              title="Marcar este presupuesto como VERIFICADO (con el ID CTR a la vista) — después podés generar la orden de compra"
                            >
                              <ShieldCheck className={`h-3 w-3 ${verificandoId === p.id ? "animate-pulse" : ""}`} />
                              {verificandoId === p.id ? "VERIFICANDO…" : "MARCAR VERIFICADO"}
                            </button>
                          ) : null}
                          {/* GENERAR ORDEN DE COMPRA (Task 113 v6): sobre
                              el VERIFICADO, mismo permiso; si ya tiene
                              orden, re-abre la misma (mismo n° OC-XX). */}
                          {puedeGenerarOrdenFila(p) ? (
                            <button
                              onClick={() => {
                                setObservacionOrdenStr(p.ordenObservacion || "");
                                setModalOrden({
                                  id: p.id,
                                  numero: p.numero,
                                  ordenNumero: p.ordenNumero || "",
                                });
                              }}
                              disabled={ordenId === p.id}
                              className="h-7 px-3 rounded-lg font-bold text-[10px] flex items-center gap-1 border transition-colors hover:brightness-95 disabled:opacity-50 whitespace-nowrap"
                              style={{
                                backgroundColor: "rgba(217,184,107,0.15)",
                                color: AZUL_OSCURO,
                                borderColor: DORADO,
                              }}
                              title={
                                p.ordenGenerada && p.ordenNumero
                                  ? `Ver de nuevo la orden de compra ${p.ordenNumero}`
                                  : "Generar la ORDEN DE COMPRA de este presupuesto (PDF numerado OC-XX)"
                              }
                            >
                              <ShoppingCart className={`h-3 w-3 ${ordenId === p.id ? "animate-pulse" : ""}`} />
                              {ordenId === p.id
                                ? "GENERANDO…"
                                : p.ordenGenerada && p.ordenNumero
                                  ? `VER ORDEN (${p.ordenNumero})`
                                  : "GENERAR ORDEN DE COMPRA"}
                            </button>
                          ) : null}
                          {puedeAprobarFila(p) ? (
                            <button
                              onClick={() => {
                                setIdCtrStr("");
                                setModalAprobacion({ id: p.id, numero: p.numero });
                              }}
                              disabled={aprobandoId === p.id}
                              className="h-7 px-3 rounded-lg font-bold text-[10px] flex items-center gap-1 border transition-colors hover:brightness-95 disabled:opacity-50 whitespace-nowrap"
                              style={{
                                backgroundColor: "rgba(22,163,74,0.08)",
                                color: "#166534",
                                borderColor: "rgba(22,163,74,0.4)",
                              }}
                              title="Marcar este presupuesto como APROBADO (pide el ID CTR: el n° de crédito que verifica el encargado)"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {aprobandoId === p.id ? "APROBANDO…" : "MARCAR APROBADO"}
                            </button>
                          ) : p.estado === "APROBADO" && !puedeVerificarFila(p) ? (
                            <span className="text-[10px] text-green-700 font-semibold whitespace-nowrap">
                              ✓ {p.fechaAprobado ? fmtFechaHora(p.fechaAprobado) : ""}
                            </span>
                          ) : p.estado === "VERIFICADO" && !puedeGenerarOrdenFila(p) ? (
                            <span className="text-[10px] text-sky-700 font-semibold whitespace-nowrap">
                              ✓ verificado
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-[10px] text-stone-400 leading-relaxed">
            El VALOR guardado es el que se calculó en ese momento: si después cambian
            los valores de la BASE, el presupuesto guardado NO cambia.
            {puedeVerTodo &&
              " Flujo: el vendedor lo APRUEBA con el ID CTR → vos lo marcás VERIFICADO → generás la ORDEN DE COMPRA. Usá el filtro de sucursal para ver solo la tuya."}
          </p>
        </div>
      )}
    </section>
  );

  // Acceso compacto al historial dentro del Plan Pedido Especial. La
  // tabla completa ya no ocupa la pantalla del plan: se abre en su
  // propia área a pantalla completa, como un módulo aparte.
  const accesoHistorial = (
    <section
      className="rounded-[14px] border px-5 py-4 shadow-[0_8px_24px_rgba(7,38,61,0.18)] flex flex-wrap items-center justify-between gap-4"
      style={{
        borderColor: "rgba(217,184,107,0.75)",
        backgroundColor: AZUL_OSCURO,
        boxShadow: "inset 0 -3px 0 #d9b86b, 0 8px 24px rgba(7,38,61,0.18)",
      }}
    >
      <div className="min-w-0">
        <p
          className="text-[10px] font-extrabold uppercase tracking-[0.24em]"
          style={{ color: DORADO_CLARO }}
        >
          VIZA HOME
        </p>
        <h2 className="text-xl font-extrabold uppercase tracking-[0.04em] text-white leading-tight mt-1">
          PEDIDO ESPECIAL
        </h2>
        <p className="text-[11px] font-semibold text-sky-100/85 mt-1">
          Cotización corporativa
          {tituloHistorial ? ` · Historial${tituloHistorial}` : ""} ·{" "}
          {cargandoHistorial
            ? "Cargando historial…"
            : `${historial.length} presupuesto${historial.length !== 1 ? "s" : ""} · ${aprobados} aprobado${aprobados !== 1 ? "s" : ""} · ${verificados} verificado${verificados !== 1 ? "s" : ""}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
      <button
        type="button"
        onClick={() => setProveedoresAbierto(true)}
        className="h-11 px-5 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-all hover:bg-white/20 shrink-0"
        style={{ backgroundColor: "rgba(255,255,255,0.10)", color: "#fff", borderColor: "rgba(217,184,107,0.75)" }}
        title="Abrir la base de proveedores a pantalla completa (solo consulta)"
      >
        <Building2 className="h-4 w-4" style={{ color: DORADO_CLARO }} />
        BASE DE PROVEEDORES
        <Maximize2 className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => setHistorialAbierto(true)}
        className="h-11 px-5 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-all hover:brightness-105 shrink-0"
        style={{ backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }}
        title="Abrir el historial de pedidos especiales a pantalla completa"
      >
        <History className="h-4 w-4" />
        ABRIR HISTORIAL
        <Maximize2 className="h-3.5 w-3.5" />
      </button>
      </div>
    </section>
  );

  // Área propia del historial a pantalla completa (compacta, colores de
  // la casa). El modal de aprobación queda por encima (z-50).
  const historialPantallaCompleta = historialAbierto ? (
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-[#f5f1e8] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Historial de pedidos especiales"
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-3">
        <div
          className="sticky top-0 z-10 rounded-[14px] border px-3 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: "rgba(217,184,107,0.75)",
            backgroundColor: AZUL_OSCURO,
            boxShadow: "inset 0 -3px 0 #d9b86b",
          }}
        >
          <button
            onClick={() => setHistorialAbierto(false)}
            className="h-9 px-4 rounded-[9px] font-extrabold text-[11px] flex items-center gap-2 border border-white/30 bg-white/10 text-white transition-colors hover:bg-white/20"
            title="Volver al Plan Pedido Especial"
          >
            <ArrowLeft className="h-4 w-4" />
            VOLVER AL PLAN
          </button>
          <div className="text-center">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center gap-2">
              <History className="h-4 w-4" style={{ color: DORADO_CLARO }} />
              HISTORIAL · PEDIDO ESPECIAL
            </h2>
            <p className="text-[11px] font-semibold text-sky-100/85">
              {historial.length} presupuestos · {generados} generados · {aprobados} aprobados · {verificados} verificados · {ordenes} órdenes
            </p>
          </div>
          <button
            onClick={() => setHistorialAbierto(false)}
            className="h-9 w-9 rounded-[9px] border border-white/30 bg-white/10 text-white flex items-center justify-center transition-colors hover:bg-white/20"
            title="Cerrar el historial"
            aria-label="Cerrar el historial"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {seccionHistorial}
      </div>
    </div>
  ) : null;

  // Botón principal de TIPO DE PLAN. CUOTAS es una sola opción y
  // adentro se elige CON ENTREGA o SIN ENTREGA.
  const esPlanCuotas =
    plan === "cuotas_con_entrega" || plan === "cuotas_sin_entrega";
  const botonPlanPrincipal = (
    p: (typeof PLANES_PRINCIPALES)[number]
  ) => {
    const seleccionado = p.id === "cuotas" ? esPlanCuotas : plan === p.id;
    return (
      <button
        key={p.id}
        onClick={() => {
          if (p.id === "cuotas") {
            if (!esPlanCuotas) setPlan("cuotas_con_entrega");
          } else {
            setPlan(p.id);
          }
        }}
        aria-pressed={seleccionado}
        className="h-11 px-4 rounded-[9px] font-extrabold text-[12px] uppercase tracking-[0.04em] transition-colors border"
        style={
          seleccionado
            ? {
                backgroundColor: AZUL_OSCURO,
                color: "#fff",
                borderColor: AZUL_OSCURO,
                boxShadow: "inset 0 -3px 0 #d9b86b",
              }
            : {
                backgroundColor: "#fff",
                color: AZUL,
                borderColor: "#cfd8df",
              }
        }
      >
        {p.etiqueta}
      </button>
    );
  };

  const botonModalidadCuotas = (
    modalidad: "cuotas_con_entrega" | "cuotas_sin_entrega",
    etiqueta: string
  ) => {
    const seleccionado = plan === modalidad;
    return (
      <button
        key={modalidad}
        onClick={() => setPlan(modalidad)}
        aria-pressed={seleccionado}
        className="h-10 flex-1 rounded-[8px] px-4 text-[11px] font-extrabold uppercase tracking-[0.06em] transition-colors border"
        style={
          seleccionado
            ? {
                backgroundColor: AZUL,
                color: "#fff",
                borderColor: AZUL,
                boxShadow: "inset 0 -3px 0 #d9b86b",
              }
            : {
                backgroundColor: "#fff",
                color: AZUL,
                borderColor: "#cfd8df",
              }
        }
      >
        {etiqueta}
      </button>
    );
  };

  // Fila simple del desglose interno.
  const fila = (etiqueta: string, valor: React.ReactNode) => (
    <div className="flex items-center justify-between px-4 py-3 gap-4">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] shrink-0">
        {etiqueta}
      </span>
      <span className="font-bold text-right" style={{ color: AZUL_OSCURO }}>
        {valor}
      </span>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Encabezado corporativo del módulo + acceso al historial a
          pantalla completa. */}
      {accesoHistorial}

      {/* === A. DATOS DEL CLIENTE (primero, pedido del dueño) (v8, pedido del dueño: "el cuadro para
          completar del cliente es muy importante en el plan pedido
          especial") — nombre obligatorio, igual que el cotizador. === */}
      <section className={CLASE_SECCION}>
        <EncabezadoSeccion numero="01" titulo="Datos del cliente" detalle="Obligatorio" />
        <ClientePicker
          onSelect={(c) => {
            setClienteNombre(c.nombre);
            setClienteTelefono(c.telefono);
            setClienteDocumento(c.documento);
            const extras = [
              c.direccion ? `Dirección: ${c.direccion}` : "",
              c.email ? `Email: ${c.email}` : "",
            ].filter(Boolean);
            if (extras.length > 0 && !clienteObservaciones.trim()) {
              setClienteObservaciones(extras.join(" · "));
            }
          }}
          onClear={() => {
            setClienteNombre("");
            setClienteTelefono("");
            setClienteDocumento("");
          }}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-1">
            <label className={CLASE_ETIQUETA}>
              Nombre completo *
            </label>
            <input
              type="text"
              value={clienteNombre}
              onChange={(e) => setClienteNombre(e.target.value)}
              placeholder="Juan Pérez"
              className={CLASE_CAMPO}
            />
          </div>
          <div>
            <label className={CLASE_ETIQUETA}>
              Teléfono / WhatsApp
            </label>
            <input
              type="text"
              value={clienteTelefono}
              onChange={(e) => setClienteTelefono(e.target.value)}
              placeholder="+595 981 000 000"
              className={CLASE_CAMPO}
            />
          </div>
          <div>
            <label className={CLASE_ETIQUETA}>
              Documento / CI / RUC
            </label>
            <input
              type="text"
              value={clienteDocumento}
              onChange={(e) => setClienteDocumento(e.target.value)}
              placeholder="4.123.456"
              className={CLASE_CAMPO}
            />
          </div>
          <div className="sm:col-span-3">
            <label className={CLASE_ETIQUETA}>
              Observaciones
            </label>
            <textarea
              value={clienteObservaciones}
              onChange={(e) => setClienteObservaciones(e.target.value)}
              placeholder="Referencias, dirección, condiciones especiales…"
              rows={2}
              className={CLASE_TEXTAREA}
            />
          </div>
        </div>
      </section>

      {/* === A2. DATOS DEL PEDIDO (segundo, pedido del dueño) (costo + proveedor + tipo + descripción) === */}
      <section className={CLASE_SECCION}>
        <EncabezadoSeccion
          numero="02"
          titulo="Datos del pedido"
          detalle="Base VIZA"
        />

        {/* SUCURSAL DESTINO obligatoria: el vendedor puede ser de una
            sucursal y vender para un cliente de otra; el producto va
            a la sucursal destino elegida acá. */}
        <div className="mb-4">
          <label className={CLASE_ETIQUETA}>
            Sucursal destino * <span className="normal-case text-stone-400">(a dónde va el producto)</span>
          </label>
          <select
            value={sucursalDestino}
            onChange={(e) => setSucursalDestino(e.target.value)}
            className={CLASE_SELECT}
            required
          >
            <option value="">Elegir sucursal destino…</option>
            {SUCURSALES_HISTORIAL.map((sucursal) => (
              <option key={sucursal} value={sucursal}>
                {sucursal}
              </option>
            ))}
          </select>
        </div>

        {/* PROVEEDOR + GRUPO + TIPO — ESTIRADOS DE LA BASE (v8) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <div>
            <label className={CLASE_ETIQUETA}>
              Proveedor * <span className="normal-case text-stone-400">(de la BASE)</span>
            </label>
            <select
              value={proveedor}
              onChange={(e) => setProveedor(e.target.value)}
              className={CLASE_SELECT}
              disabled={proveedores.length === 0}
            >
              <option value="">
                {proveedores.length === 0 ? "Sin proveedores en la BASE" : "Elegir proveedor…"}
              </option>
              {proveedores.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={CLASE_ETIQUETA}>
              Grupo * <span className="normal-case text-stone-400">(de la BASE)</span>
            </label>
            <select
              value={grupo}
              onChange={(e) => setGrupo(e.target.value)}
              className={CLASE_SELECT}
              disabled={gruposDelProveedor.length === 0}
            >
              <option value="">
                {proveedor
                  ? gruposDelProveedor.length === 0
                    ? "Sin grupos para este proveedor"
                    : "Elegir grupo…"
                  : "Primero el proveedor"}
              </option>
              {gruposDelProveedor.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={CLASE_ETIQUETA}>
              Tipo de producto <span className="normal-case text-stone-400">(opcional)</span>
            </label>
            <select
              value={tipoProducto}
              onChange={(e) => setTipoProducto(e.target.value)}
              className={CLASE_SELECT}
            >
              <option value="">
                {proveedor
                  ? tiposDelProveedor.length === 0
                    ? "Sin tipos para este proveedor — CREAR NUEVO"
                    : "Elegir tipo…"
                  : "Primero el proveedor"}
              </option>
              {/* Task 113 v6: los tipos CREADOS por los usuarios salen con
                  (nuevo) — no están catalogados en la BASE todavía. */}
              {tiposDelProveedor.map((t) => (
                <option key={t} value={t}>
                  {catalogo.tiposExtra.includes(t) ? `${t} (nuevo)` : t}
                </option>
              ))}
            </select>
            {/* CREAR TIPO (Task 113 v6, pedido del dueño: "quiero que
                tenga opción de crear tanbien si es que no temos cadastrado
                este tipo de producto"). */}
            <button
              type="button"
              onClick={() => {
                setNuevoTipoStr("");
                setModalCrearTipo(true);
              }}
              className="mt-2 text-[11px] font-extrabold uppercase tracking-[0.06em] flex items-center gap-1 transition-colors hover:brightness-110"
              style={{ color: AZUL }}
              title="Crear un tipo de producto nuevo si no está en la lista"
            >
              <Plus className="h-3.5 w-3.5" />
              CREAR NUEVO TIPO
            </button>
          </div>
        </div>

        {/* ÍTEMS DEL PEDIDO: varios ítems del MISMO proveedor, cada uno
            con descripción, cantidad y costo unitario. La moneda es una
            sola para todos y el plan calcula sobre el COSTO TOTAL. */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className={`${CLASE_ETIQUETA} flex items-center gap-1 !mb-0`}>
              <Tag className="h-3 w-3" />
              Ítems del pedido *
              <span className="normal-case text-stone-400">
                (mismo proveedor · {items.length} {items.length === 1 ? "ítem" : "ítems"})
              </span>
            </label>
            {/* Toggle de moneda de TODOS los ítems: US$ / Gs */}
            <div className="flex rounded-[9px] overflow-hidden border border-[#d7d2c7] shrink-0 shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)]">
              <button
                type="button"
                onClick={() => setModoCosto("usd")}
                className="h-9 px-3.5 text-xs font-extrabold flex items-center gap-1.5 transition-colors"
                style={
                  modoCosto === "usd"
                    ? { backgroundColor: AZUL_OSCURO, color: "#fff", boxShadow: "inset 0 -3px 0 #d9b86b" }
                    : { backgroundColor: "#fff", color: AZUL }
                }
                title="Costos en Dólares (se convierten con la tasa activa de la Base)"
              >
                <DollarSign className="h-3.5 w-3.5" />
                US$
              </button>
              <button
                type="button"
                onClick={() => setModoCosto("gs")}
                className="h-9 px-3.5 text-xs font-extrabold flex items-center gap-1.5 transition-colors border-l border-[#d7d2c7]"
                style={
                  modoCosto === "gs"
                    ? { backgroundColor: AZUL_OSCURO, color: "#fff", boxShadow: "inset 0 -3px 0 #d9b86b" }
                    : { backgroundColor: "#fff", color: AZUL }
                }
                title="Costos directos en Guaraníes"
              >
                <Coins className="h-3.5 w-3.5" />
                GS
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {items.map((it, idx) => {
              const costoUnit = parseCosto(it.costoStr) || 0;
              const subtotal = it.cantidad * costoUnit;
              return (
                <div
                  key={idx}
                  className="rounded-[12px] border border-[#ded9ce] bg-[#fbfaf7] p-3 shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-[28px_1fr_84px_190px_auto] gap-2.5 items-end">
                    <span
                      className="hidden sm:flex h-11 w-7 items-center justify-center rounded-[8px] text-[11px] font-black"
                      style={{ backgroundColor: AZUL_OSCURO, color: "#D9B86B" }}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <label className={CLASE_ETIQUETA}>Descripción *</label>
                      <input
                        type="text"
                        value={it.descripcion}
                        onChange={(e) => setItemDescripcion(idx, e.target.value)}
                        placeholder="Ej: Moto Zanella 110 Z1 Base 2025 roja"
                        className={CLASE_CAMPO}
                      />
                    </div>
                    <div>
                      <label className={CLASE_ETIQUETA}>Cantidad *</label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        step={1}
                        value={it.cantidad}
                        onChange={(e) =>
                          setItemCantidad(idx, Number(e.target.value) || 1)
                        }
                        className={`${CLASE_CAMPO} text-center font-extrabold`}
                      />
                    </div>
                    <div>
                      <label className={CLASE_ETIQUETA}>
                        Costo unitario {modoCosto === "usd" ? "US$" : "Gs"} *
                      </label>
                      <CampoMonto
                        value={it.costoStr}
                        onChange={(v) => setItemCostoStr(idx, v)}
                        placeholder={modoCosto === "usd" ? "Ej: 2.500" : "Ej: 15.000.000"}
                        className={CLASE_CAMPO}
                      />
                    </div>
                    {items.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="h-11 w-10 rounded-[9px] flex items-center justify-center border border-rose-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                        title={`Quitar el ítem ${idx + 1}`}
                        aria-label={`Quitar el ítem ${idx + 1}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : (
                      <span className="hidden sm:block w-10" aria-hidden="true" />
                    )}
                  </div>
                  {subtotal > 0 && (
                    <p className="mt-2 text-right text-[11px] font-bold text-stone-500">
                      Subtotal:{" "}
                      <span style={{ color: AZUL_OSCURO }}>
                        {it.cantidad} ×{" "}
                        {modoCosto === "usd"
                          ? `US$ ${costoUnit.toLocaleString("es-PY")}`
                          : formatPYG(costoUnit)}{" "}
                        ={" "}
                        {modoCosto === "usd"
                          ? `US$ ${subtotal.toLocaleString("es-PY")}`
                          : formatPYG(subtotal)}
                      </span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addItem}
            disabled={items.length >= 20}
            className="mt-2.5 w-full h-11 rounded-[9px] border-2 border-dashed font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors hover:bg-[#fbfaf7] disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ borderColor: DORADO, color: AZUL_OSCURO }}
            title="Agregar otro ítem del mismo proveedor"
          >
            <Plus className="h-4 w-4" />
            AGREGAR ÍTEM
          </button>

          {/* COSTO TOTAL del pedido (suma de los ítems) */}
          <div
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] px-4 py-3"
            style={{
              background: `linear-gradient(90deg, ${AZUL_OSCURO} 0%, ${AZUL} 100%)`,
              boxShadow: "inset 0 -3px 0 #d9b86b",
            }}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-white">
              Costo total del pedido
              <span className="ml-2 font-bold normal-case tracking-normal text-white/60">
                {items.length} {items.length === 1 ? "ítem" : "ítems"} · mismo proveedor
              </span>
            </span>
            <span className="text-right">
              <span className="block text-base font-black text-white leading-none">
                {modoCosto === "usd"
                  ? `US$ ${costoTotalItems.toLocaleString("es-PY")}`
                  : formatPYG(costoTotalItems)}
              </span>
              {modoCosto === "usd" && costoTotalItems > 0 && (
                <span className="block text-[10px] font-semibold mt-1" style={{ color: "#D9B86B" }}>
                  = {formatPYG(costoTotalItems * cambioUS)} (cambio activo: US$ 1 = Gs{" "}
                  {cambioUS.toLocaleString("es-PY")})
                </span>
              )}
            </span>
          </div>
        </div>
      </section>

      {/* === B. TIPO DE PLAN — TODOS los planes de VIZA (v2, pedido del dueño) === */}
      <section className={CLASE_SECCION}>
        <EncabezadoSeccion numero="03" titulo="Tipo de plan" detalle="Condiciones VIZA" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {PLANES_PRINCIPALES.map(botonPlanPrincipal)}
        </div>

        {/* Parámetros del plan elegido */}
        <div
          className={
            plan === "contado" || plan === "mayorista"
              ? "hidden"
              : "mt-4 space-y-3 rounded-[12px] border border-[#e3ded2] bg-[#fbfaf7] p-4"
          }
        >
          {(plan === "cuotas_con_entrega" || plan === "cuotas_sin_entrega") && (
            <div className="space-y-4">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] mb-1.5">
                  Modalidad de cuotas
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  {botonModalidadCuotas("cuotas_con_entrega", "Con entrega")}
                  {botonModalidadCuotas("cuotas_sin_entrega", "Sin entrega")}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] whitespace-nowrap">
                  Cantidad:
                </label>
                <select
                  value={cuotas}
                  onChange={(e) => setCuotas(Number(e.target.value))}
                  className={CLASE_CAMPO_AUTO}
                >
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "cuota" : "cuotas"}
                    </option>
                  ))}
                </select>
              </div>
              {plan === "cuotas_con_entrega" && (
                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] whitespace-nowrap flex items-center gap-1">
                    <Landmark className="h-3 w-3" />
                    Entrega (Gs):
                  </label>
                  <CampoMonto
                    value={entregaStr}
                    onChange={setEntregaStr}
                    placeholder="0 = la 1ª cuota"
                    className={`w-40 ${CLASE_CAMPO_AUTO}`}
                  />
                </div>
              )}
              {plan === "cuotas_sin_entrega" && (
                <>
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] whitespace-nowrap flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      Inicio de pago:
                    </label>
                    <input
                      type="date"
                      value={fechaInicioPago}
                      min={hoy}
                      onChange={(e) => setFechaInicioPago(e.target.value)}
                      className={CLASE_CAMPO_AUTO}
                    />
                  </div>
                  {plan === "cuotas_sin_entrega" && (
                    <p
                      className="text-[11px] font-semibold leading-snug basis-full"
                      style={{ color: AZUL }}
                    >
                      {diasSinEntrega !== null && diasSinEntrega >= 0 && diasSinEntrega <= 60
                        ? `Elegiste ${diasSinEntrega} días → ${diasSinEntrega <= 30 ? "sin recargo" : "recargo 3%"}.`
                        : ""}
                    </p>
                  )}
                </>
              )}
              {plan === "cuotas_con_entrega" &&
                entregaConEntrega > 0 &&
                resultado && (
                  <p
                    className="text-[11px] font-semibold leading-snug basis-full"
                    style={{ color: AZUL }}
                  >
                    Entrega de {formatPYG(entregaConEntrega)} +{" "}
                    {Math.max(1, cuotas - 1)}{" "}
                    {Math.max(1, cuotas - 1) === 1 ? "cuota" : "cuotas"} de{" "}
                    {formatPYG(resultado.cuotaValor)}.
                  </p>
                )}
              </div>
            </div>
          )}

          {plan === "safra" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] whitespace-nowrap flex items-center gap-1">
                    <Landmark className="h-3 w-3" />
                    Entrada / pago inicial (Gs):
                  </label>
                  <CampoMonto
                    value={safraEntradaStr}
                    onChange={setSafraEntradaStr}
                    placeholder="0 = sin entrada"
                    className={`w-36 ${CLASE_CAMPO_AUTO}`}
                  />
                </div>
                {resultado && resultado.valorContado > 0 && (
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    <strong>Entrada actual:</strong> {formatPYG(safraEntrada)} (
                    {((safraEntrada / resultado.valorContado) * 100).toFixed(1)}% del
                    total al contado)
                  </p>
                )}
              </div>

              {/* REFUERZOS / PAGOS EXTRA — igual que el plan SAFRA del panel:
                  cada refuerzo tiene su FECHA de pago (no un número de meses). */}
              <div className="rounded-[12px] border border-[#ded9ce] bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#f7f4ec] border-b border-[#e3ded2]">
                  <p
                    className="text-[11px] font-bold uppercase tracking-wide flex items-center gap-1.5"
                    style={{ color: AZUL }}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    REFUERZOS / PAGOS EXTRA ({safraFechas.length})
                  </p>
                  <div className="flex items-center gap-2">
                    {safraFechas.length === 0 && (
                      <button
                        onClick={() => setSafraFechas(generarFechasRefuerzos(6, hoy))}
                        className="h-9 px-3 rounded-[8px] font-extrabold text-[11px] flex items-center gap-1.5 border border-[#d7d2c7] bg-white text-stone-600 hover:border-[#155789] hover:text-[#155789] transition-colors"
                      >
                        <RefreshCw className="h-3 w-3" />
                        GENERAR 6 MENSUALES
                      </button>
                    )}
                    <button
                      onClick={addSafraRefuerzo}
                      disabled={safraFechas.length >= MAX_MESES_SAFRA}
                      className="h-9 px-3 rounded-[8px] font-extrabold text-[11px] flex items-center gap-1.5 border transition-colors hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{
                        backgroundColor: DORADO_CLARO,
                        color: AZUL_OSCURO,
                        borderColor: DORADO,
                      }}
                    >
                      <Plus className="h-3 w-3" />
                      AGREGAR REFUERZO
                    </button>
                  </div>
                </div>
                <p className="px-3 pt-2 text-[11px] text-stone-500 leading-relaxed">
                  El Plan Safra dura <b>{MAX_MESES_SAFRA} meses</b>. Empieza el{" "}
                  <b>{fechaCorta(hoy)}</b> y el último día de pago es el{" "}
                  <b>{fechaCorta(sumarMesesISO(hoy, MAX_MESES_SAFRA))}</b>. Cargá
                  las fechas de pago hasta ese día.
                </p>
                {safraFechas.length === 0 ? (
                  <p className="px-3 py-3 text-sm font-medium text-stone-500">
                    No hay refuerzos cargados. Usá AGREGAR REFUERZO.
                  </p>
                ) : (
                  <ul className="divide-y divide-stone-100 mt-1">
                    {safraFechas.map((fechaRefuerzo, i) => {
                      const fuera = refuerzoFueraDePlazo(hoy, fechaRefuerzo);
                      return (
                        <li
                          key={i}
                          className="flex items-end justify-between gap-3 px-3 py-2"
                        >
                          <label className="block min-w-0">
                            <span className="block text-[10px] font-semibold text-stone-400 uppercase tracking-wide mb-1">
                              Fecha de pago
                            </span>
                            <input
                              type="date"
                              value={fechaRefuerzo}
                              min={hoy}
                              onChange={(e) => setFechaRefuerzo(i, e.target.value)}
                              className={`h-11 px-3 rounded-[9px] border text-sm font-semibold outline-none ${
                                fuera
                                  ? "border-red-300 bg-red-50 text-red-700"
                                  : "border-stone-300 bg-white focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                              }`}
                            />
                            {fuera && (
                              <span className="block mt-1 text-[11px] font-bold text-red-600">
                                Fuera de los {MAX_MESES_SAFRA} meses
                              </span>
                            )}
                          </label>
                          <button
                            onClick={() => removeSafraRefuerzo(i)}
                            title="Eliminar refuerzo"
                            className="mb-0.5 h-9 w-9 rounded-lg flex items-center justify-center text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="px-3 pb-3 text-[11px] text-stone-400 mt-2 leading-relaxed">
                  El sistema calcula automáticamente los intereses sobre el saldo
                  restante en cada pago.
                </p>
              </div>
            </div>
          )}

          {plan === "cheque" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#746c5e] whitespace-nowrap">
                    Cantidad de cheques:
                  </label>
                  <select
                    value={chequesCantidad}
                    onChange={(e) => setChequesCantidad(Number(e.target.value))}
                    className={CLASE_CAMPO_AUTO}
                  >
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? "cheque" : "cheques"}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={handleGenerarFechasCheques}
                  className="h-11 px-4 rounded-[9px] font-extrabold text-xs flex items-center gap-1.5 border transition-colors hover:brightness-105"
                  style={{ backgroundColor: DORADO_CLARO, color: AZUL_OSCURO, borderColor: DORADO }}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  GENERAR FECHAS
                </button>
              </div>
              {chequesFechas.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {chequesFechas.map((f, i) => {
                    const d = diasDesdeEmision(f, hoy);
                    const fuera = d === null || d < 0 || d > 180;
                    return (
                      <div key={i} className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-stone-500 w-14">
                          Cheque {i + 1}:
                        </span>
                        <input
                          type="date"
                          value={f}
                          min={hoy}
                          max={fechaMaximaCheque}
                          onChange={(e) => setFechaCheque(i, e.target.value)}
                          className={`h-10 px-2.5 rounded-[8px] border bg-[#fbfaf7] text-xs font-semibold outline-none w-full ${
                            fuera ? "border-rose-400" : "border-stone-200 focus:border-amber-400"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* === C. RESULTADO (solo cálculo en pantalla, como pidió el dueño) === */}
      <section className={CLASE_SECCION} style={{ borderColor: "rgba(217,184,107,0.85)" }}>
        <EncabezadoSeccion
          numero="04"
          titulo="Resultado"
          detalle={NOMBRE_PLAN[plan]}
          accion={
            <button
              onClick={handleLimpiar}
              className="h-8 px-3 rounded-[8px] border border-[#d7d2c7] bg-white text-[11px] font-bold text-stone-600 hover:border-rose-300 hover:text-rose-600 transition-colors flex items-center gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar
            </button>
          }
        />

        {resultadoOk ? (
          <div className="space-y-4">
            {/* Número grande del plan elegido */}
            <div
              className="rounded-[13px] border px-5 py-5 sm:px-6"
              style={{
                backgroundColor: AZUL_OSCURO,
                borderColor: "rgba(217,184,107,0.75)",
                boxShadow: "inset 0 -3px 0 #d9b86b",
              }}
            >
              <p
                className="text-[10px] font-extrabold uppercase tracking-[0.18em] mb-1.5"
                style={{ color: DORADO_CLARO }}
              >
                {plan === "contado" && "VALOR AL CONTADO"}
                {plan === "cuotas_con_entrega" && (
                  <>VALOR DE CADA CUOTA ({resultadoOk.cuotas} {resultadoOk.cuotas === 1 ? "CUOTA" : "CUOTAS"})</>
                )}
                {plan === "cuotas_sin_entrega" && (
                  <>
                    VALOR DE CADA CUOTA ({resultadoOk.cuotas}{" "}
                    {resultadoOk.cuotas === 1 ? "CUOTA" : "CUOTAS"}) — SIN ENTREGA
                    {resultadoOk.recargoSinEntregaPct > 0 ? " (+3%)" : ""}
                  </>
                )}
                {plan === "mayorista" && "TOTAL MAYORISTA (VALOR TÉCNICO)"}
                {plan === "safra" && "RESULTADO DEL PLAN SAFRA"}
                {plan === "cheque" && (
                  <>VALOR DE CADA CHEQUE ({resultadoOk.cheques.length})</>
                )}
              </p>
              <p className="text-4xl sm:text-[42px] leading-none font-extrabold tracking-tight text-white tabular-nums">
                {formatPYG(
                  plan === "contado"
                    ? resultadoOk.valorContado
                    : plan === "cuotas_con_entrega" || plan === "cuotas_sin_entrega"
                      ? resultadoOk.cuotaValor
                      : plan === "mayorista"
                        ? resultadoOk.valorTecnico
                        : plan === "cheque"
                          ? resultadoOk.cheques[0]?.valor || 0
                          : resultadoOk.total
                )}
              </p>
              {(plan === "cuotas_con_entrega" || plan === "cuotas_sin_entrega") && (
                <p className="text-sm font-semibold mt-3 text-sky-100/90">
                  Total del plan: {formatPYG(resultadoOk.total)}{" "}
                  {plan === "cuotas_con_entrega" && resultadoOk.entrega > 0 ? (
                    <>
                      (Entrega {formatPYG(resultadoOk.entrega)} +{" "}
                      {Math.max(1, resultadoOk.cuotas - 1)}{" "}
                      {Math.max(1, resultadoOk.cuotas - 1) === 1 ? "cuota" : "cuotas"} de{" "}
                      {formatPYG(resultadoOk.cuotaValor)})
                    </>
                  ) : (
                    <>
                      ({resultadoOk.cuotas} × {formatPYG(resultadoOk.cuotaValor)})
                    </>
                  )}
                </p>
              )}
              {plan === "cuotas_sin_entrega" && fechaInicioPago && (
                <p className="text-sm font-semibold mt-1.5 text-sky-100/90">
                  1ª cuota: {fechaCorta(fechaInicioPago)} ·{" "}
                  {resultadoOk.recargoSinEntregaPct > 0
                    ? "recargo 3% (31-60 días)"
                    : "sin recargo (0-30 días)"}
                </p>
              )}
              {plan === "safra" && (
                <p className="text-sm font-semibold mt-3 text-sky-100/90">
                  Intereses totales: {formatPYG(resultadoOk.totalIntereses)}
                  {safraEntrada > 0 && <> · Entrada: {formatPYG(safraEntrada)}</>} ·{" "}
                  {resultadoOk.cuotas} refuerzo{resultadoOk.cuotas === 1 ? "" : "s"}
                </p>
              )}
              {plan === "cheque" && (
                <p className="text-sm font-semibold mt-3 text-sky-100/90">
                  Total a pagar: {formatPYG(resultadoOk.total)} ({resultadoOk.cheques.length} ×{" "}
                  {formatPYG(resultadoOk.cheques[0]?.valor || 0)})
                </p>
              )}
            </div>

            {/* RESULTADO DEL PLAN SAFRA — MISMO formato del panel:
                filas con círculo del mes, CONCEPTO, FECHA y valor; el
                último es el PAGO FINAL (con los intereses incluidos) y
                abajo el TOTAL DEL PLAN. */}
            {plan === "safra" &&
              resultadoOk.cronograma.filter(
                (f) => f.pago > 0 || f.pagoMostrado > 0
              ).length > 0 && (
                <div className="space-y-2 mb-4">
                  {resultadoOk.cronograma
                    .filter((f) => f.pago > 0 || f.pagoMostrado > 0)
                    .map((f, i, arr) => {
                      const esEntrada = f.mes === 0;
                      const esPagoFinal = i === arr.length - 1 && !esEntrada;
                      const valor =
                        f.pagoMostrado > 0 ? f.pagoMostrado : f.pago;
                      return (
                        <div
                          key={i}
                          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-[10px] border ${
                            esEntrada
                              ? "bg-emerald-50/70 border-emerald-200"
                              : esPagoFinal
                                ? "bg-[#faf6ed] border-[#d9b86b]"
                                : "bg-white border-[#e3ded2]"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`h-8 w-8 rounded-[8px] flex items-center justify-center text-xs font-extrabold shrink-0 ${
                                esEntrada
                                  ? "bg-emerald-500 text-white"
                                  : "bg-[#155789] text-white"
                              }`}
                            >
                              {esEntrada ? "0" : f.mes}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-stone-900 truncate">
                                {esPagoFinal ? "PAGO FINAL" : f.concepto}
                              </p>
                              <p className="text-[11px] text-stone-500 tabular-nums">
                                {f.fecha ? fechaCorta(f.fecha) : "-"}
                              </p>
                            </div>
                          </div>
                          <p className="text-sm font-bold text-stone-900 tabular-nums whitespace-nowrap">
                            {formatPYG(valor)}
                          </p>
                        </div>
                      );
                    })}
                  <div
                    className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-[10px] border"
                    style={{
                      backgroundColor: AZUL_OSCURO,
                      borderColor: "rgba(217,184,107,0.75)",
                      boxShadow: "inset 0 -3px 0 #d9b86b",
                    }}
                  >
                    <p
                      className="text-[11px] font-extrabold uppercase tracking-[0.14em]"
                      style={{ color: DORADO_CLARO }}
                    >
                      Total del Plan
                    </p>
                    <p className="text-xl font-extrabold tabular-nums text-white">
                      {formatPYG(resultadoOk.total)}
                    </p>
                  </div>
                </div>
              )}

            {/* Tabla de cheques (misma estructura del plan real) */}
            {plan === "cheque" && resultadoOk.cheques.length > 0 && (
              <div className="rounded-[12px] border border-[#ded9ce] overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#0d3d5e] text-white uppercase text-[10px] tracking-[0.1em]">
                      <th className="text-center px-3 py-2 font-bold">N° CHEQUE</th>
                      <th className="text-center px-3 py-2 font-bold">VENCIMIENTO</th>
                      <th className="text-right px-3 py-2 font-bold">VALOR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {resultadoOk.cheques.map((c) => (
                      <tr key={c.numero} className="hover:bg-stone-50">
                        <td className="px-3 py-2 text-center font-bold text-stone-700">
                          {c.numero}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums text-stone-700">
                          {fechaCorta(c.fecha)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-stone-900">
                          {formatPYG(c.valor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Desglose de lo que el vendedor ingresó (solo sus datos:
                Task 113 v4 — fuera los % / tasas / plazos internos) */}
            <div className="rounded-[12px] border border-[#ded9ce] bg-white divide-y divide-[#ece7dc] text-sm overflow-hidden">
              {fila(
                "Costo total ingresado",
                modoCosto === "usd" ? fmtUS(costo || 0) : formatPYG(costo || 0)
              )}
              {modoCosto === "usd" &&
                fila(
                  "Conversión US$ → Gs",
                  `US$ ${(costo || 0).toLocaleString("es-PY")} × Gs ${resultadoOk.cambioUSUsado.toLocaleString("es-PY")}`
                )}
              {plan === "mayorista"
                ? fila("Costo (Gs)", formatPYG(resultadoOk.costoGs))
                : fila("Costo base (Gs)", formatPYG(resultadoOk.costoProd))}
              {fila("Proveedor", proveedor)}
              {fila(
                "Grupo · Tipo",
                [grupo, tipoProducto].filter(Boolean).join(" · ") || "—"
              )}
              {fila(
                "Cliente",
                clienteNombre + (clienteTelefono ? ` · ${clienteTelefono}` : "")
              )}
              {clienteDocumento && fila("Documento", clienteDocumento)}
              {fila(items.length > 1 ? `Ítems (${items.length})` : "Descripción", (
                <span className="max-w-[60%] truncate inline-block align-bottom" title={descripcionResumen}>
                  {descripcionResumen}
                </span>
              ))}
            </div>

            {/* ── GUARDAR + IMPRIMIR (Task 113 v3/v4, pedidos del dueño) ──
                Guardar → queda GENERADO con número ESPECIAL-XX; después
                el botón IMPRIMIR saca el PDF del presupuesto guardado. */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-[12px] border border-[#ded9ce] bg-[#fbfaf7] px-4 py-3">
              {faltantes.length > 0 && (
                <p className="basis-full text-[11px] font-semibold text-rose-600">
                  Para guardar completá {faltantes.join(", ")}.
                </p>
              )}
              {/* CALCULAR — igual que el plan SAFRA del panel */}
              <button
                onClick={handleCalcular}
                disabled={calculando}
                className="h-11 px-5 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-colors hover:border-[#155789] hover:text-[#155789] disabled:opacity-50 disabled:cursor-not-allowed shrink-0 bg-white"
                style={{ color: AZUL, borderColor: "#cfd8df" }}
                title="Recalcular el plan con los % vigentes (BASE)"
              >
                <Calculator
                  className={`h-4 w-4 ${calculando ? "animate-pulse" : ""}`}
                />
                {calculando ? "CALCULANDO…" : "CALCULAR"}
              </button>
              {ultimoGuardado && (
                <button
                  onClick={() => imprimirPresupuesto(ultimoGuardado.id)}
                  disabled={imprimiendoId === ultimoGuardado.id}
                  className="h-11 px-5 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-colors hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 bg-white"
                  style={{ color: AZUL, borderColor: DORADO }}
                  title={`Imprimir el presupuesto ${ultimoGuardado.numero} que acabás de guardar`}
                >
                  <Printer
                    className={`h-4 w-4 ${imprimiendoId === ultimoGuardado.id ? "animate-pulse" : ""}`}
                  />
                  {imprimiendoId === ultimoGuardado.id
                    ? "PREPARANDO…"
                    : `IMPRIMIR PRESUPUESTO${ultimoGuardado.numero ? ` (${ultimoGuardado.numero})` : ""}`}
                </button>
              )}
              <button
                onClick={guardarPresupuesto}
                disabled={!resultadoOk || guardando}
                className="h-11 px-5 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-colors hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                style={{ backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }}
                title="Guardar este presupuesto en el historial"
              >
                <CheckCircle2 className={`h-4 w-4 ${guardando ? "animate-pulse" : ""}`} />
                {guardando ? "GUARDANDO…" : "GUARDAR PRESUPUESTO"}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-[12px] border border-dashed border-[#cfc8b8] bg-[#fbfaf7] px-5 py-8 text-center">
            <div
              className="h-11 w-11 rounded-[10px] mx-auto mb-3 flex items-center justify-center"
              style={{ backgroundColor: AZUL_OSCURO, boxShadow: "inset 0 -3px 0 #d9b86b" }}
            >
              <Calculator className="h-5 w-5" style={{ color: DORADO_CLARO }} />
            </div>
            {faltantes.length > 0 ? (
              <p className="text-sm font-semibold text-stone-600 max-w-xl mx-auto leading-relaxed">
                Completá{" "}
                <span className="font-extrabold" style={{ color: AZUL_OSCURO }}>
                  {faltantes.join(", ")}
                </span>{" "}
                para ver el plan
              </p>
            ) : (
              <p className="text-sm font-semibold text-stone-600">
                Elegí el tipo de plan para ver el resultado
              </p>
            )}
            <p className="text-xs text-stone-400 mt-1.5">
              El resultado aparece automáticamente al completar los datos
            </p>
          </div>
        )}
      </section>

      {/* ═══ HISTORIAL A PANTALLA COMPLETA ═══
          Área propia y compacta dentro del Plan Pedido Especial. */}
      {historialPantallaCompleta}

      {/* ═══ BASE DE PROVEEDORES A PANTALLA COMPLETA (solo consulta) ═══ */}
      <BaseProveedoresPantallaCompleta
        abierto={proveedoresAbierto}
        onCerrar={() => setProveedoresAbierto(false)}
      />

      {/* ═══ MODAL ID CTR (Task 113 v5, pedido del dueño) ═══
          "para marcar como aprobado quiero que agregue un campo
          obligatorio escrito ID CTR para poner el numero de credito
          que despues el encargado va verificar". El botón APROBAR no
          se habilita hasta que el campo tenga algo escrito. */}
      {modalAprobacion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !aprobandoId && setModalAprobacion(null)}
        >
          <div
            className="bg-white rounded-[14px] shadow-2xl border w-full max-w-sm p-5"
            style={{ borderColor: "rgba(217,184,107,0.85)", boxShadow: "inset 0 3px 0 #d9b86b, 0 24px 48px rgba(7,38,61,0.28)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              className="text-sm font-extrabold uppercase tracking-[0.1em] flex items-center gap-2 mb-1.5"
              style={{ color: AZUL }}
            >
              <CheckCircle2 className="h-4 w-4" />
              MARCAR COMO APROBADO
            </h3>
            <p className="text-xs text-stone-500 mb-4 leading-relaxed">
              Presupuesto{" "}
              <span className="font-bold" style={{ color: AZUL_OSCURO }}>
                {modalAprobacion.numero}
              </span>
              : escribí solo el número del <span className="font-bold text-stone-700">ID CTR</span>,
              sin puntos ni símbolos. El prefijo <span className="font-bold text-stone-700">ID:</span> ya
              viene fijo. Después el encargado de tu sucursal lo verifica en el historial.
            </p>

            <label
              htmlFor="id-ctr-input"
              className={CLASE_ETIQUETA}
            >
              ID CTR (n° de crédito) *
            </label>
            <div className="flex overflow-hidden rounded-[9px] border border-[#d7d2c7] bg-[#fbfaf7] shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)] focus-within:border-[#155789] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#d9b86b]/35">
              <span
                className="flex h-11 shrink-0 items-center border-r border-[#d7d2c7] px-3 font-mono text-sm font-extrabold text-white"
                style={{ backgroundColor: AZUL_OSCURO }}
                aria-hidden="true"
              >
                ID:
              </span>
              <input
                id="id-ctr-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                autoFocus
                value={idCtrStr}
                maxLength={30}
                onChange={(e) => setIdCtrStr(numeroIdCtr(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && idCtrStr && aprobandoId !== modalAprobacion.id) {
                    aprobarPresupuesto(modalAprobacion.id, idCtrStr);
                  }
                }}
                placeholder="123456"
                className="h-11 min-w-0 flex-1 bg-transparent px-3 font-mono text-sm font-bold tracking-wide text-stone-800 outline-none"
              />
            </div>
            <p className="mt-1.5 text-[11px] font-semibold text-stone-500">
              Solo números, sin puntos ni símbolos. Queda guardado como{" "}
              <span className="font-mono font-extrabold" style={{ color: AZUL_OSCURO }}>
                ID:{idCtrStr || "123456"}
              </span>
              .
            </p>

            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => setModalAprobacion(null)}
                disabled={aprobandoId === modalAprobacion.id}
                className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] border border-[#d7d2c7] bg-white text-stone-600 hover:border-[#155789] hover:text-[#155789] transition-colors disabled:opacity-50"
              >
                CANCELAR
              </button>
              <button
                onClick={() => aprobarPresupuesto(modalAprobacion.id, idCtrStr)}
                disabled={!idCtrStr || aprobandoId === modalAprobacion.id}
                className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] flex items-center gap-1.5 border transition-colors hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: "#16a34a",
                  color: "#fff",
                  borderColor: "#16a34a",
                }}
                title="Marcar APROBADO con el ID CTR anotado"
              >
                <CheckCircle2 className={`h-3.5 w-3.5 ${aprobandoId === modalAprobacion.id ? "animate-pulse" : ""}`} />
                {aprobandoId === modalAprobacion.id ? "APROBANDO…" : "APROBAR"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL ORDEN DE COMPRA: observación opcional ═══
          Antes de generar la orden, quien la genera puede cargar una
          observación (opcional) que sale impresa en la orden. */}
      {modalOrden && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !ordenId && setModalOrden(null)}
        >
          <div
            className="bg-white rounded-[14px] shadow-2xl border w-full max-w-md p-5"
            style={{ borderColor: "rgba(217,184,107,0.85)", boxShadow: "inset 0 3px 0 #d9b86b, 0 24px 48px rgba(7,38,61,0.28)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              className="text-sm font-extrabold uppercase tracking-[0.1em] flex items-center gap-2 mb-1.5"
              style={{ color: AZUL }}
            >
              <ShoppingCart className="h-4 w-4" />
              {modalOrden.ordenNumero
                ? `ORDEN DE COMPRA ${modalOrden.ordenNumero}`
                : "GENERAR ORDEN DE COMPRA"}
            </h3>
            <p className="text-xs text-stone-500 mb-4 leading-relaxed">
              Presupuesto{" "}
              <span className="font-bold" style={{ color: AZUL_OSCURO }}>
                {modalOrden.numero}
              </span>
              . Podés cargar una observación (opcional): sale impresa en la
              orden de compra.
            </p>

            <label htmlFor="observacion-orden" className={CLASE_ETIQUETA}>
              Observación (opcional)
            </label>
            <textarea
              id="observacion-orden"
              autoFocus
              value={observacionOrdenStr}
              maxLength={500}
              rows={4}
              onChange={(e) => setObservacionOrdenStr(e.target.value)}
              placeholder="Ej: entregar en sucursal destino, coordinar con el encargado…"
              className="w-full px-3 py-2.5 rounded-[9px] border border-[#d7d2c7] bg-[#fbfaf7] text-sm font-semibold text-stone-800 shadow-[inset_0_1px_2px_rgba(13,61,94,0.03)] focus:border-[#155789] focus:bg-white focus:ring-2 focus:ring-[#d9b86b]/35 outline-none transition-colors resize-none"
            />
            <p className="mt-1.5 text-[11px] font-semibold text-stone-500">
              {observacionOrdenStr.length}/500 · Si la dejás vacía, la orden
              sale sin observación.
            </p>

            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => setModalOrden(null)}
                disabled={ordenId === modalOrden.id}
                className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] border border-[#d7d2c7] bg-white text-stone-600 hover:border-[#155789] hover:text-[#155789] transition-colors disabled:opacity-50"
              >
                CANCELAR
              </button>
              <button
                onClick={() =>
                  generarOrdenCompra(modalOrden.id, observacionOrdenStr)
                }
                disabled={ordenId === modalOrden.id}
                className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] flex items-center gap-1.5 border transition-colors hover:brightness-95 disabled:opacity-40"
                style={{
                  backgroundColor: AZUL_OSCURO,
                  color: "#fff",
                  borderColor: AZUL_OSCURO,
                  boxShadow: "inset 0 -3px 0 #d9b86b",
                }}
              >
                <ShoppingCart className={`h-3.5 w-3.5 ${ordenId === modalOrden.id ? "animate-pulse" : ""}`} />
                {ordenId === modalOrden.id
                  ? "GENERANDO…"
                  : modalOrden.ordenNumero
                    ? "VER ORDEN"
                    : "GENERAR ORDEN"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL CREAR TIPO DE PRODUCTO (Task 113 v6, pedido del dueño) ═══
          "en tipo de producto amigo quiero que tenga opcion de crear
          tanbien si es que no temos cadastrado este tipo de producto".
          El tipo creado queda para TODOS (tabla PedidoEspecialTipo) y se
          calcula con el promedio general de la BASE. */}
      {modalCrearTipo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !creandoTipo && setModalCrearTipo(false)}
        >
          <div
            className="bg-white rounded-[14px] shadow-2xl border w-full max-w-sm p-5"
            style={{ borderColor: "rgba(217,184,107,0.85)", boxShadow: "inset 0 3px 0 #d9b86b, 0 24px 48px rgba(7,38,61,0.28)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              className="text-sm font-extrabold uppercase tracking-[0.1em] flex items-center gap-2 mb-1.5"
              style={{ color: AZUL }}
            >
              <Plus className="h-4 w-4" />
              CREAR TIPO DE PRODUCTO
            </h3>
            <p className="text-xs text-stone-500 mb-4 leading-relaxed">
              Si el tipo no está en la lista, escribilo acá y queda guardado
              para todos. Se calcula con el promedio general de la BASE.
            </p>

            <label
              htmlFor="nuevo-tipo-input"
              className={CLASE_ETIQUETA}
            >
              Nombre del tipo *
            </label>
            <input
              id="nuevo-tipo-input"
              type="text"
              autoFocus
              value={nuevoTipoStr}
              maxLength={80}
              onChange={(e) => setNuevoTipoStr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && nuevoTipoStr.trim() && !creandoTipo) {
                  crearTipoProducto();
                }
              }}
              placeholder="Ej: HELADERAS"
              className={`${CLASE_CAMPO} uppercase`}
            />

            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => setModalCrearTipo(false)}
                disabled={creandoTipo}
                className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] border border-[#d7d2c7] bg-white text-stone-600 hover:border-[#155789] hover:text-[#155789] transition-colors disabled:opacity-50"
              >
                CANCELAR
              </button>
              <button
                onClick={crearTipoProducto}
                disabled={!nuevoTipoStr.trim() || creandoTipo}
                className="h-10 px-4 rounded-[9px] font-extrabold text-[11px] flex items-center gap-1.5 border transition-colors hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: AZUL,
                  color: "#fff",
                  borderColor: AZUL,
                }}
                title="Crear el tipo de producto y elegirlo"
              >
                <Plus className={`h-3.5 w-3.5 ${creandoTipo ? "animate-pulse" : ""}`} />
                {creandoTipo ? "CREANDO…" : "CREAR Y ELEGIR"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
