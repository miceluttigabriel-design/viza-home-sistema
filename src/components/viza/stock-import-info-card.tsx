"use client";

// ─── MINI CUADRITO "ÚLTIMA ACTUALIZACIÓN DE STOCK" (Task 105, dueño) ───
// "cada vez que yo suba el excel para actualizar stock y agregar nuevos
//  productos seria importante que lo equipo tenga esto informado en su
//  panel... cantidad de productos nuevos agregados y horario de
//  actualizacion de stock... creame un mini cuadrito lado izquierdo nel
//  panel de ventas... esto trae mas confianza de trabajo".
//
// Componente PRESENTACIÓN, solo lectura: vive en el HEADER del panel de
// ventas, LADO IZQUIERDO (al lado del reloj, que sigue siendo el primero —
// regla de oro intacta), visible en TODAS las vistas (Cotizador, Safra,
// Cheque, Mayorista). Muestra:
//     [ ⟳ STOCK · Hoy 14:35        ]
//     [ +12 nuevos · 640 actualizados ]
// La fecha se muestra en hora LOCAL del dispositivo ("Hoy 14:35", "Ayer
// 09:12", "28/10 16:45"). Se consulta 1 vez al entrar y se refresca sola
// cada 5 minutos (GET /api/stock-import-info, solo lectura).
//
// NUNCA rompe nada: el fetch es best-effort; si falla o no hay registros
// todavía, el cuadrito queda en modo neutro y el panel funciona igual que
// siempre. No recibe props ni toca datos del presupuesto.
import { useEffect, useState } from "react";
import { Package, RefreshCcw } from "lucide-react";

interface ImportacionInfo {
  fecha: string; // ISO
  nuevos: number;
  actualizados: number;
}

const REFRESCAR_CADA_MS = 5 * 60 * 1000; // 5 minutos

// "Hoy 14:35" / "Ayer 09:12" / "28/10 16:45" / "05/03/27 09:12" en hora local.
function cuandoTexto(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const ahora = new Date();
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const ese = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDias = Math.round((hoy.getTime() - ese.getTime()) / 86400000);
  const hhmm = d.toLocaleTimeString("es-UY", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (diffDias <= 0) return `Hoy ${hhmm}`;
  if (diffDias === 1) return `Ayer ${hhmm}`;
  const ddmm = d.toLocaleDateString("es-UY", { day: "2-digit", month: "2-digit" });
  if (d.getFullYear() === ahora.getFullYear()) return `${ddmm} ${hhmm}`;
  return `${ddmm}/${String(d.getFullYear()).slice(-2)} ${hhmm}`;
}

// Lectura compartida de la última importación (panel de ventas y LA BASE).
function useStockImportInfo(): ImportacionInfo | null {
  const [info, setInfo] = useState<ImportacionInfo | null>(null);

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      fetch("/api/stock-import-info")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!vivo) return;
          const u = d?.ultima;
          setInfo(u && u.fecha ? { fecha: u.fecha, nuevos: u.nuevos || 0, actualizados: u.actualizados || 0 } : null);
        })
        .catch(() => {
          /* best-effort: sin dato el cuadrito queda neutro */
        });
    };
    cargar();
    const t = setInterval(cargar, REFRESCAR_CADA_MS);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, []);

  return info;
}

export function StockImportInfoCard() {
  const info = useStockImportInfo();

  // Panel corporativo azul marino/dorado (pedido del dueño), mismo
  // lenguaje que el reloj HORA LOCAL y el PanelBaseInfo de la Base.
  return (
    <div
      className="flex items-center gap-2.5 text-left pl-1.5 pr-3.5 py-1.5 rounded-xl shrink-0"
      style={{
        background:
          "linear-gradient(135deg, #0d3d5e 0%, #155789 55%, #1e6ba8 100%)",
        border: "1px solid rgba(217,184,107,0.75)",
        boxShadow:
          "0 2px 8px rgba(13,61,94,0.35), inset 0 1px 0 rgba(217,184,107,0.45), inset 0 -2px 0 rgba(217,184,107,0.55)",
      }}
      title={
        info
          ? `Última actualización de stock (subida del Excel): ${cuandoTexto(info.fecha)} · ${info.nuevos} producto(s) nuevo(s) agregado(s), ${info.actualizados} actualizado(s)`
          : "Todavía no hay registros de actualización de stock. Aparecerá en cuanto se suba la planilla."
      }
    >
      <span
        className="relative inline-flex h-7 w-7 items-center justify-center rounded-full shrink-0"
        style={{
          background: "linear-gradient(135deg, #b89853 0%, #D9B86B 100%)",
          color: "#0d3d5e",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45)",
        }}
      >
        <RefreshCcw className="h-3.5 w-3.5" />
        {info && (
          <span
            className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-white"
            style={{ backgroundColor: "#10b981" }}
            aria-hidden="true"
          />
        )}
      </span>
      <span className="flex flex-col items-start leading-none">
        <span className="text-[12px] font-black tabular-nums tracking-tight whitespace-nowrap">
          <span style={{ color: "#D9B86B" }}>STOCK</span>
          <span className="text-white">
            {" · "}
            {info ? cuandoTexto(info.fecha).toUpperCase() : "SIN REGISTROS"}
          </span>
        </span>
        {info ? (
          <span className="text-[8.5px] font-extrabold uppercase tracking-[0.14em] mt-1 whitespace-nowrap">
            <span style={{ color: "#6ee7b7" }}>+{info.nuevos} nuevos</span>
            <span className="text-white/55"> · </span>
            <span className="text-white/85">
              {info.actualizados.toLocaleString("es-PY")} actualizados
            </span>
          </span>
        ) : (
          <span
            className="text-[8.5px] font-extrabold uppercase tracking-[0.14em] mt-1"
            style={{ color: "#D9B86B" }}
          >
            Esperando 1ra. subida
          </span>
        )}
      </span>
    </div>
  );
}

// ─── PANEL DE LA BASE: TOTAL + ÚLTIMA ACTUALIZACIÓN DE STOCK ───
// Pedido del dueño: antes había DOS paneles sueltos (el chip "TOTAL: N
// productos" en la barra y el cuadrito de stock en el header). Ahora es
// UN SOLO panel corporativo azul marino y dorado, compacto en una línea:
//   [📦] 2.487 PRODUCTOS | STOCK AYER 20:55 · +0 NUEVOS · 2.498 ACTUALIZADOS
// Buscando, el primer tramo muestra los resultados de la búsqueda.
// Solo presentación: el total viene de la Base y el stock de la misma
// lectura de siempre (GET /api/stock-import-info).
export function PanelBaseInfo({
  total,
  busqueda,
  buscando,
}: {
  total: number;
  busqueda: string;
  buscando: boolean;
}) {
  const info = useStockImportInfo();
  const fmt = (n: number) => n.toLocaleString("es-PY");
  const hayBusqueda = busqueda.trim().length > 0;

  return (
    <span
      className="inline-flex items-center gap-2.5 h-8 pl-1.5 pr-3 rounded-xl text-[11px] whitespace-nowrap"
      style={{
        background: "linear-gradient(135deg, #0d3d5e 0%, #155789 55%, #1e6ba8 100%)",
        border: "1px solid #b89853",
        boxShadow: "0 2px 8px rgba(13,61,94,0.35), inset 0 1px 0 rgba(217,184,107,0.45)",
      }}
      title={
        info
          ? `Base: ${fmt(total)} producto(s). Última actualización de stock: ${cuandoTexto(info.fecha)} · ${info.nuevos} nuevo(s), ${info.actualizados} actualizado(s)`
          : `Base: ${fmt(total)} producto(s). Todavía no hay registros de actualización de stock.`
      }
    >
      <span
        className="inline-flex h-5 w-5 items-center justify-center rounded-full shrink-0"
        style={{ background: "linear-gradient(135deg, #b89853 0%, #D9B86B 100%)", color: "#0d3d5e" }}
      >
        <Package className="h-3 w-3" />
      </span>
      {hayBusqueda ? (
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-[13px] font-black tabular-nums text-white">
            {buscando ? "…" : fmt(total)}
          </span>
          <span className="font-bold tracking-wide" style={{ color: "#D9B86B" }}>
            {buscando ? `BUSCANDO "${busqueda.trim()}"` : `RESULTADO${total !== 1 ? "S" : ""} PARA "${busqueda.trim()}"`}
          </span>
        </span>
      ) : (
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-[13px] font-black tabular-nums text-white">{fmt(total)}</span>
          <span className="font-black tracking-widest" style={{ color: "#D9B86B" }}>
            PRODUCTOS
          </span>
        </span>
      )}
      <span className="h-4 w-px shrink-0" style={{ background: "rgba(217,184,107,0.5)" }} />
      <span className="inline-flex items-center gap-1.5">
        <RefreshCcw className="h-3 w-3 shrink-0" style={{ color: "#D9B86B" }} />
        {info ? (
          <span className="tabular-nums">
            <span className="font-black tracking-widest" style={{ color: "#D9B86B" }}>STOCK</span>{" "}
            <span className="font-bold text-white">{cuandoTexto(info.fecha).toUpperCase()}</span>
            <span className="text-white/60"> · </span>
            <span className="font-bold" style={{ color: "#6ee7b7" }}>+{fmt(info.nuevos)} NUEVOS</span>
            <span className="text-white/60"> · </span>
            <span className="font-semibold text-white/90">{fmt(info.actualizados)} ACTUALIZADOS</span>
          </span>
        ) : (
          <span className="font-semibold text-white/80">STOCK · SIN REGISTROS</span>
        )}
      </span>
    </span>
  );
}
