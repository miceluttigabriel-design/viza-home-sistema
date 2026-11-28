"use client";

// ═══════════════════════════════════════════════════════════════════
// DETERMINAR COMPRAS — ventana rápida desde LA BASE
//
// Pedido del dueño: un botón DETERMINAR COMPRAS dentro de la Base que,
// sin salir de la lista de productos, muestre SOLO los productos con
// MIN / MAX cargado y STOCK TOTAL por debajo del MIN, agrupados por proveedor.
// Sin MIN determinado, la ventana quedaba vacía a propósito.
//
// AHORA (pedido del dueño): adentro del mismo botón entra el cuadro de
// VENTAS MENSUALES. Cada bajada de stock en NE/KT/LP/STD se registra como
// venta; CENTRAL y STOCK TOTAL NO cuentan. El mes arranca en cero el día 1
// y el historial por sucursal queda guardado para los meses anteriores.
// También va el RANKING de productos más vendidos para ayudar a comprar.
//
// La necesidad de compra NO se duplica: sigue siendo el MISMO motor
// (POST /api/stock/compra?ia=0&soloMinMax=1). Las ventas se leen de
// GET /api/stock/ventas-mensuales. NUNCA cambian el criterio MIN/MAX.
// El sistema recomienda, NUNCA genera órdenes de compra.
// ═══════════════════════════════════════════════════════════════════

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Download,
  History,
  Loader2,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingUp,
  X,
} from "lucide-react";
import type {
  FilaCompra,
  PlanCompra,
  PrioridadCompra,
  ReglaCompra,
} from "@/lib/encargado-compra";
import type * as XLSX from "xlsx";
import {
  etiquetaMes,
  SUCURSALES_VENTA,
  type DatosVentasMensuales,
} from "@/lib/venta-mensual-types";

const AZUL = "#0d3d5e";
const CIAN = "#0e7490";
const DORADO = "#D9B86B";

type Tab = "compra" | "ventas";

interface DeterminarComprasProps {
  open: boolean;
  onClose: () => void;
}

function fmtNum(n: number): string {
  return Math.round(Number(n) || 0).toLocaleString("es-PY");
}

function fmtFecha(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-PY", {
    timeZone: "America/Asuncion",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const CORTO_SUCURSAL: Record<string, string> = {
  "NUEVA ESPERANZA": "NE",
  KATUETE: "KT",
  "LA PALOMA": "LP",
  "SALTOS DEL GUAIRA": "STD",
};

function sucursalCorta(s: string): string {
  return CORTO_SUCURSAL[s] ?? String(s || "").slice(0, 3).toUpperCase();
}

function aplicarAnchos(hoja: XLSX.WorkSheet, anchos: number[]): void {
  hoja["!cols"] = anchos.map((wch) => ({ wch }));
}

function BadgeRegla({ regla }: { regla: ReglaCompra }) {
  const estilos =
    regla === "MINMAX"
      ? "bg-amber-50 text-amber-700 ring-amber-200"
      : regla === "IDEAL"
        ? "bg-cyan-50 text-cyan-700 ring-cyan-200"
        : "bg-stone-100 text-stone-600 ring-stone-200";
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[8px] font-black ring-1 ${estilos}`}
    >
      {regla === "MINMAX" ? "MIN/MAX" : regla}
    </span>
  );
}

function BadgePrioridad({ p }: { p: PrioridadCompra }) {
  const estilos =
    p === "ALTA"
      ? "bg-red-50 text-red-700 ring-red-200"
      : p === "MEDIA"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : "bg-stone-100 text-stone-600 ring-stone-200";
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[8px] font-black ring-1 ${estilos}`}
    >
      {p}
    </span>
  );
}

interface GrupoCompra {
  proveedor: string;
  filas: FilaCompra[];
  unidades: number;
}

export function DeterminarCompras({ open, onClose }: DeterminarComprasProps) {
  const [tab, setTab] = useState<Tab>("compra");
  const [plan, setPlan] = useState<PlanCompra | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [proveedorFiltro, setProveedorFiltro] = useState("");

  const [ventas, setVentas] = useState<DatosVentasMensuales | null>(null);
  const [cargandoVentas, setCargandoVentas] = useState(false);
  const [errorVentas, setErrorVentas] = useState<string | null>(null);
  const [mesVentas, setMesVentas] = useState("");
  const [busquedaVentas, setBusquedaVentas] = useState("");
  const cargoInicial = useRef(false);

  const analizar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      // ?soloMinMax=1: la necesidad de compra NO mezcla etiquetas, códigos,
      // ideales ni ventas. Solo productos con MIN cargado en LA BASE.
      const res = await fetch("/api/stock/compra?ia=0&soloMinMax=1", {
        method: "POST",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Error HTTP ${res.status}`);
      }
      setPlan((data?.plan ?? null) as PlanCompra | null);
    } catch (e) {
      setPlan(null);
      setError(
        (e as Error).message ||
          "No se pudo determinar la necesidad de compra."
      );
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarVentas = useCallback(async (mes?: string) => {
    setCargandoVentas(true);
    setErrorVentas(null);
    try {
      const url = mes
        ? `/api/stock/ventas-mensuales?mes=${encodeURIComponent(mes)}`
        : "/api/stock/ventas-mensuales";
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Error HTTP ${res.status}`);
      }
      const datos = data as DatosVentasMensuales;
      setVentas(datos);
      setMesVentas(String(datos.mes || ""));
    } catch (e) {
      setVentas(null);
      setErrorVentas(
        (e as Error).message || "No se pudieron leer las ventas del mes."
      );
    } finally {
      setCargandoVentas(false);
    }
  }, []);

  const recargarTodo = useCallback(async () => {
    await Promise.all([analizar(), cargarVentas(mesVentas || undefined)]);
  }, [analizar, cargarVentas, mesVentas]);

  // Cada apertura pide el cálculo actual + las ventas del mes.
  // Los filtros arrancan limpios porque admin-panel desmonta el modal
  // al cerrarlo; no hace falta resets dentro del effect.
  useEffect(() => {
    if (!open || cargoInicial.current) return;
    cargoInicial.current = true;
    queueMicrotask(() => {
      void analizar();
      void cargarVentas();
    });
  }, [open, analizar, cargarVentas]);

  const filasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (plan?.filas ?? []).filter((f) => {
      if (proveedorFiltro && f.proveedor !== proveedorFiltro) return false;
      if (!q) return true;
      return [f.sku, f.producto, f.color, f.tipo, f.proveedor, f.marca, f.categoria]
        .map((v) => String(v ?? "").toLowerCase())
        .some((v) => v.includes(q));
    });
  }, [plan, busqueda, proveedorFiltro]);

  const grupos = useMemo<GrupoCompra[]>(() => {
    const mapa = new Map<string, FilaCompra[]>();
    for (const f of filasFiltradas) {
      const p = f.proveedor || "SIN PROVEEDOR";
      if (!mapa.has(p)) mapa.set(p, []);
      mapa.get(p)!.push(f);
    }
    return Array.from(mapa.entries()).map(([proveedor, filas]) => ({
      proveedor,
      filas,
      unidades: filas.reduce((acc, f) => acc + f.compra, 0),
    }));
  }, [filasFiltradas]);

  const rankingFiltrado = useMemo(() => {
    const q = busquedaVentas.trim().toLowerCase();
    return (ventas?.ranking ?? []).filter((v) =>
      !q
        ? true
        : [v.sku, v.producto, v.proveedor, v.tipo, v.color]
            .map((x) => String(x ?? "").toLowerCase())
            .some((x) => x.includes(q))
    );
  }, [ventas, busquedaVentas]);

  const historialFiltrado = useMemo(() => {
    const q = busquedaVentas.trim().toLowerCase();
    return (ventas?.historial ?? []).filter((v) =>
      !q
        ? true
        : [v.sku, v.producto, v.sucursal, v.origen]
            .map((x) => String(x ?? "").toLowerCase())
            .some((x) => x.includes(q))
    );
  }, [ventas, busquedaVentas]);

  const exportarCompra = useCallback(async () => {
    if (filasFiltradas.length === 0) return;
    const XLSXLib = await import("xlsx");
    const hoja = XLSXLib.utils.json_to_sheet(
      filasFiltradas.map((f) => ({
        COD: f.sku,
        PRODUCTO: f.producto,
        COLOR: f.color || "",
        PROVEEDOR: f.proveedor,
        "STOCK TOTAL": f.stockSucursales + f.central,
        MIN: f.stockMin ?? "",
        MAX: f.stockMax ?? "",
        OBJETIVO: f.objetivoRed,
        COMPRAR: f.compra,
        REGLA: f.regla,
        PRIORIDAD: f.prioridad,
      }))
    );
    aplicarAnchos(hoja, [14, 40, 16, 24, 14, 9, 9, 12, 12, 12, 12]);
    const libro = XLSXLib.utils.book_new();
    XLSXLib.utils.book_append_sheet(libro, hoja, "NECESIDAD DE COMPRA");
    const fecha = String(plan?.generadoEn || "").slice(0, 10) || "SIN-FECHA";
    XLSXLib.writeFile(libro, `COMPRAS_${fecha}.xlsx`);
  }, [filasFiltradas, plan?.generadoEn]);

  const exportarVentas = useCallback(async () => {
    if (!ventas) return;
    const XLSXLib = await import("xlsx");
    const libro = XLSXLib.utils.book_new();

    const resumenHoja = XLSXLib.utils.json_to_sheet([
      {
        MES: etiquetaMes(ventas.mes),
        "UNIDADES VENDIDAS": ventas.resumen.unidades,
        PRODUCTOS: ventas.resumen.productos,
        "SUCURSALES CON VENTA": ventas.resumen.sucursales,
        MOVIMIENTOS: ventas.resumen.movimientos,
        "GENERADO EN": fmtFecha(ventas.generadoEn),
        REGLA: "NE / KT / LP / STD. CENTRAL y STOCK TOTAL NO se cuentan.",
      },
    ]);
    aplicarAnchos(resumenHoja, [22, 20, 14, 22, 16, 22, 64]);

    const rankingHoja = XLSXLib.utils.json_to_sheet(
      ventas.ranking.map((v, i) => ({
        PUESTO: i + 1,
        COD: v.sku,
        PRODUCTO: v.producto,
        PROVEEDOR: v.proveedor,
        NE: v.porSucursal["NUEVA ESPERANZA"] ?? 0,
        KT: v.porSucursal["KATUETE"] ?? 0,
        LP: v.porSucursal["LA PALOMA"] ?? 0,
        STD: v.porSucursal["SALTOS DEL GUAIRA"] ?? 0,
        TOTAL_VENDIDO: v.total,
        ULTIMA_VENTA: fmtFecha(v.ultimaVenta || ""),
      }))
    );
    aplicarAnchos(rankingHoja, [9, 14, 40, 24, 8, 8, 8, 9, 16, 22]);

    const historialHoja = XLSXLib.utils.json_to_sheet(
      ventas.historial.map((v) => ({
        FECHA: fmtFecha(v.fecha),
        COD: v.sku,
        PRODUCTO: v.producto,
        SUCURSAL: v.sucursal,
        ANTERIOR: v.anterior,
        ACTUAL: v.actual,
        VENDIDO: v.cantidad,
        ORIGEN: v.origen,
      }))
    );
    aplicarAnchos(historialHoja, [22, 14, 40, 22, 12, 12, 12, 16]);

    XLSXLib.utils.book_append_sheet(libro, resumenHoja, "RESUMEN");
    XLSXLib.utils.book_append_sheet(libro, rankingHoja, "RANKING");
    XLSXLib.utils.book_append_sheet(libro, historialHoja, "HISTORIAL");
    XLSXLib.writeFile(libro, `VENTAS_${ventas.mes}.xlsx`);
  }, [ventas]);

  if (!open) return null;

  const resumen = plan?.resumen;
  const sinCompras = !!plan && plan.filas.length === 0;
  const mesActual = mesVentas || ventas?.mes || "";
  const resumenVentas = ventas?.resumen;

  return (
    <div
      className="fixed inset-0 z-[99980] flex items-center justify-center p-3 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-[1250px] max-h-[94vh] flex flex-col overflow-hidden"
        onClick={(ev) => ev.stopPropagation()}
      >
        {/* ─── Cabecera ─── */}
        <div
          className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 flex-wrap"
          style={{ background: `linear-gradient(135deg, ${CIAN} 0%, #155e75 100%)` }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center"
              style={{
                background: "rgba(217,184,107,0.16)",
                border: "1px solid rgba(217,184,107,0.5)",
              }}
            >
              <ShoppingCart className="h-4 w-4" style={{ color: DORADO }} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-white tracking-tight leading-tight">
                DETERMINAR COMPRAS
              </h2>
              <p className="text-[9px] font-bold uppercase tracking-widest text-cyan-200/90">
                MIN / MAX de LA BASE + ventas del mes por sucursal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (tab === "compra") void exportarCompra();
                else void exportarVentas();
              }}
              disabled={
                tab === "compra"
                  ? filasFiltradas.length === 0
                  : (ventas?.ranking.length ?? 0) === 0
              }
              className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-black tracking-widest flex items-center gap-1.5 disabled:opacity-35 transition-colors"
              title="Exportar a Excel"
            >
              <Download className="h-3.5 w-3.5" />
              EXPORTAR
            </button>
            <button
              onClick={() => void recargarTodo()}
              disabled={cargando || cargandoVentas}
              className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-black tracking-widest flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              title="Recalcular compras y ventas con el stock de ahora"
            >
              {cargando || cargandoVentas ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              RECALCULAR
            </button>
            <button
              onClick={onClose}
              className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              title="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* ─── Pestañas ─── */}
        <div className="px-4 pt-3">
          <div className="inline-flex rounded-xl bg-stone-100 p-1 gap-1">
            <button
              onClick={() => setTab("compra")}
              className={`h-8 px-3 rounded-lg text-[10px] font-black tracking-widest flex items-center gap-1.5 transition-colors ${
                tab === "compra"
                  ? "bg-white text-stone-800 shadow-sm"
                  : "text-stone-500 hover:text-stone-700"
              }`}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              NECESIDAD DE COMPRA
            </button>
            <button
              onClick={() => setTab("ventas")}
              className={`h-8 px-3 rounded-lg text-[10px] font-black tracking-widest flex items-center gap-1.5 transition-colors ${
                tab === "ventas"
                  ? "bg-white text-stone-800 shadow-sm"
                  : "text-stone-500 hover:text-stone-700"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              VENTAS DEL MES
              {resumenVentas && resumenVentas.unidades > 0 && (
                <span className="ml-0.5 rounded-full bg-cyan-100 px-1.5 py-0.5 text-[9px] text-cyan-800 tabular-nums">
                  {fmtNum(resumenVentas.unidades)}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* ─── Cuerpo ─── */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "compra" ? (
            <>
              {error && (
                <div className="rounded-xl p-3 border border-red-200 bg-red-50 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <p className="text-xs font-bold text-red-800">{error}</p>
                </div>
              )}

              {cargando && !plan && (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <Loader2 className="h-9 w-9 animate-spin text-cyan-600" />
                  <p className="text-sm font-bold text-stone-600">
                    Determinando la necesidad de compra…
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Leyendo solo MIN / MAX y STOCK TOTAL de LA BASE.
                  </p>
                </div>
              )}

              {plan && (
                <>
                  {resumen && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {[
                        {
                          label: "CON MIN / MAX",
                          value: resumen.minMaxConfigurados,
                          color: "#b45309",
                        },
                        {
                          label: "BAJO EL MIN",
                          value: resumen.porMinMax,
                          color: "#b45309",
                        },
                        { label: "CÓDIGOS A COMPRAR", value: resumen.productos, color: AZUL },
                        { label: "UNIDADES", value: resumen.unidades, color: AZUL },
                        { label: "PROVEEDORES", value: resumen.proveedores, color: AZUL },
                        {
                          label: "PRIORIDAD ALTA",
                          value: resumen.prioridadAlta,
                          color: resumen.prioridadAlta > 0 ? "#b45309" : "#15803d",
                        },
                      ].map((c) => (
                        <div
                          key={c.label}
                          className="rounded-xl bg-stone-50 border border-stone-200 p-2.5 text-center"
                        >
                          <p className="text-[8px] font-black tracking-widest text-stone-400 uppercase">
                            {c.label}
                          </p>
                          <p
                            className="text-lg font-black tabular-nums"
                            style={{ color: c.color }}
                          >
                            {fmtNum(c.value)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {sinCompras && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                      <p className="text-sm font-black text-emerald-800">
                        Sin necesidad de compra
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        {(resumen?.minMaxConfigurados ?? 0) === 0
                          ? "Cargá MIN y MAX en LA BASE. Sin ese determinante no aparece ningún producto acá."
                          : "Ningún STOCK TOTAL quedó por debajo del MIN cargado en LA BASE."}
                      </p>
                      <button
                        onClick={() => setTab("ventas")}
                        className="mt-2 text-[10px] font-black text-cyan-800 underline underline-offset-2"
                      >
                        Ver ventas del mes para ayudar a decidir
                      </button>
                    </div>
                  )}

                  {plan.filas.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                        <input
                          value={busqueda}
                          onChange={(e) => setBusqueda(e.target.value)}
                          placeholder="Buscar código, producto, tipo, color, proveedor…"
                          className="w-full h-8 pl-8 pr-2 rounded-lg border border-stone-300 text-[11px] focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                        />
                      </div>
                      <select
                        value={proveedorFiltro}
                        onChange={(e) => setProveedorFiltro(e.target.value)}
                        className="h-8 px-2 rounded-lg border border-stone-300 text-[11px] font-semibold text-stone-700 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      >
                        <option value="">TODOS LOS PROVEEDORES</option>
                        {plan.proveedores.map((p) => (
                          <option key={p.proveedor} value={p.proveedor}>
                            {p.proveedor} ({p.productos})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {plan.filas.length > 0 && (
                    <div className="rounded-xl border border-stone-200 overflow-hidden">
                      <div className="overflow-auto max-h-[52vh]">
                        <table className="w-full text-[11px] border-collapse">
                          <thead className="sticky top-0 z-10">
                            <tr style={{ background: "#0f2a3d", color: "#e2e8f0" }}>
                              <th className="px-2 py-1.5 text-left font-black tracking-wide">COD</th>
                              <th className="px-2 py-1.5 text-left font-black tracking-wide">PRODUCTO</th>
                              <th className="px-2 py-1.5 text-left font-black tracking-wide">COLOR</th>
                              <th
                                className="px-2 py-1.5 text-right font-black tracking-wide"
                                title="STOCK CT + STOCK NE + STOCK KT + STOCK LP + STOCK STD"
                              >
                                STOCK TOTAL
                              </th>
                              <th className="px-2 py-1.5 text-right font-black tracking-wide">MIN</th>
                              <th className="px-2 py-1.5 text-right font-black tracking-wide">MAX</th>
                              <th className="px-2 py-1.5 text-right font-black tracking-wide">OBJETIVO</th>
                              <th className="px-2 py-1.5 text-right font-black tracking-wide">COMPRAR</th>
                              <th className="px-2 py-1.5 text-center font-black tracking-wide">REGLA</th>
                              <th className="px-2 py-1.5 text-center font-black tracking-wide">PRIORIDAD</th>
                            </tr>
                          </thead>
                          <tbody>
                            {grupos.map((g) => (
                              <Fragment key={g.proveedor}>
                                <tr>
                                  <td
                                    colSpan={10}
                                    className="px-2 py-1.5 text-[9px] font-black tracking-widest uppercase"
                                    style={{ background: "rgba(217,184,107,0.18)", color: "#6b531f" }}
                                  >
                                    {g.proveedor} · {g.filas.length} código(s) · {fmtNum(g.unidades)} unidad(es)
                                  </td>
                                </tr>
                                {g.filas.map((f) => (
                                  <tr
                                    key={`${g.proveedor}-${f.sku}-${f.color ?? ""}`}
                                    className="border-b border-stone-100 last:border-b-0 hover:bg-cyan-50/50"
                                  >
                                    <td className="px-2 py-1 font-mono font-semibold text-stone-700 whitespace-nowrap">
                                      {f.sku}
                                    </td>
                                    <td className="px-2 py-1 text-stone-800 min-w-[220px]">{f.producto}</td>
                                    <td className="px-2 py-1 text-stone-600 whitespace-nowrap">
                                      {f.color || "—"}
                                    </td>
                                    <td className="px-2 py-1 text-right tabular-nums font-bold text-stone-800">
                                      {fmtNum(f.stockSucursales + f.central)}
                                    </td>
                                    <td className="px-2 py-1 text-right tabular-nums font-bold text-amber-700">
                                      {f.stockMin !== null ? fmtNum(f.stockMin) : "—"}
                                    </td>
                                    <td className="px-2 py-1 text-right tabular-nums font-bold text-amber-700">
                                      {f.stockMax !== null ? fmtNum(f.stockMax) : "—"}
                                    </td>
                                    <td className="px-2 py-1 text-right tabular-nums text-stone-500">
                                      {fmtNum(f.objetivoRed)}
                                    </td>
                                    <td className="px-2 py-1 text-right tabular-nums font-black text-stone-900">
                                      {fmtNum(f.compra)}
                                    </td>
                                    <td className="px-2 py-1 text-center"><BadgeRegla regla={f.regla} /></td>
                                    <td className="px-2 py-1 text-center"><BadgePrioridad p={f.prioridad} /></td>
                                  </tr>
                                ))}
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {filasFiltradas.length === 0 && (
                        <p className="px-3 py-6 text-center text-[11px] text-stone-400">
                          Ningún producto coincide con el filtro.
                        </p>
                      )}
                    </div>
                  )}

                  {plan.alertas.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <div className="flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                        <p className="text-[10px] font-black tracking-widest text-amber-800">AVISOS</p>
                      </div>
                      <ul className="space-y-1">
                        {plan.alertas.slice(0, 4).map((a) => (
                          <li key={a} className="text-[10px] text-amber-800 font-medium leading-snug">
                            • {a}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4" style={{ color: CIAN }} />
                  <div>
                    <p className="text-xs font-black text-stone-800 uppercase tracking-wide">
                      Ventas de {etiquetaMes(mesActual)}
                    </p>
                    <p className="text-[9px] font-semibold text-stone-400 uppercase tracking-widest">
                      corte mensual · arranca en cero cada mes
                    </p>
                  </div>
                </div>
                <select
                  value={mesActual}
                  onChange={(e) => void cargarVentas(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-stone-300 text-[11px] font-semibold text-stone-700 bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                >
                  {(ventas?.mesesDisponibles ?? [mesActual]).map((m) => (
                    <option key={m} value={m}>
                      {etiquetaMes(m)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-2.5 text-[10px] font-semibold text-cyan-900 leading-snug">
                La venta se detecta cuando baja el stock de NUEVA ESPERANZA, KATUETE,
                LA PALOMA o SALTOS DEL GUAIRA. STOCK TOTAL y STOCK CT (CENTRAL) NO
                se cuentan: no son lugares de venta.
              </div>

              {errorVentas && (
                <div className="rounded-xl p-3 border border-red-200 bg-red-50 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <p className="text-xs font-bold text-red-800">{errorVentas}</p>
                </div>
              )}

              {cargandoVentas && !ventas && (
                <div className="flex flex-col items-center justify-center py-14 gap-3">
                  <Loader2 className="h-8 w-8 animate-spin text-cyan-600" />
                  <p className="text-sm font-bold text-stone-600">Leyendo las ventas del mes…</p>
                </div>
              )}

              {ventas && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: "UNIDADES VENDIDAS", value: resumenVentas?.unidades ?? 0, color: CIAN },
                      { label: "PRODUCTOS", value: resumenVentas?.productos ?? 0, color: AZUL },
                      { label: "SUCURSALES", value: resumenVentas?.sucursales ?? 0, color: "#7c3aed" },
                      { label: "MOVIMIENTOS", value: resumenVentas?.movimientos ?? 0, color: "#b45309" },
                    ].map((c) => (
                      <div
                        key={c.label}
                        className="rounded-xl bg-stone-50 border border-stone-200 p-2.5 text-center"
                      >
                        <p className="text-[8px] font-black tracking-widest text-stone-400 uppercase">
                          {c.label}
                        </p>
                        <p className="text-lg font-black tabular-nums" style={{ color: c.color }}>
                          {fmtNum(c.value)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                    <input
                      value={busquedaVentas}
                      onChange={(e) => setBusquedaVentas(e.target.value)}
                      placeholder="Buscar código, producto, proveedor o sucursal…"
                      className="w-full h-8 pl-8 pr-2 rounded-lg border border-stone-300 text-[11px] focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                    />
                  </div>

                  {/* RANKING */}
                  <div className="rounded-xl border border-stone-200 overflow-hidden">
                    <div
                      className="px-3 py-2 flex items-center gap-2"
                      style={{ background: "rgba(217,184,107,0.16)" }}
                    >
                      <TrendingUp className="h-3.5 w-3.5" style={{ color: "#6b531f" }} />
                      <p className="text-[10px] font-black tracking-widest uppercase" style={{ color: "#6b531f" }}>
                        Ranking · productos más vendidos del mes
                      </p>
                    </div>
                    <div className="overflow-auto max-h-[35vh]">
                      <table className="w-full text-[11px] border-collapse">
                        <thead className="sticky top-0 z-10">
                          <tr style={{ background: "#0f2a3d", color: "#e2e8f0" }}>
                            <th className="px-2 py-1.5 text-center font-black w-10">#</th>
                            <th className="px-2 py-1.5 text-left font-black">COD</th>
                            <th className="px-2 py-1.5 text-left font-black">PRODUCTO</th>
                            <th className="px-2 py-1.5 text-left font-black">PROVEEDOR</th>
                            {SUCURSALES_VENTA.map((s) => (
                              <th key={s} className="px-2 py-1.5 text-right font-black" title={s}>
                                {sucursalCorta(s)}
                              </th>
                            ))}
                            <th className="px-2 py-1.5 text-right font-black">TOTAL</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rankingFiltrado.map((v, i) => (
                            <tr
                              key={v.productId}
                              className={`border-b border-stone-100 last:border-b-0 hover:bg-cyan-50/50 ${
                                i === 0
                                  ? "bg-amber-50"
                                  : i === 1
                                    ? "bg-stone-100"
                                    : i === 2
                                      ? "bg-orange-50"
                                      : ""
                              }`}
                            >
                              <td className="px-2 py-1 text-center font-black tabular-nums text-stone-600">
                                {i + 1}
                              </td>
                              <td className="px-2 py-1 font-mono font-semibold text-stone-700 whitespace-nowrap">
                                {v.sku}
                              </td>
                              <td className="px-2 py-1 text-stone-800 min-w-[210px]">{v.producto}</td>
                              <td className="px-2 py-1 text-stone-600 whitespace-nowrap">
                                {v.proveedor}
                              </td>
                              {SUCURSALES_VENTA.map((s) => (
                                <td
                                  key={s}
                                  className="px-2 py-1 text-right tabular-nums text-stone-500"
                                >
                                  {fmtNum(v.porSucursal[s] ?? 0)}
                                </td>
                              ))}
                              <td className="px-2 py-1 text-right tabular-nums font-black text-cyan-800">
                                {fmtNum(v.total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {rankingFiltrado.length === 0 && (
                      <p className="px-3 py-6 text-center text-[11px] text-stone-400">
                        {busquedaVentas
                          ? "Ningún producto coincide con el filtro."
                          : "Todavía no hay ventas registradas este mes."}
                      </p>
                    )}
                  </div>

                  {/* HISTORIAL */}
                  <div className="rounded-xl border border-stone-200 overflow-hidden">
                    <div className="px-3 py-2 flex items-center gap-2 bg-stone-50">
                      <History className="h-3.5 w-3.5 text-stone-500" />
                      <p className="text-[10px] font-black tracking-widest uppercase text-stone-600">
                        Historial · dónde se vendió
                      </p>
                      <span className="ml-auto text-[9px] font-semibold text-stone-400">
                        últimos {Math.min(historialFiltrado.length, 200)} de {fmtNum(historialFiltrado.length)}
                      </span>
                    </div>
                    <div className="overflow-auto max-h-[32vh]">
                      <table className="w-full text-[11px] border-collapse">
                        <thead className="sticky top-0 z-10">
                          <tr style={{ background: "#0f2a3d", color: "#e2e8f0" }}>
                            <th className="px-2 py-1.5 text-left font-black">FECHA</th>
                            <th className="px-2 py-1.5 text-left font-black">COD</th>
                            <th className="px-2 py-1.5 text-left font-black">PRODUCTO</th>
                            <th className="px-2 py-1.5 text-left font-black">SUCURSAL</th>
                            <th className="px-2 py-1.5 text-right font-black">ANTES</th>
                            <th className="px-2 py-1.5 text-right font-black">AHORA</th>
                            <th className="px-2 py-1.5 text-right font-black">VENDIDO</th>
                            <th className="px-2 py-1.5 text-left font-black">ORIGEN</th>
                          </tr>
                        </thead>
                        <tbody>
                          {historialFiltrado.slice(0, 200).map((v) => (
                            <tr
                              key={v.id}
                              className="border-b border-stone-100 last:border-b-0 hover:bg-cyan-50/50"
                            >
                              <td className="px-2 py-1 text-stone-500 whitespace-nowrap tabular-nums">
                                {fmtFecha(v.fecha)}
                              </td>
                              <td className="px-2 py-1 font-mono font-semibold text-stone-700 whitespace-nowrap">
                                {v.sku}
                              </td>
                              <td className="px-2 py-1 text-stone-800 min-w-[210px]">{v.producto}</td>
                              <td className="px-2 py-1">
                                <span className="inline-flex rounded-full px-2 py-0.5 text-[8px] font-black bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200">
                                  {sucursalCorta(v.sucursal)} · {v.sucursal}
                                </span>
                              </td>
                              <td className="px-2 py-1 text-right tabular-nums text-stone-400">
                                {fmtNum(v.anterior)}
                              </td>
                              <td className="px-2 py-1 text-right tabular-nums text-stone-600">
                                {fmtNum(v.actual)}
                              </td>
                              <td className="px-2 py-1 text-right tabular-nums font-black text-emerald-700">
                                {fmtNum(v.cantidad)}
                              </td>
                              <td className="px-2 py-1 text-[9px] font-semibold text-stone-400">
                                {v.origen}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {historialFiltrado.length === 0 && (
                      <p className="px-3 py-6 text-center text-[11px] text-stone-400">
                        Sin movimientos en este mes.
                      </p>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* ─── Pie ─── */}
        <div className="px-4 py-2.5 border-t border-stone-200 bg-stone-50 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wide">
            {tab === "compra"
              ? "Solo recomendación · el sistema no genera órdenes de compra"
              : "Ventas mensuales · CENTRAL y STOCK TOTAL excluidos"}
          </span>
          <button
            onClick={onClose}
            className="h-8 px-3 rounded-lg bg-white border border-stone-300 text-stone-600 text-[11px] font-bold hover:bg-stone-100 transition-colors"
          >
            CERRAR
          </button>
        </div>
      </div>
    </div>
  );
}
