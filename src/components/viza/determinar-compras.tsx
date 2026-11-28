"use client";

// ═══════════════════════════════════════════════════════════════════
// DETERMINAR COMPRAS — ventana rápida desde LA BASE
//
// Pedido del dueño: un botón DETERMINAR COMPRAS dentro de la Base que,
// sin salir de la lista de productos, calcule la NECESIDAD DE COMPRA de
// la red y la muestre agrupada por proveedor.
//
// El cálculo NO se duplica acá: es el MISMO motor del Departamento de
// Compra (POST /api/stock/compra?ia=0 → calcularPlanCompra). Esta ventana
// solo lo pide, lo resume y lo deja listo para decidir. La regla de oro
// sigue intacta: el sistema recomienda, NUNCA genera órdenes de compra.
//
// El acceso lo re-valida el backend (src/lib/acceso-encargado-compra.ts);
// el botón de la Base solo se dibuja para esos usuarios.
// ═══════════════════════════════════════════════════════════════════

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  RefreshCw,
  Search,
  ShoppingCart,
  X,
} from "lucide-react";
import type {
  FilaCompra,
  PlanCompra,
  PrioridadCompra,
  ReglaCompra,
} from "@/lib/encargado-compra";

const AZUL = "#0d3d5e";
const CIAN = "#0e7490";
const DORADO = "#D9B86B";

interface DeterminarComprasProps {
  open: boolean;
  onClose: () => void;
  // Si llega, el pie ofrece ABRIR EL DEPARTAMENTO DE COMPRA completo.
  onGoCompra?: () => void;
}

function fmtNum(n: number): string {
  return Math.round(Number(n) || 0).toLocaleString("es-PY");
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

export function DeterminarCompras({
  open,
  onClose,
  onGoCompra,
}: DeterminarComprasProps) {
  const [plan, setPlan] = useState<PlanCompra | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [proveedorFiltro, setProveedorFiltro] = useState("");

  const analizar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch("/api/stock/compra?ia=0", {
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

  // Cada apertura arranca limpia y pide el cálculo actual.
  useEffect(() => {
    if (!open) return;
    setBusqueda("");
    setProveedorFiltro("");
    void analizar();
  }, [open, analizar]);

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

  if (!open) return null;

  const resumen = plan?.resumen;
  const sinCompras = !!plan && plan.filas.length === 0;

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
                Regla MIN / MAX de LA BASE · desde COD 100.000
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void analizar()}
              disabled={cargando}
              className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-black tracking-widest flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              title="Recalcular la necesidad de compra con el stock de ahora"
            >
              {cargando ? (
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

        {/* ─── Cuerpo ─── */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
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
                Leyendo MIN / MAX de LA BASE, STOCK TOTAL, CENTRAL y ventas detectadas.
              </p>
            </div>
          )}

          {plan && (
            <>
              {/* Resumen */}
              {resumen && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {[
                    { label: "POR MIN / MAX", value: resumen.porMinMax, color: "#b45309" },
                    { label: "CÓDIGOS A COMPRAR", value: resumen.productos, color: AZUL },
                    { label: "UNIDADES", value: resumen.unidades, color: AZUL },
                    { label: "PROVEEDORES", value: resumen.proveedores, color: AZUL },
                    {
                      label: "PRIORIDAD ALTA",
                      value: resumen.prioridadAlta,
                      color: resumen.prioridadAlta > 0 ? "#b45309" : "#15803d",
                    },
                    {
                      label: "VENTAS DETECTADAS",
                      value: resumen.unidadesVendidas,
                      color: resumen.unidadesVendidas > 0 ? AZUL : "#6b7280",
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
                    {plan.modo === "MINMAX"
                      ? "Ningún STOCK TOTAL quedó por debajo del MIN cargado en LA BASE."
                      : "Las sucursales están cubiertas con el stock actual y CENTRAL."}
                  </p>
                </div>
              )}

              {/* Filtros */}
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

              {/* Tabla agrupada por proveedor */}
              {plan.filas.length > 0 && (
                <div className="rounded-xl border border-stone-200 overflow-hidden">
                  <div className="overflow-auto max-h-[52vh]">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr style={{ background: "#0f2a3d", color: "#e2e8f0" }}>
                          <th className="px-2 py-1.5 text-left font-black tracking-wide">
                            COD
                          </th>
                          <th className="px-2 py-1.5 text-left font-black tracking-wide">
                            PRODUCTO
                          </th>
                          <th className="px-2 py-1.5 text-left font-black tracking-wide">
                            COLOR
                          </th>
                          <th
                            className="px-2 py-1.5 text-right font-black tracking-wide"
                            title="STOCK CT + STOCK NE + STOCK KT + STOCK LP + STOCK STD"
                          >
                            STOCK TOTAL
                          </th>
                          <th className="px-2 py-1.5 text-right font-black tracking-wide">
                            CENTRAL
                          </th>
                          <th className="px-2 py-1.5 text-right font-black tracking-wide">
                            MIN
                          </th>
                          <th className="px-2 py-1.5 text-right font-black tracking-wide">
                            MAX
                          </th>
                          <th className="px-2 py-1.5 text-right font-black tracking-wide">
                            OBJETIVO
                          </th>
                          <th className="px-2 py-1.5 text-right font-black tracking-wide">
                            COMPRAR
                          </th>
                          <th className="px-2 py-1.5 text-center font-black tracking-wide">
                            REGLA
                          </th>
                          <th className="px-2 py-1.5 text-center font-black tracking-wide">
                            PRIORIDAD
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {grupos.map((g) => (
                          <Fragment key={g.proveedor}>
                            <tr>
                              <td
                                colSpan={11}
                                className="px-2 py-1.5 text-[9px] font-black tracking-widest uppercase"
                                style={{
                                  background: "rgba(217,184,107,0.18)",
                                  color: "#6b531f",
                                }}
                              >
                                {g.proveedor} · {g.filas.length} código(s) ·{" "}
                                {fmtNum(g.unidades)} unidad(es)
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
                                <td className="px-2 py-1 text-stone-800 min-w-[220px]">
                                  {f.producto}
                                </td>
                                <td className="px-2 py-1 text-stone-600 whitespace-nowrap">
                                  {f.color || "—"}
                                </td>
                                <td className="px-2 py-1 text-right tabular-nums font-bold text-stone-800">
                                  {fmtNum(f.stockSucursales + f.central)}
                                </td>
                                <td className="px-2 py-1 text-right tabular-nums text-stone-500">
                                  {fmtNum(f.central)}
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
                                <td className="px-2 py-1 text-center">
                                  <BadgeRegla regla={f.regla} />
                                </td>
                                <td className="px-2 py-1 text-center">
                                  <BadgePrioridad p={f.prioridad} />
                                </td>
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

              {/* Avisos del motor */}
              {plan.alertas.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                    <p className="text-[10px] font-black tracking-widest text-amber-800">
                      AVISOS
                    </p>
                  </div>
                  <ul className="space-y-1">
                    {plan.alertas.slice(0, 4).map((a) => (
                      <li
                        key={a}
                        className="text-[10px] text-amber-800 font-medium leading-snug"
                      >
                        • {a}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {/* ─── Pie ─── */}
        <div className="px-4 py-2.5 border-t border-stone-200 bg-stone-50 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[9px] font-semibold text-stone-400 uppercase tracking-wide">
            Solo recomendación · el sistema no genera órdenes de compra
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="h-8 px-3 rounded-lg bg-white border border-stone-300 text-stone-600 text-[11px] font-bold hover:bg-stone-100 transition-colors"
            >
              CERRAR
            </button>
            {onGoCompra && (
              <button
                onClick={() => {
                  onClose();
                  onGoCompra();
                }}
                className="h-8 px-3 rounded-lg text-white text-[11px] font-black tracking-wide flex items-center gap-1.5 hover:brightness-110 transition-colors"
                style={{
                  background: `linear-gradient(135deg, ${CIAN} 0%, #155e75 100%)`,
                }}
                title="Abrir el Departamento de Compra completo"
              >
                ABRIR DEPARTAMENTO
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
