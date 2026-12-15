"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createUserScopedStorage } from "@/lib/user-scoped-storage";
import {
  generarFechasRefuerzos,
  MAX_MESES_SAFRA,
  sumarMesesISO,
  type PlanPedidoEspecial,
} from "@/lib/pedido-especial-calc";

// === PEDIDO ESPECIAL (Task 113, pedido del dueño) ===
// Estado del FORMULARIO del vendedor (lo que escribe: costo, proveedor,
// tipo de producto, descripción, plan). Se guarda PERSISTIDO por usuario
// (mismo patrón que el plan MAYORISTA) para que si el vendedor cambia de
// pestaña (CUOTA → SAFRA → PEDIDO ESPECIAL) no pierda lo que escribió.
//
// Task 113 v2 (todos los planes): `plan` ahora acepta TODOS los planes
// del sistema (contado / cuotas con-sin entrega / mayorista / safra /
// cheque) y se agregan los campos que cada plan necesita:
//   · fechaInicioPago  → CUOTAS SIN ENTREGA (días hasta la 1ª cuota)
//   · safraEntradaStr / safraMeses → SAFRA (entrada opcional + refuerzos)
//   · chequesCantidad / chequesFechas → CHEQUE (fechas editables)
//
// Los % NO viven acá: vienen SIEMPRE de la Base del admin
// (GET /api/pedido-especial/config) — el vendedor no los toca.
// El RESULTADO del cálculo tampoco se persiste: se calcula en vivo con
// los % vigentes de la Base (si el admin cambia un %, la pantalla
// recalcula sola con el valor nuevo).

// Ítem del pedido: varios ítems del MISMO proveedor/grupo/tipo, cada uno
// con su descripción, cantidad y costo unitario (pedido del dueño). El
// costo del plan es la SUMA cantidad × costo de todos los ítems y el %
// de margen sigue siendo uno solo, el de la combinación elegida.
export interface ItemPedidoEspecialForm {
  descripcion: string;
  cantidad: number; // entero >= 1
  costoStr: string; // costo UNITARIO, texto crudo del input
}

export const MAX_ITEMS_PEDIDO_ESPECIAL = 20;

export interface PedidoEspecialState {
  // === Costo (directo, como pidió el dueño) ===
  modoCosto: "usd" | "gs"; // moneda de TODOS los ítems
  items: ItemPedidoEspecialForm[];

  // === Selecciones ===
  proveedor: string; // "" = sin elegir
  grupo: string; // GRUPO de la BASE (categoria) — selector principal
  tipoProducto: string; // "" = sin elegir (TIPO es OPCIONAL)
  sucursalDestino: string; // OBLIGATORIA: sucursal destino del producto

  // === DATOS DEL CLIENTE (v8, pedido del dueño) ===
  clienteNombre: string;
  clienteTelefono: string;
  clienteDocumento: string;
  clienteObservaciones: string;

  // === Tipo de plan (Task 113 v2: TODOS los planes del sistema) ===
  plan: PlanPedidoEspecial;
  cuotas: number; // 1-30 (solo planes de cuotas)

  // === CUOTAS CON ENTREGA ===
  // Entrega inicial OPCIONAL en Gs (texto crudo del input). Vacío o 0 =
  // la 1ª cuota hace de entrega, como siempre. Si se carga un valor, la
  // entrega pasa a ser ese monto y el resto se reparte en las cuotas.
  entregaStr: string;

  // === CUOTAS SIN ENTREGA ===
  // Fecha de inicio de la 1ª cuota (ISO YYYY-MM-DD). 0-30 días = mismo
  // valor que CON ENTREGA; 31-60 días = recargo 3% (misma regla del
  // cotizador). Vacío = sin elegir.
  fechaInicioPago: string;

  // === SAFRA ===
  // Mismo formato del plan SAFRA del panel: entrada opcional + lista de
  // REFUERZOS / PAGOS EXTRA con su FECHA de pago (ISO YYYY-MM-DD).
  // `safraMeses` queda como respaldo (estados viejos): si no hay fechas,
  // se generan refuerzos mensuales desde la emisión.
  safraEntradaStr: string; // texto crudo de la entrada en Gs ("" = 0)
  safraFechas: string[]; // fechas de cada refuerzo (ISO YYYY-MM-DD)
  safraMeses: number; // respaldo: cantidad de refuerzos mensuales

  // === CHEQUE ===
  chequesCantidad: number; // 1-20
  chequesFechas: string[]; // ISO YYYY-MM-DD (generadas a 30 días, editables)

  setModoCosto: (m: "usd" | "gs") => void;
  setItemDescripcion: (index: number, d: string) => void;
  setItemCantidad: (index: number, n: number) => void;
  setItemCostoStr: (index: number, s: string) => void;
  addItem: () => void;
  removeItem: (index: number) => void;
  setProveedor: (p: string) => void;
  setGrupo: (g: string) => void;
  setTipoProducto: (t: string) => void;
  setSucursalDestino: (s: string) => void;
  setClienteNombre: (s: string) => void;
  setClienteTelefono: (s: string) => void;
  setClienteDocumento: (s: string) => void;
  setClienteObservaciones: (s: string) => void;
  setPlan: (p: PlanPedidoEspecial) => void;
  setCuotas: (n: number) => void;
  setEntregaStr: (s: string) => void;
  setFechaInicioPago: (f: string) => void;
  setSafraEntradaStr: (s: string) => void;
  setSafraMeses: (n: number) => void;
  setSafraFechas: (fechas: string[]) => void;
  setFechaRefuerzo: (index: number, fecha: string) => void;
  addSafraRefuerzo: () => void;
  removeSafraRefuerzo: (index: number) => void;
  setChequesCantidad: (n: number) => void;
  setChequesFechas: (fechas: string[]) => void;
  setFechaCheque: (index: number, fecha: string) => void;
  clear: () => void;
}

// Fecha de HOY en ISO local (YYYY-MM-DD): el vendedor está en Paraguay y el
// servidor en UTC — mismas fechas que ve la pantalla (hoyISO del panel).
function hoyLocalISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const itemVacio = (): ItemPedidoEspecialForm => ({
  descripcion: "",
  cantidad: 1,
  costoStr: "",
});

const initial = {
  modoCosto: "usd" as const,
  items: [itemVacio()] as ItemPedidoEspecialForm[],
  proveedor: "",
  grupo: "",
  tipoProducto: "",
  sucursalDestino: "",
  clienteNombre: "",
  clienteTelefono: "",
  clienteDocumento: "",
  clienteObservaciones: "",
  plan: "contado" as PlanPedidoEspecial,
  cuotas: 1,
  entregaStr: "",
  fechaInicioPago: "",
  safraEntradaStr: "",
  // Arranque del SAFRA: 6 refuerzos mensuales desde hoy (el vendedor los
  // edita, agrega o elimina fechas), igual que el plan SAFRA del panel.
  safraFechas: generarFechasRefuerzos(6, hoyLocalISO()),
  safraMeses: 6,
  chequesCantidad: 3,
  chequesFechas: [] as string[],
};

// Campos que se guardan en localStorage (el resto son funciones/derivados)
type PedidoEspecialPersistedState = Pick<
  PedidoEspecialState,
  | "modoCosto"
  | "items"
  | "proveedor"
  | "grupo"
  | "tipoProducto"
  | "sucursalDestino"
  | "clienteNombre"
  | "clienteTelefono"
  | "clienteDocumento"
  | "clienteObservaciones"
  | "plan"
  | "cuotas"
  | "entregaStr"
  | "fechaInicioPago"
  | "safraEntradaStr"
  | "safraFechas"
  | "safraMeses"
  | "chequesCantidad"
  | "chequesFechas"
>;

// Migración v0 → v1 (Task 113 v2): el plan "cuotas" de la versión anterior
// pasa a ser "cuotas_con_entrega" (mismo cálculo) + defaults de los campos
// nuevos, para que el vendedor no pierda lo que tenía escrito.
function migrarV1(persisted: unknown): PedidoEspecialPersistedState {
  const p = { ...initial, ...(persisted as object) } as PedidoEspecialPersistedState;
  if ((p as { plan?: string }).plan === "cuotas") {
    (p as { plan: PlanPedidoEspecial }).plan = "cuotas_con_entrega";
  }
  if (!p.fechaInicioPago) p.fechaInicioPago = "";
  if (typeof p.entregaStr !== "string") p.entregaStr = "";
  if (!p.safraEntradaStr) p.safraEntradaStr = "";
  if (!Number.isFinite(p.safraMeses) || p.safraMeses < 1) p.safraMeses = 6;
  // v3: SAFRA pasa a FECHAS de refuerzo (mismo formato del plan SAFRA del
  // panel). Si el estado viejo no tiene fechas, se genera la lista mensual
  // de 6 refuerzos desde hoy (el vendedor las edita/agrega/elimina).
  if (!Array.isArray(p.safraFechas)) {
    p.safraFechas = generarFechasRefuerzos(p.safraMeses || 6, hoyLocalISO());
  }
  if (!Number.isFinite(p.chequesCantidad) || p.chequesCantidad < 1) p.chequesCantidad = 3;
  if (!Array.isArray(p.chequesFechas)) p.chequesFechas = [];
  // v2: GRUPO + datos del cliente (defaults para no perder nada).
  if (typeof p.grupo !== "string") p.grupo = "";
  if (typeof p.sucursalDestino !== "string") p.sucursalDestino = "";
  if (typeof p.clienteNombre !== "string") p.clienteNombre = "";
  if (typeof p.clienteTelefono !== "string") p.clienteTelefono = "";
  if (typeof p.clienteDocumento !== "string") p.clienteDocumento = "";
  if (typeof p.clienteObservaciones !== "string") p.clienteObservaciones = "";
  // v4: varios ítems del mismo proveedor. El estado viejo guardaba UN
  // costoStr + UNA descripcion: pasa a ser el primer (y único) ítem,
  // sin perder lo que el vendedor tenía escrito.
  const viejo = persisted as { costoStr?: unknown; descripcion?: unknown };
  if (!Array.isArray(p.items) || p.items.length === 0) {
    p.items = [
      {
        descripcion:
          typeof viejo?.descripcion === "string" ? viejo.descripcion : "",
        cantidad: 1,
        costoStr: typeof viejo?.costoStr === "string" ? viejo.costoStr : "",
      },
    ];
  } else {
    p.items = p.items
      .slice(0, MAX_ITEMS_PEDIDO_ESPECIAL)
      .map((it) => ({
        descripcion: String(it?.descripcion || ""),
        cantidad: Math.max(
          1,
          Math.min(999, Math.floor(Number(it?.cantidad) || 1))
        ),
        costoStr: String(it?.costoStr || ""),
      }));
  }
  return p;
}

export const usePedidoEspecialStore = create<PedidoEspecialState>()(
  persist<PedidoEspecialState, [], [], PedidoEspecialPersistedState>(
    (set) => ({
      ...initial,
      setModoCosto: (m) => set({ modoCosto: m }),
      setItemDescripcion: (index, d) =>
        set((state) => ({
          items: state.items.map((it, i) =>
            i === index ? { ...it, descripcion: String(d ?? "") } : it
          ),
        })),
      setItemCantidad: (index, n) =>
        set((state) => ({
          items: state.items.map((it, i) =>
            i === index
              ? {
                  ...it,
                  cantidad: Math.max(
                    1,
                    Math.min(999, Math.floor(Number(n) || 1))
                  ),
                }
              : it
          ),
        })),
      setItemCostoStr: (index, s) =>
        set((state) => ({
          items: state.items.map((it, i) =>
            i === index ? { ...it, costoStr: String(s ?? "") } : it
          ),
        })),
      addItem: () =>
        set((state) =>
          state.items.length >= MAX_ITEMS_PEDIDO_ESPECIAL
            ? state
            : { items: [...state.items, itemVacio()] }
        ),
      removeItem: (index) =>
        set((state) => ({
          // Nunca queda la lista vacía: siempre al menos 1 ítem.
          items:
            state.items.length <= 1
              ? [itemVacio()]
              : state.items.filter((_, i) => i !== index),
        })),
      setProveedor: (p) =>
        // Si cambia el proveedor, el grupo/tipo elegidos pueden no existir
        // en la lista nueva → se limpian para obligar a re-elegir.
        set((state) => ({
          proveedor: p,
          grupo: p === state.proveedor ? state.grupo : "",
          tipoProducto: p === state.proveedor ? state.tipoProducto : "",
        })),
      setGrupo: (g) => set({ grupo: g }),
      setTipoProducto: (t) => set({ tipoProducto: t }),
      setSucursalDestino: (s) => set({ sucursalDestino: String(s ?? "") }),
      setClienteNombre: (s) => set({ clienteNombre: String(s ?? "") }),
      setClienteTelefono: (s) => set({ clienteTelefono: String(s ?? "") }),
      setClienteDocumento: (s) => set({ clienteDocumento: String(s ?? "") }),
      setClienteObservaciones: (s) => set({ clienteObservaciones: String(s ?? "") }),
      setPlan: (p) => set({ plan: p }),
      setCuotas: (n) => set({ cuotas: Math.max(1, Math.min(30, Math.floor(n || 1))) }),
      setEntregaStr: (s) => set({ entregaStr: String(s ?? "") }),
      setFechaInicioPago: (f) => set({ fechaInicioPago: f }),
      setSafraEntradaStr: (s) => set({ safraEntradaStr: s }),
      setSafraMeses: (n) => set({ safraMeses: Math.max(1, Math.min(18, Math.floor(n || 1))) }),
      setSafraFechas: (fechas) =>
        set({
          safraFechas: (Array.isArray(fechas) ? fechas : [])
            .slice(0, MAX_MESES_SAFRA)
            .map((f) => String(f || "").slice(0, 10)),
        }),
      setFechaRefuerzo: (index, fecha) =>
        set((state) => {
          const nuevas = [...state.safraFechas];
          if (index >= 0 && index < nuevas.length) {
            nuevas[index] = String(fecha || "").slice(0, 10);
          }
          return { safraFechas: nuevas };
        }),
      addSafraRefuerzo: () =>
        set((state) => {
          if (state.safraFechas.length >= MAX_MESES_SAFRA) return state;
          const hoy = hoyLocalISO();
          const ultima = state.safraFechas[state.safraFechas.length - 1];
          // La nueva fecha cae un mes después de la última; si la lista está
          // vacía, arranca un mes después de hoy.
          const nueva = sumarMesesISO(ultima || hoy, 1);
          return { safraFechas: [...state.safraFechas, nueva] };
        }),
      removeSafraRefuerzo: (index) =>
        set((state) => ({
          safraFechas: state.safraFechas.filter((_, i) => i !== index),
        })),
      setChequesCantidad: (n) =>
        set({ chequesCantidad: Math.max(1, Math.min(20, Math.floor(n || 1))) }),
      setChequesFechas: (fechas) =>
        set({ chequesFechas: fechas.map((f) => String(f || "").slice(0, 10)) }),
      setFechaCheque: (index, fecha) =>
        set((state) => {
          const nuevas = [...state.chequesFechas];
          if (index >= 0 && index < nuevas.length) nuevas[index] = String(fecha || "").slice(0, 10);
          return { chequesFechas: nuevas };
        }),
      clear: () => set({ ...initial }),
    }),
    {
      name: "viza-pedido-especial",
      storage: createUserScopedStorage<PedidoEspecialPersistedState>(),
      version: 4,
      migrate: migrarV1,
      partialize: (state) => ({
        modoCosto: state.modoCosto,
        items: state.items,
        proveedor: state.proveedor,
        grupo: state.grupo,
        tipoProducto: state.tipoProducto,
        sucursalDestino: state.sucursalDestino,
        clienteNombre: state.clienteNombre,
        clienteTelefono: state.clienteTelefono,
        clienteDocumento: state.clienteDocumento,
        clienteObservaciones: state.clienteObservaciones,
        plan: state.plan,
        cuotas: state.cuotas,
        entregaStr: state.entregaStr,
        fechaInicioPago: state.fechaInicioPago,
        safraEntradaStr: state.safraEntradaStr,
        safraFechas: state.safraFechas,
        safraMeses: state.safraMeses,
        chequesCantidad: state.chequesCantidad,
        chequesFechas: state.chequesFechas,
      }),
    }
  )
);
