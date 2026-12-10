"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createUserScopedStorage } from "@/lib/user-scoped-storage";
import { esProductoRegalo } from "@/lib/producto-regalo";

function parseSafra(safra: string | null | undefined): number {
  if (!safra) return 0;
  if (safra === "null" || safra === "NULL") return 0;
  const valorLimpio = safra.replace(/Gs\.?\s*/gi, "").replace(/\./g, "").trim();
  return parseInt(valorLimpio, 10) || 0;
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(dateStr + "T12:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function redondeoComercial(valor: number): number {
  return Math.ceil(valor / 50000) * 50000;
}

// Día de HOY en horario LOCAL, formato "YYYY-MM-DD".
// Nunca usar new Date().toISOString(): eso devuelve UTC y en Paraguay
// (UTC-3) a partir de las 21:00 ya devuelve el día siguiente.
export function hoyLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const PLAZO_MAX_CHEQUE_DIAS = 180;

/** Fecha local YYYY-MM-DD (sin hora) — se usa para guardar cuándo se calculó. */
function fechaHoyYmd(): string {
  return hoyLocalISO();
}

function normalizarTexto(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

/**
 * PLAN CHEQUE: tasa por línea según categoría/nombre del producto.
 * (Solo afecta al plan cheque; no toca la base ni otros planes.)
 *
 * MOTOS                 1,5%
 * AIRES ACONDIONADOS    2%
 * ELECTRODOMESTICOS     2%
 * MUEBLES               2%
 * ELECTROS UTILITARIOS  3%  (electros pequeños)
 * BICICLETAS            3%
 * BOSQUE Y JARDIN       3%
 * INDUSTRIAL            2%
 * INFORMATICA           2%
 * ELECTRONICOS          3%
 */
function tasaPorLinea(p: ChequeProducto): { tipo: string; tasa: number } {
  const cat = normalizarTexto(p.categoria || p.category || "");
  const nom = normalizarTexto(p.name || "");
  const ref = `${cat} ${nom}`.trim();

  // MOTOS 1.5% (por categoría o por marca/nombre)
  const esMoto =
    cat.includes("MOTO") ||
    nom.includes("KENTON") ||
    nom.includes("SUZUKI") ||
    nom.includes("LEOPARD") ||
    nom.includes("YAMAHA") ||
    nom.includes("HONDA") ||
    nom.includes("BAJAJ") ||
    nom.includes("STAR ");
  if (esMoto) return { tipo: "MOTO", tasa: 0.015 };

  if (cat.includes("AIRE") && cat.includes("ACONDICION")) return { tipo: "AIRE ACONDICIONADO", tasa: 0.02 };
  if (cat.includes("ELECTRODOMEST")) return { tipo: "ELECTRODOMESTICO", tasa: 0.02 };
  if (cat.includes("MUEBLE") || cat.includes("MUEBLERIA")) return { tipo: "MUEBLE", tasa: 0.02 };
  // ELECTROS UTILITARIOS (pequeños) antes de ELECTRONICOS genérico
  if ((cat.includes("ELECTRO") && cat.includes("UTILIT")) || cat.includes("UTILITARIO")) {
    return { tipo: "ELECTRO UTILITARIO", tasa: 0.03 };
  }
  if (cat.includes("BICICLETA")) return { tipo: "BICICLETA", tasa: 0.03 };
  if (cat.includes("BOSQUE") || cat.includes("JARDIN")) return { tipo: "BOSQUE Y JARDIN", tasa: 0.03 };
  if (cat.includes("INDUSTRIAL")) return { tipo: "INDUSTRIAL", tasa: 0.02 };
  if (cat.includes("INFORMATICA")) return { tipo: "INFORMATICA", tasa: 0.02 };
  if (cat.includes("ELECTRONIC")) return { tipo: "ELECTRONICO", tasa: 0.03 };

  // Fallbacks por nombre cuando no hay categoría
  if (nom.includes("AIRE") && nom.includes("ACONDICION")) return { tipo: "AIRE ACONDICIONADO", tasa: 0.02 };
  if (nom.includes("BICICLETA")) return { tipo: "BICICLETA", tasa: 0.03 };
  if (nom.includes("MUEBLE")) return { tipo: "MUEBLE", tasa: 0.02 };

  // Fallback seguro
  return { tipo: ref ? "OTROS" : "ELECTRODOMESTICO", tasa: 0.03 };
}

export interface ChequeProducto {
  id: string;
  productId?: string; // compat
  name: string;
  sku: string;
  priceContado: number;
  quantity: number;
  categoria?: string | null;
  category?: string | null;
  safraPct?: number;
  cost?: number;
}

export interface CuotaCheque {
  numero: number;
  fecha: string;
  monto: number;
}

export interface ChequeCalculo {
  tipo: string;
  tasa: number;
  precioContado: number;
  totalContado: number;
  totalCuota: number;
  refuerzo: number;
  totalRefuerzo: number;
  saldoFinanciar: number;
  valorCuota: number;
  cheques: CuotaCheque[];
}

export interface ChequeState {
  clienteNombre: string;
  clienteTelefono: string;
  clienteDireccion: string;
  clienteCi: string;
  productos: ChequeProducto[];
  fechaEmision: string;
  cantidadCheques: number;
  fechasCheques: string[];
  resultado: ChequeCalculo | null;
  errorStock: string | null;
  /** Fecha (YYYY-MM-DD) en que se hizo el ÚLTIMO cálculo exitoso. */
  fechaCalculo: string | null;
  /**
   * true = el vendedor tocó productos/fechas/cantidades DESPUÉS del último
   * cálculo y todavía no volvió a calcular. No bloquea nada (decisión del
   * dueño, 2026-05): solo muestra una advertencia suave y pinta "Calculado el…"
   * en naranja para que el vendedor note que debe recalcular si quiere ver el
   * resultado al día.
   */
  calculoDesactualizado: boolean;
  setCliente: (c: { nombre?: string; telefono?: string; direccion?: string; ci?: string }) => void;
  addProducto: (p: ChequeProducto) => void;
  removeProducto: (productId: string) => void;
  setProductoQuantity: (productId: string, qty: number) => void;
  clearProductos: () => void;
  setFechaEmision: (f: string) => void;
  /** Pone la fecha de emisión en HOY solo si todavía no se calculó nada. */
  sincronizarEmision: () => void;
  setCantidadCheques: (n: number) => void;
  generarCamposFechas: () => void;
  setFechaCheque: (index: number, fecha: string) => void;
  calcular: () => void;
  /** Marca el cálculo como desactualizado (lo usa la pantalla al editar). */
  marcarDesactualizado: () => void;
  reset: () => void;
}

function calcularHelper(state: ChequeState): Partial<ChequeState> {
  const { productos, fechaEmision, cantidadCheques, fechasCheques } = state;
  if (productos.length === 0 || !fechaEmision) {
    return { resultado: null, errorStock: null, fechaCalculo: null, calculoDesactualizado: false };
  }

  // ── REGLA DE STOCK (plan CHEQUE) ──────────────────────────────────────────
  // El plan a CHEQUE es un plan A PLAZO: solo aplica a productos REALES con
  // stock físico disponible en el piso. Los productos REGALO (código 910-...
  // / "TEMPLATE PLAN SAFRA - ..." = el elefante/chapa, que es un CALZADOR de
  // presupuesto) NO tienen stock físico ni son una venta a cheque: son la
  // herramienta del plan SAFRA. Por eso se BLOQUEA calcular un cheque cuando
  // lo único que hay en el carrito es un producto REGALO. Esto vale para
  // CUALQUIER producto REGALO futuro, no solo para el 910-0039-003, porque el
  // REGALO de un plan a largo plazo NUNCA aplica a un plan de cheques.
  const chapaEnCarrito = productos.find(p => esProductoRegalo(p.sku));
  const totalReales = productos.filter(p => !esProductoRegalo(p.sku)).length;
  const soloChapa = !!chapaEnCarrito && totalReales === 0;
  if (soloChapa) {
    return {
      resultado: null,
      errorStock:
        "El plan a CHEQUE es solo para productos con stock físico disponible. " +
        "El producto REGALO (TEMPLATE PLAN SAFRA - CHAPA) no tiene stock y no aplica " +
        "al plan a cheque (es un calzador del plan SAFRA). Cargá un producto real " +
        "con stock para calcular este plan.",
      fechaCalculo: null,
      calculoDesactualizado: false,
    };
  }

  // Tasa por línea (cada categoría con su %), misma lógica de cálculo del plan cheque.
  let totalContado = 0;
  let totalCuota = 0;
  const tipos = new Set<string>();
  for (const p of productos) {
    const lineContado = p.priceContado * p.quantity;
    const { tipo, tasa } = tasaPorLinea(p);
    totalContado += lineContado;
    totalCuota += lineContado * (1 + tasa);
    tipos.add(tipo);
  }

  const totalRefuerzo = 0;
  totalCuota = redondeoComercial(totalCuota);
  const refuerzo = 0;
  const saldoFinanciar = totalCuota;
  const nCheques = Math.max(1, cantidadCheques);
  const valorCuota = redondeoComercial(saldoFinanciar / nCheques);

  const cheques: CuotaCheque[] = [];
  for (let i = 0; i < nCheques; i++) {
    cheques.push({
      numero: i + 1,
      fecha: fechasCheques[i] || addDays(fechaEmision, 30 * (i + 1)),
      monto: valorCuota,
    });
  }

  const tiposArr = [...tipos];
  const tipo = tiposArr.length === 1 ? tiposArr[0] : "MIXTO";
  const tasa = totalContado > 0 ? totalCuota / totalContado - 1 : 0;

  return {
    resultado: {
      tipo,
      tasa,
      precioContado: totalContado,
      totalContado,
      totalCuota,
      refuerzo,
      totalRefuerzo,
      saldoFinanciar,
      valorCuota,
      cheques,
    },
    errorStock: null,
    fechaCalculo: fechaHoyYmd(),
    calculoDesactualizado: false,
  };
}

export const useChequeStore = create<ChequeState>()(
  persist(
    (set) => ({
      clienteNombre: "", clienteTelefono: "", clienteDireccion: "", clienteCi: "",
      productos: [], fechaEmision: "", cantidadCheques: 6, fechasCheques: [],
      resultado: null, errorStock: null, fechaCalculo: null, calculoDesactualizado: false,
      setCliente: (c) => set((s) => ({
        clienteNombre: c.nombre ?? s.clienteNombre, clienteTelefono: c.telefono ?? s.clienteTelefono,
        clienteDireccion: c.direccion ?? s.clienteDireccion, clienteCi: c.ci ?? s.clienteCi,
      })),
      addProducto: (p) => set((s) => {
        const pid = p.id || p.productId || "";
        const producto: ChequeProducto = { ...p, id: pid, productId: pid, categoria: p.categoria ?? p.category ?? null };
        const existe = s.productos.findIndex(x => (x.id || x.productId) === pid);
        let productos: ChequeProducto[];
        if (existe >= 0) { productos = [...s.productos]; productos[existe] = { ...productos[existe], quantity: productos[existe].quantity + producto.quantity, categoria: productos[existe].categoria ?? producto.categoria }; }
        else productos = [...s.productos, producto];
        return { productos, resultado: null, calculoDesactualizado: false };
      }),
      removeProducto: (id) => set((s) => ({ productos: s.productos.filter(p => (p.id || p.productId) !== id), resultado: null, calculoDesactualizado: false })),
      setProductoQuantity: (id, qty) => set((s) => ({ productos: s.productos.map(p => (p.id || p.productId) === id ? { ...p, quantity: Math.max(1, qty) } : p), resultado: null, calculoDesactualizado: false })),
      clearProductos: () => set({ productos: [], resultado: null, errorStock: null, fechaCalculo: null, calculoDesactualizado: false }),
      setFechaEmision: (f) => set({ fechaEmision: f, resultado: null, calculoDesactualizado: false }),
      sincronizarEmision: () => set((s) => {
        // Solo auto-setea HOY si todavía no se calculó ni hay fecha guardada.
        if (s.resultado || s.fechaEmision) return s;
        return { fechaEmision: fechaHoyYmd() };
      }),
      setCantidadCheques: (n) => set({ cantidadCheques: Math.max(1, Math.min(20, n)), resultado: null, calculoDesactualizado: false }),
      generarCamposFechas: () => set((s) => {
        const fechas: string[] = [];
        const base = s.fechaEmision || new Date().toISOString().slice(0, 10);
        for (let i = 1; i <= s.cantidadCheques; i++) fechas.push(addDays(base, 30 * i));
        return { fechasCheques: fechas, resultado: null, calculoDesactualizado: false };
      }),
      setFechaCheque: (index, fecha) => set((s) => {
        const arr = [...s.fechasCheques];
        arr[index] = fecha;
        return { fechasCheques: arr, resultado: null, calculoDesactualizado: false };
      }),
      calcular: () => set((s) => calcularHelper(s)),
      marcarDesactualizado: () => set((s) => s.resultado ? { calculoDesactualizado: true } : s),
      reset: () => set({
        clienteNombre: "", clienteTelefono: "", clienteDireccion: "", clienteCi: "",
        productos: [], fechaEmision: "", cantidadCheques: 6, fechasCheques: [],
        resultado: null, errorStock: null, fechaCalculo: null, calculoDesactualizado: false,
      }),
    }),
    {
      name: "viza-plan-cheque",
      storage: createUserScopedStorage("viza-plan-cheque"),
      // Solo guardamos cliente y configuración, no el resultado
      partialize: (s) => ({
        clienteNombre: s.clienteNombre, clienteTelefono: s.clienteTelefono,
        clienteDireccion: s.clienteDireccion, clienteCi: s.clienteCi,
        productos: s.productos, fechaEmision: s.fechaEmision,
        cantidadCheques: s.cantidadCheques, fechasCheques: s.fechasCheques,
      }),
    }
  )
);

export { parseSafra, addDays, redondeoComercial };