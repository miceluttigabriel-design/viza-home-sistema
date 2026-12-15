"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PROVEEDORES_BASE } from "@/lib/proveedores-base";

// ============================================================
// BASE DE PROVEEDORES del PEDIDO ESPECIAL (pedido del dueño):
// pantalla completa con la planilla de proveedores (ID Entidad,
// Proveedor, Vendedor, Teléfono, E-mail, Correo Adm), en el
// mismo lenguaje corporativo azul-marino/dorado de la Base de
// productos y del Historial.
//
// Todos los usuarios VISUALIZAN (búsqueda, paginación, WhatsApp /
// e-mail por fila). EDITAR y GUARDAR (agregar, editar, eliminar)
// solo el supremo y los admins Vilmar y Baltazar: la API devuelve
// puedeEditar y re-valida el permiso en el servidor siempre
// (src/lib/permisos-proveedores.ts). Los datos viven en la tabla
// ProveedorPedidoEspecial, sembrada con los 78 de la planilla.
// ============================================================

interface ProveedorFila {
  id: string;
  idEntidad: string;
  proveedor: string;
  vendedor: string;
  telefono: string;
  email: string;
  correoAdm: string;
  updatedBy?: string;
  updatedAt?: string;
}

const FORM_VACIO = {
  idEntidad: "",
  proveedor: "",
  vendedor: "",
  telefono: "",
  email: "",
  correoAdm: "",
};

const AZUL = "#155789";
const AZUL_OSCURO = "#0d3d5e";
const DORADO = "#D9B86B";
const DORADO_CLARO = "#e5cb8a";
const POR_PAGINA = 25;

// Búsqueda tolerante: sin acentos, sin mayúsculas, por palabras.
function normalizar(v: string): string {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

// "+595 976 994 689" / "+55 43 8802 2002" — agrupado legible.
function fmtTelefono(tel: string): string {
  const d = String(tel || "").replace(/\D/g, "");
  if (!d) return "—";
  if (d.startsWith("595") && d.length === 12) {
    return `+595 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
  }
  if (d.startsWith("55") && d.length >= 12) {
    return `+55 ${d.slice(2, 4)} ${d.slice(4, -4)} ${d.slice(-4)}`;
  }
  return `+${d}`;
}

export function BaseProveedoresPantallaCompleta({
  abierto,
  onCerrar,
}: {
  abierto: boolean;
  onCerrar: () => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(1);
  const [proveedores, setProveedores] = useState<ProveedorFila[]>([]);
  const [puedeEditar, setPuedeEditar] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [editando, setEditando] = useState<ProveedorFila | "nuevo" | null>(null);
  const [form, setForm] = useState(FORM_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState<ProveedorFila | null>(null);
  const [borrando, setBorrando] = useState(false);

  // Al abrir: carga la base guardada (tabla sembrada con la planilla).
  // Si la API falla, muestra la planilla embebida en solo consulta.
  useEffect(() => {
    if (!abierto) return;
    let cancelado = false;
    setCargando(true);
    fetch("/api/pedido-especial/proveedores")
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
        if (cancelado) return;
        setProveedores(Array.isArray(data.proveedores) ? data.proveedores : []);
        setPuedeEditar(!!data.puedeEditar);
      })
      .catch(() => {
        if (cancelado) return;
        setProveedores(
          PROVEEDORES_BASE.map((p, i) => ({ id: `planilla-${i + 1}`, ...p }))
        );
        setPuedeEditar(false);
        toast.error("No se pudo cargar la base guardada; se muestra la planilla en solo consulta.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [abierto]);

  const abrirNuevo = () => {
    setForm(FORM_VACIO);
    setEditando("nuevo");
  };
  const abrirEditar = (p: ProveedorFila) => {
    setForm({
      idEntidad: p.idEntidad,
      proveedor: p.proveedor,
      vendedor: p.vendedor,
      telefono: p.telefono,
      email: p.email,
      correoAdm: p.correoAdm,
    });
    setEditando(p);
  };

  const guardar = async () => {
    if (guardando) return;
    if (!form.proveedor.trim()) {
      toast.error("Escribí el nombre del proveedor.");
      return;
    }
    setGuardando(true);
    try {
      const esNuevo = editando === "nuevo";
      const res = await fetch("/api/pedido-especial/proveedores", {
        method: esNuevo ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          esNuevo ? form : { id: (editando as ProveedorFila).id, ...form }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      const guardado = data.proveedor as ProveedorFila;
      setProveedores((prev) => {
        const lista = esNuevo
          ? [...prev, guardado]
          : prev.map((p) => (p.id === guardado.id ? guardado : p));
        return lista.sort((a, b) => a.proveedor.localeCompare(b.proveedor, "es"));
      });
      setEditando(null);
      toast.success(
        esNuevo
          ? `Proveedor ${guardado.proveedor} agregado a la base`
          : `Proveedor ${guardado.proveedor} guardado`
      );
    } catch (error) {
      toast.error(`No se pudo guardar: ${(error as Error).message}`);
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!eliminando || borrando) return;
    setBorrando(true);
    try {
      const res = await fetch("/api/pedido-especial/proveedores", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: eliminando.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
      setProveedores((prev) => prev.filter((p) => p.id !== eliminando.id));
      toast.success(`Proveedor ${eliminando.proveedor} eliminado de la base`);
      setEliminando(null);
    } catch (error) {
      toast.error(`No se pudo eliminar: ${(error as Error).message}`);
    } finally {
      setBorrando(false);
    }
  };

  // Cerrar con Escape, como cualquier pantalla completa de la casa.
  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [abierto, onCerrar]);

  const filtrados = useMemo(() => {
    const q = normalizar(busqueda);
    if (!q) return proveedores;
    const palabras = q.split(/\s+/).filter(Boolean);
    return proveedores.filter((p) => {
      const texto = normalizar(
        `${p.idEntidad} ${p.proveedor} ${p.vendedor} ${p.telefono} ${p.email} ${p.correoAdm}`
      );
      return palabras.every((w) => texto.includes(w));
    });
  }, [busqueda, proveedores]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA
  );

  const conTelefono = proveedores.filter((p) => p.telefono).length;
  const conEmail = proveedores.filter((p) => p.email).length;

  if (!abierto) return null;

  const botonPagina = (n: number) => (
    <button
      key={n}
      type="button"
      onClick={() => setPagina(n)}
      aria-current={n === paginaActual ? "page" : undefined}
      className="h-9 min-w-9 px-2 rounded-[8px] text-xs font-extrabold border transition-colors"
      style={
        n === paginaActual
          ? { backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }
          : { backgroundColor: "#fff", color: AZUL, borderColor: "#cfd8df" }
      }
    >
      {n}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-[#f5f1e8] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Base de proveedores"
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-3">
        {/* Encabezado corporativo fijo */}
        <div
          className="sticky top-0 z-10 rounded-[14px] border px-3 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: "rgba(217,184,107,0.75)",
            backgroundColor: AZUL_OSCURO,
            boxShadow: "inset 0 -3px 0 #d9b86b",
          }}
        >
          <button
            type="button"
            onClick={onCerrar}
            className="h-9 px-4 rounded-[9px] font-extrabold text-[11px] flex items-center gap-2 border border-white/30 bg-white/10 text-white transition-colors hover:bg-white/20"
            title="Volver al Plan Pedido Especial"
          >
            <ArrowLeft className="h-4 w-4" />
            VOLVER AL PLAN
          </button>
          <div className="text-center">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center justify-center gap-2">
              <Building2 className="h-4 w-4" style={{ color: DORADO_CLARO }} />
              BASE DE PROVEEDORES · PEDIDO ESPECIAL
            </h2>
            <p className="text-[11px] font-semibold text-sky-100/85">
              {proveedores.length} proveedores · {conTelefono} con
              teléfono · {conEmail} con e-mail ·{" "}
              {puedeEditar
                ? "podés editar y guardar"
                : "solo consulta (edita Supremo, Vilmar y Baltazar)"}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="h-9 w-9 rounded-[9px] border border-white/30 bg-white/10 text-white flex items-center justify-center transition-colors hover:bg-white/20"
            title="Cerrar la base de proveedores"
            aria-label="Cerrar la base de proveedores"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Buscador + contador */}
        <section className="rounded-[14px] border border-[#ded9ce] bg-white p-4 shadow-[0_2px_10px_rgba(13,61,94,0.05)]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setPagina(1);
                }}
                placeholder="Buscar por proveedor, vendedor, ID, teléfono o e-mail…"
                className="w-full h-11 rounded-[9px] border border-[#d7d2c7] bg-white pl-10 pr-3 text-sm font-semibold text-stone-800 outline-none transition-shadow focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                autoFocus
              />
            </div>
            <span
              className="inline-flex items-center rounded-full px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide"
              style={{ backgroundColor: AZUL_OSCURO, color: DORADO }}
            >
              {cargando ? "Cargando…" : `${filtrados.length} de ${proveedores.length} proveedores`}
            </span>
            {puedeEditar && (
              <button
                type="button"
                onClick={abrirNuevo}
                className="h-11 px-5 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-all hover:brightness-105 shrink-0"
                style={{ backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }}
                title="Agregar un proveedor nuevo a la base"
              >
                <Plus className="h-4 w-4" />
                AGREGAR PROVEEDOR
              </button>
            )}
          </div>

          {/* Tabla de proveedores */}
          <div className="mt-4 rounded-[12px] border border-[#ded9ce] overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr
                  className="text-white uppercase text-[10px] tracking-[0.08em]"
                  style={{
                    backgroundColor: AZUL_OSCURO,
                    boxShadow: "inset 0 -3px 0 #d9b86b",
                  }}
                >
                  <th className="text-center px-3 py-2.5 font-bold whitespace-nowrap">#</th>
                  <th className="text-center px-3 py-2.5 font-bold whitespace-nowrap">ID Entidad</th>
                  <th className="text-left px-3 py-2.5 font-bold">Proveedor</th>
                  <th className="text-left px-3 py-2.5 font-bold whitespace-nowrap">Vendedor</th>
                  <th className="text-left px-3 py-2.5 font-bold whitespace-nowrap">Teléfono</th>
                  <th className="text-left px-3 py-2.5 font-bold whitespace-nowrap">E-mail</th>
                  <th className="text-left px-3 py-2.5 font-bold whitespace-nowrap">Correo Adm</th>
                  {puedeEditar && (
                    <th className="text-right px-3 py-2.5 font-bold whitespace-nowrap">Acciones</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibles.map((p, i) => (
                  <tr
                    key={p.id}
                    className={i % 2 === 0 ? "bg-white" : "bg-[#fbfaf7]"}
                  >
                    <td className="px-3 py-2.5 text-center font-bold text-stone-400">
                      {(paginaActual - 1) * POR_PAGINA + i + 1}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className="inline-flex items-center rounded-[7px] border border-[#d7d2c7] bg-[#fbfaf7] px-2 py-0.5 font-mono text-[11px] font-extrabold"
                        style={{ color: AZUL_OSCURO }}
                      >
                        {p.idEntidad}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-extrabold text-stone-800">
                      {p.proveedor}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-stone-600 whitespace-nowrap">
                      {p.vendedor || "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {p.telefono ? (
                        <a
                          href={`https://wa.me/${p.telefono}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-bold transition-colors hover:brightness-125"
                          style={{ color: AZUL }}
                          title={`WhatsApp de ${p.vendedor || p.proveedor}`}
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                          {fmtTelefono(p.telefono)}
                        </a>
                      ) : (
                        <span className="text-stone-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {p.email ? (
                        <a
                          href={`mailto:${p.email}`}
                          className="inline-flex items-center gap-1.5 font-semibold transition-colors hover:brightness-125"
                          style={{ color: AZUL }}
                          title={`Enviar e-mail a ${p.email}`}
                        >
                          <Mail className="h-3.5 w-3.5" style={{ color: DORADO }} />
                          {p.email}
                        </a>
                      ) : (
                        <span className="text-stone-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-stone-600">
                      {p.correoAdm ? (
                        <a
                          href={`mailto:${p.correoAdm}`}
                          className="inline-flex items-center gap-1.5 transition-colors hover:brightness-125"
                          style={{ color: AZUL }}
                        >
                          <Mail className="h-3.5 w-3.5" style={{ color: DORADO }} />
                          {p.correoAdm}
                        </a>
                      ) : (
                        <span className="text-stone-300">—</span>
                      )}
                    </td>
                    {puedeEditar && (
                      <td className="px-3 py-2.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => abrirEditar(p)}
                            className="h-8 px-3 rounded-[8px] font-extrabold text-[10px] flex items-center gap-1 border transition-colors hover:brightness-105"
                            style={{ backgroundColor: AZUL_OSCURO, color: "#fff", borderColor: AZUL_OSCURO }}
                            title={`Editar ${p.proveedor}`}
                          >
                            <Pencil className="h-3 w-3" />
                            EDITAR
                          </button>
                          <button
                            type="button"
                            onClick={() => setEliminando(p)}
                            className="h-8 w-8 rounded-[8px] flex items-center justify-center border border-rose-200 bg-white text-rose-600 transition-colors hover:bg-rose-50"
                            title={`Eliminar ${p.proveedor}`}
                            aria-label={`Eliminar ${p.proveedor}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={puedeEditar ? 8 : 7} className="px-3 py-10 text-center">
                      <p className="text-sm font-extrabold text-stone-500">
                        Ningún proveedor coincide con “{busqueda}”
                      </p>
                      <p className="text-xs text-stone-400 mt-1">
                        Probá con el nombre del proveedor, el vendedor o el ID
                        de entidad.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Paginación dorada/azul, como la Base */}
          {totalPaginas > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] font-bold text-stone-500">
                Página {paginaActual} de {totalPaginas} · mostrando{" "}
                {visibles.length} de {filtrados.length} proveedores
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPagina(Math.max(1, paginaActual - 1))}
                  disabled={paginaActual <= 1}
                  className="h-9 w-9 rounded-[8px] border border-[#cfd8df] bg-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ color: AZUL }}
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {Array.from({ length: totalPaginas }, (_, i) => i + 1).map(
                  botonPagina
                )}
                <button
                  type="button"
                  onClick={() =>
                    setPagina(Math.min(totalPaginas, paginaActual + 1))
                  }
                  disabled={paginaActual >= totalPaginas}
                  className="h-9 w-9 rounded-[8px] border border-[#cfd8df] bg-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ color: AZUL }}
                  aria-label="Página siguiente"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ═══ MODAL EDITAR / AGREGAR PROVEEDOR (solo Supremo/Vilmar/Baltazar) ═══ */}
      {editando && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
          aria-label={editando === "nuevo" ? "Agregar proveedor" : "Editar proveedor"}
        >
          <div className="w-full max-w-[560px] rounded-[14px] border border-[#ded9ce] bg-white shadow-2xl overflow-hidden">
            <div
              className="px-5 py-4 flex items-center justify-between gap-3"
              style={{ backgroundColor: AZUL_OSCURO, boxShadow: "inset 0 -3px 0 #d9b86b" }}
            >
              <h3 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center gap-2">
                <Building2 className="h-4 w-4" style={{ color: DORADO_CLARO }} />
                {editando === "nuevo" ? "Agregar proveedor" : "Editar proveedor"}
              </h3>
              <button
                type="button"
                onClick={() => setEditando(null)}
                className="h-8 w-8 rounded-[8px] border border-white/30 bg-white/10 text-white flex items-center justify-center transition-colors hover:bg-white/20"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1">
                  Proveedor *
                </label>
                <input
                  type="text"
                  value={form.proveedor}
                  onChange={(e) => setForm({ ...form, proveedor: e.target.value })}
                  placeholder="Ej: ABACEL S.A."
                  className="w-full h-11 rounded-[9px] border border-[#d7d2c7] px-3 text-sm font-semibold outline-none focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1">
                  ID Entidad
                </label>
                <input
                  type="text"
                  value={form.idEntidad}
                  onChange={(e) => setForm({ ...form, idEntidad: e.target.value })}
                  placeholder="Ej: 7846"
                  className="w-full h-11 rounded-[9px] border border-[#d7d2c7] px-3 text-sm font-semibold outline-none focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1">
                  Vendedor
                </label>
                <input
                  type="text"
                  value={form.vendedor}
                  onChange={(e) => setForm({ ...form, vendedor: e.target.value })}
                  placeholder="Ej: CLARA CACERES"
                  className="w-full h-11 rounded-[9px] border border-[#d7d2c7] px-3 text-sm font-semibold outline-none focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1">
                  Teléfono (con código de país)
                </label>
                <input
                  type="text"
                  value={form.telefono}
                  onChange={(e) =>
                    setForm({ ...form, telefono: e.target.value.replace(/\D/g, "") })
                  }
                  placeholder="Ej: 595976994689"
                  className="w-full h-11 rounded-[9px] border border-[#d7d2c7] px-3 text-sm font-semibold outline-none focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1">
                  E-mail del vendedor
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Ej: ventas@proveedor.com.py"
                  className="w-full h-11 rounded-[9px] border border-[#d7d2c7] px-3 text-sm font-semibold outline-none focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-stone-500 mb-1">
                  Correo Adm
                </label>
                <input
                  type="email"
                  value={form.correoAdm}
                  onChange={(e) => setForm({ ...form, correoAdm: e.target.value })}
                  placeholder="Ej: administracion@proveedor.com.py"
                  className="w-full h-11 rounded-[9px] border border-[#d7d2c7] px-3 text-sm font-semibold outline-none focus:border-[#155789] focus:ring-2 focus:ring-[#155789]/20"
                />
              </div>
            </div>
            <div className="px-5 py-4 bg-[#fbfaf7] border-t border-[#ece7dc] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditando(null)}
                className="h-11 px-5 rounded-[9px] font-extrabold text-xs border border-[#cfd8df] bg-white transition-colors hover:border-[#155789]"
                style={{ color: AZUL }}
              >
                CANCELAR
              </button>
              <button
                type="button"
                onClick={guardar}
                disabled={guardando}
                className="h-11 px-6 rounded-[9px] font-extrabold text-xs flex items-center gap-2 border transition-all hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: DORADO, color: AZUL_OSCURO, borderColor: DORADO }}
              >
                {guardando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                GUARDAR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL ELIMINAR PROVEEDOR ═══ */}
      {eliminando && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Eliminar proveedor"
        >
          <div className="w-full max-w-[440px] rounded-[14px] border border-[#ded9ce] bg-white shadow-2xl overflow-hidden">
            <div className="p-5">
              <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: AZUL_OSCURO }}>
                Eliminar proveedor
              </h3>
              <p className="mt-2 text-sm text-stone-600">
                ¿Seguro que querés eliminar a{" "}
                <strong className="text-stone-800">{eliminando.proveedor}</strong>{" "}
                de la base de proveedores? Esta acción no se puede deshacer.
              </p>
            </div>
            <div className="px-5 py-4 bg-[#fbfaf7] border-t border-[#ece7dc] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEliminando(null)}
                className="h-11 px-5 rounded-[9px] font-extrabold text-xs border border-[#cfd8df] bg-white transition-colors hover:border-[#155789]"
                style={{ color: AZUL }}
              >
                CANCELAR
              </button>
              <button
                type="button"
                onClick={eliminar}
                disabled={borrando}
                className="h-11 px-6 rounded-[9px] font-extrabold text-xs flex items-center gap-2 bg-rose-600 text-white transition-all hover:bg-rose-700 disabled:opacity-50"
              >
                {borrando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                ELIMINAR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
