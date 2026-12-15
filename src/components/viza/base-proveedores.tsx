"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  ChevronLeft,
  ChevronRight,
  Mail,
  MessageCircle,
  Search,
  X,
} from "lucide-react";
import { PROVEEDORES_BASE } from "@/lib/proveedores-base";

// ============================================================
// BASE DE PROVEEDORES del PEDIDO ESPECIAL (pedido del dueño):
// pantalla completa de CONSULTA con la planilla de proveedores
// (ID Entidad, Proveedor, Vendedor, Teléfono, E-mail, Correo
// Adm), en el mismo lenguaje corporativo azul-marino/dorado de
// la Base de productos y del Historial. Por ahora solo
// visualizar: búsqueda, paginación y contacto directo
// (WhatsApp / e-mail) por fila.
// ============================================================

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
    if (!q) return PROVEEDORES_BASE;
    const palabras = q.split(/\s+/).filter(Boolean);
    return PROVEEDORES_BASE.filter((p) => {
      const texto = normalizar(
        `${p.idEntidad} ${p.proveedor} ${p.vendedor} ${p.telefono} ${p.email} ${p.correoAdm}`
      );
      return palabras.every((w) => texto.includes(w));
    });
  }, [busqueda]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = filtrados.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA
  );

  const conTelefono = PROVEEDORES_BASE.filter((p) => p.telefono).length;
  const conEmail = PROVEEDORES_BASE.filter((p) => p.email).length;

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
              {PROVEEDORES_BASE.length} proveedores · {conTelefono} con
              teléfono · {conEmail} con e-mail · solo consulta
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
              {filtrados.length} de {PROVEEDORES_BASE.length} proveedores
            </span>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibles.map((p, i) => (
                  <tr
                    key={`${p.idEntidad}-${p.proveedor}`}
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
                  </tr>
                ))}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-10 text-center">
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
    </div>
  );
}
