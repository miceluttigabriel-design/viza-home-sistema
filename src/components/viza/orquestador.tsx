"use client";

// ═══════════════════════════════════════════════════════════════════
// SISTEMA ORQUESTADOR DE VIZA HOME — cara "ECOSISTEMA ISOMÉTRICO"
//
//   · CENTRO-ARRIBA: CASA CENTRAL de KATUETE con la FACHADA REAL de la
//     sucursal (foto recortada con fondo transparente) = LA BASE
//   · IZQUIERDA: columna MÓDULOS (BASE / NUCLEO → COTIZADOR → CRM) →
//     AUTOMATIZACIÓN / DISTRIBUCIÓN. STOCK GENERAL ya no se dibuja: las
//     cantidades por sucursal viven dentro de LA BASE.
//   · ADELANTE: las 3 sucursales (Nueva Esperanza, La Paloma y
//     Saltos del Guairá) en fila frente a la Central, con sus líneas
//
// SOLO VISUAL: mismas props, permisos y callbacks que el orquestador
// anterior. Para usarlo, reemplazar src/components/viza/orquestador.tsx
// (el export sigue siendo `Orquestador`).
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Database, Calculator, Network, BarChart3, Lock, KeyRound, LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { accesosDeUsuario } from "@/lib/acceso-modulos";
import { CambiarContrasena } from "@/components/viza/cambiar-contrasena";

const SUCURSALES_CUADROS = ["NUEVA ESPERANZA", "KATUETE", "LA PALOMA", "SALTOS DEL GUAIRA"] as const;

const AZUL = "#155789";
const AZUL_OSC = "#0b2a4a";
const DORADO = "#D9B86B";
const C_COTIZ = "#34d399";
const C_CRM = "#f59e0b";
const C_DISTRI = "#a78bfa";
const FONT = "'Montserrat', sans-serif";

// Colores de las líneas (leyenda)
const L_PEDIDOS = "#38bdf8";
const L_FISICO = "#fb923c";
const L_SYNC = "#4ade80";
const L_PAGOS = "#a78bfa";
const L_POST = "#94a3b8";

interface AppUser {
  email: string;
  name?: string | null;
  role: string;
}

interface OrquestadorProps {
  user: AppUser;
  isSupremo?: boolean;
  onGoBase?: () => void;
  onGoSales: () => void;
  onGoCrm: () => void;
  onGoGestion?: () => void;
  onGoCompra?: () => void; // se conserva por compatibilidad: page.tsx todavía la pasa, ya no se dibuja en el Orquestador
}

const GLASS: CSSProperties = {
  background: "linear-gradient(160deg, rgba(20,70,150,0.55), rgba(7,25,60,0.88))",
  border: "1.5px solid rgba(56,160,255,0.65)",
  boxShadow: "0 0 26px rgba(56,160,255,0.28), inset 0 0 18px rgba(56,160,255,0.12)",
};

// Pedido del dueño: los carteles de CENTRAL y de las SUCURSALES van en el
// DORADO de VIZA (el mismo de los módulos) con la letra en el AZUL del logo.
// GLASS sigue siendo el azul de los paneles de fondo, no se toca.
const BANNER_DORADO: CSSProperties = {
  background: "linear-gradient(135deg, #b89853 0%, #D9B86B 55%, #efd89d 100%)",
  border: "1.5px solid #8a6d2f",
  boxShadow: "0 0 22px rgba(217,184,107,0.38), inset 0 0 18px rgba(255,255,255,0.30)",
};

// ─── Tarjeta de módulo / departamento (DORADO VIZA con letra NEGRA) ───
// Pedido del dueño: los cuadros del Orquestador (La Base, Stock General,
// Cotizador, CRM y los Departamentos) van en el DORADO de VIZA y con la
// escritura en NEGRO. El botón de la opción ya no hace falta: el cuadro
// entero es el botón.
function Tarjeta({
  icon,
  titulo,
  onClick,
  bloqueado = false,
  desarrollo = false,
  hint,
}: {
  icon: ReactNode;
  titulo: ReactNode;
  onClick?: () => void;
  bloqueado?: boolean;
  desarrollo?: boolean;
  hint?: string;
}) {
  // Pedido del dueño: DISTRIBUCIÓN/LOGÍSTICA queda en rojo, EN DESARROLLO
  // y sin acceso para nadie. Es solo visual: el módulo no se abre.
  const estilo: CSSProperties = desarrollo
    ? {
        background: "linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)",
        border: "1.5px solid #b91c1c",
        boxShadow: "0 0 22px rgba(185,28,28,0.28), inset 0 0 18px rgba(255,255,255,0.35)",
      }
    : {
        background: "linear-gradient(135deg, #b89853 0%, #D9B86B 55%, #efd89d 100%)",
        border: "1.5px solid #8a6d2f",
        boxShadow: "0 0 22px rgba(217,184,107,0.40), inset 0 0 18px rgba(255,255,255,0.30)",
      };
  const cuerpo = (
    <>
      <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: "rgba(0,0,0,0.22)" }} />
      <div
        className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center"
        style={{ background: "rgba(0,0,0,0.10)", border: "1px solid rgba(0,0,0,0.35)" }}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div
          className={`text-[12px] font-black leading-tight tracking-tight ${
            desarrollo ? "text-red-900" : "text-black"
          }`}
        >
          {titulo}
        </div>
        {!onClick && (
          <p className="mt-1 text-[9.5px] font-black tracking-widest">
            {desarrollo ? (
              <span className="inline-flex items-center gap-1 text-red-700">
                <Lock className="h-3 w-3" /> EN DESARROLLO · SIN ACCESO
              </span>
            ) : bloqueado ? (
              <span className="inline-flex items-center gap-1 text-black/70">
                <Lock className="h-3 w-3" /> SIN ACCESO
              </span>
            ) : (
              <span className="text-black/60">EN DESARROLLO</span>
            )}
          </p>
        )}
      </div>
    </>
  );
  const base = "relative overflow-hidden h-full w-full rounded-xl px-3 flex items-center gap-2.5 text-left";
  const title = desarrollo
    ? "Módulo en desarrollo — sin acceso para ningún usuario"
    : bloqueado
      ? "Sin acceso para tu tipo de usuario"
      : hint;
  return onClick ? (
    <button type="button" onClick={onClick} title={title} className={`group ${base} cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110`} style={estilo}>
      {cuerpo}
    </button>
  ) : (
    <div title={title} className={`${base} select-none ${desarrollo ? "opacity-100" : bloqueado ? "opacity-55 grayscale" : "opacity-90"}`} style={{ ...estilo, borderStyle: "dashed" }}>
      {cuerpo}
    </div>
  );
}

function GestionOperativaCard({ onClick, disabled }: { onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={"group relative w-full h-full rounded-[14px] text-white flex items-center justify-center transition-all " + (disabled ? "cursor-not-allowed opacity-55 saturate-50" : "cursor-pointer hover:-translate-y-[2px]")}
      style={{
        background: "linear-gradient(145deg, #1a2f4a 0%, #0e2238 55%, #091828 100%)",
        border: "1px solid " + (disabled ? "rgba(255,255,255,0.16)" : "rgba(217,184,107,0.7)"),
        boxShadow: disabled
          ? "0 8px 18px rgba(0,0,0,0.22)"
          : "0 10px 28px rgba(0,0,0,0.35), 0 0 0 1px rgba(217,184,107,0.18), 0 0 22px rgba(217,184,107,0.12)",
      }}
      title={disabled ? "Acceso exclusivo del administrador supremo" : "Abrir Gesti?n Operativa"}
    >
      <span
        className="absolute -top-2.5 px-3 py-0.5 rounded-full text-[9px] font-black tracking-[0.22em] text-[#1a1400]"
        style={{
          background: "linear-gradient(135deg, #b89853 0%, #f1d89b 50%, #D9B86B 100%)",
          boxShadow: "0 4px 12px rgba(217,184,107,0.45)",
        }}
      >
        ACCESO
      </span>
      <span className="text-[19px] font-black tracking-[0.08em]" style={{ color: disabled ? "rgba(255,255,255,0.72)" : "#f5e6b8", textShadow: disabled ? "none" : "0 2px 10px rgba(217,184,107,0.25)" }}>
        GESTI?N OPERATIVA
      </span>
      {disabled ? (
        <span className="absolute bottom-1.5 right-2 text-[8px] font-bold tracking-[0.14em] text-white/45 uppercase">Solo supremo</span>
      ) : null}
    </button>
  );
}

function BaseCard({ onClick }: { onClick?: () => void }) {
  return (
    <Tarjeta
      icon={<Database className="h-5 w-5" style={{ color: "#000" }} />}
      titulo={
        <>
          <div className="text-[12px] font-black text-black leading-none tracking-tight">BASE / NUCLEO</div>
        </>
      }
      onClick={onClick}
      bloqueado={!onClick}
      hint="abrir BASE / NUCLEO"
    />
  );
}
function CotizadorCard({ onClick }: { onClick: () => void }) {
  return (
    <Tarjeta
      icon={<Calculator className="h-5 w-5" style={{ color: "#000" }} />}
      titulo="COTIZADOR"
      onClick={onClick}
    />
  );
}
function CrmCard({ onClick }: { onClick: () => void }) {
  return (
    <Tarjeta
      icon={<BarChart3 className="h-5 w-5" style={{ color: "#000" }} />}
      titulo="CRM"
      onClick={onClick}
    />
  );
}
function DistriCard() {
  return (
    <Tarjeta
      icon={<Network className="h-5 w-5" style={{ color: "#b91c1c" }} />}
      titulo="DEPARTAMENTO DISTRIBUCIÓN/LOGÍSTICA"
      bloqueado
      desarrollo
      hint="Módulo en desarrollo — sin acceso para ningún usuario"
    />
  );
}
// Cartel de sucursal (como los banners del ejemplo)
function SucursalBanner({ nombre }: { nombre: string }) {
  return (
    <div className="h-full w-full rounded-xl px-4 flex items-center justify-center text-center gap-2.5 select-none" style={BANNER_DORADO} title={`${nombre} — stock controlado por el Departamento Distribución/Logística`}>
      <div className="min-w-0">
        <p className="text-[12px] font-black leading-tight" style={{ color: AZUL }}>SUCURSAL {nombre}</p>
        <p className="text-[9px] font-bold tracking-widest mt-0.5" style={{ color: AZUL_OSC }}>
          SHOWROOM + DEPÓSITO · PRÓXIMAMENTE
        </p>
      </div>
    </div>
  );
}

// Cartel de la Casa Central: va arriba de la fachada real y aclara que la
// Central está en el primer piso y abajo está el salón de Katuete.
function CentralBanner() {
  return (
    <div
      className="h-full w-full rounded-xl px-4 flex items-center justify-center text-center gap-2.5 select-none"
      style={BANNER_DORADO}
      title="CASA CENTRAL — Central en el primer piso + Salón Katuete en planta baja"
    >
      <div className="min-w-0">
        <p className="text-[12px] font-black leading-tight" style={{ color: AZUL }}>CENTRAL · PRIMER PISO</p>
        <p className="text-[9px] font-bold tracking-widest mt-0.5" style={{ color: AZUL_OSC }}>
          + SALÓN KATUETE
        </p>
      </div>
    </div>
  );
}

// ─── Edificio isométrico dibujado en SVG (sucursales) ───
// La Casa Central ya no usa este dibujo: muestra la fachada REAL de la
// sucursal de Katuete (public/orquestador/central-viza-home.webp).
function Edificio({ x, y, s = 1, h = 56, pisos = 1 }: { x: number; y: number; s?: number; h?: number; pisos?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* plataforma */}
      <polygon points={`0,${h - 70} 140,${h} 0,${h + 70} -140,${h}`} fill="#101d36" stroke="#3b82f6" strokeOpacity="0.8" strokeWidth="1.5" filter="url(#glow)" />
      <polygon points={`0,${h - 58} 120,${h} 0,${h + 58} -120,${h}`} fill="#1a2a48" opacity="0.8" />
      {Array.from({ length: pisos }, (_, i) => {
        // Cada piso se apoya en el techo del anterior (dy = -h * i).
        const dy = -h * i;
        const arriba = i === pisos - 1;
        const paredIzq = i === 0 ? "#cfd9e8" : "#e4ebf5";
        const paredDer = i === 0 ? "#8fa3bd" : "#9fb2c9";
        const techo = i === 0 ? "#dbe3ee" : "#e8eef7";
        const techoInt = i === 0 ? "#5b6b82" : "#64748b";
        return (
          <g key={i}>
            {/* cara izquierda */}
            <g transform={`translate(-120 ${dy}) matrix(1 0.5 0 1 0 0)`}>
              <rect width="120" height={h} fill={paredIzq} />
              <rect x="8" y="6" width="104" height="16" fill="#1d4ed8" />
              <text x="60" y="18" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff" fontFamily={FONT}>VIZA HOME</text>
              {[0, 1, 2, 3].map((w) => (
                <rect key={w} x={10 + w * 27} y="28" width="19" height={h - 36} fill="#f6c36a" opacity="0.9" stroke="#1e3a8a" strokeWidth="1.5" />
              ))}
            </g>
            {/* cara derecha */}
            <g transform={`translate(0 ${60 + dy}) matrix(1 -0.5 0 1 0 0)`}>
              <rect width="120" height={h} fill={paredDer} />
              {[0, 1, 2].map((w) => (
                <rect key={w} x={8 + w * 36} y="14" width="26" height={h - 24} fill="#1e3a8a" opacity="0.9" stroke="#e2e8f0" strokeWidth="1" />
              ))}
            </g>
            {/* techo del piso */}
            <polygon points={`0,${-60 + dy} 120,${dy} 0,${60 + dy} -120,${dy}`} fill={techo} stroke="#94a3b8" strokeWidth="1" />
            <polygon points={`0,${-42 + dy} 86,${dy} 0,${42 + dy} -86,${dy}`} fill={techoInt} />
            {arriba && (
              <g transform={`translate(-6 ${dy - 4})`}>
                {[0, 1, 2, 3].map((w) => (
                  <rect key={w} x={(w % 2) * 8} y={Math.floor(w / 2) * 8} width="6" height="6" fill={DORADO}>
                    <animate attributeName="opacity" values="0.5;1;0.5" dur="2.6s" begin={`${w * 0.3}s`} repeatCount="indefinite" />
                  </rect>
                ))}
              </g>
            )}
          </g>
        );
      })}
      {/* camioneta en el patio */}
      <g transform={`translate(34 ${h + 30})`}>
        <polygon points="0,0 34,17 34,29 0,12" fill="#2563eb" />
        <polygon points="34,17 46,11 46,23 34,29" fill="#1e3a8a" />
        <polygon points="0,0 12,-6 46,11 34,17" fill="#e2e8f0" />
      </g>
    </g>
  );
}

// ─── Líneas de flujo ───
function Flecha({ id, color }: { id: string; color: string }) {
  return (
    <marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 9 5 L 0 9 z" fill={color} />
    </marker>
  );
}

type Estilo = "pedidos" | "fisico" | "sync" | "pagos" | "post";
const COLORES: Record<Estilo, string> = { pedidos: L_PEDIDOS, fisico: L_FISICO, sync: L_SYNC, pagos: L_PAGOS, post: L_POST };
const DASH: Record<Estilo, string | undefined> = { pedidos: undefined, fisico: "9 6", sync: "2 7", pagos: undefined, post: "14 5" };

function Linea({ d, t, ida = true }: { d: string; t: Estilo; ida?: boolean }) {
  const c = COLORES[t];
  const dash = DASH[t];
  return (
    <g>
      <path d={d} fill="none" stroke={c} strokeOpacity="0.25" strokeWidth="7" strokeLinecap="round" filter="url(#glow)" />
      <path d={d} fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={dash} markerEnd={`url(#f-${t})`} markerStart={ida ? undefined : `url(#f-${t})`}>
        {dash && <animate attributeName="stroke-dashoffset" from="30" to="0" dur="1.8s" repeatCount="indefinite" />}
      </path>
      {!dash && (
        <circle r="3.5" fill={c}>
          <animateMotion dur="3s" repeatCount="indefinite" path={d} />
        </circle>
      )}
    </g>
  );
}

// ─── Lienzo escalable ───
const W = 1340;
const H = 940;
type Rect = { x: number; y: number; w: number; h: number };
const place = (r: Rect): CSSProperties => ({ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h });

const R = {
  // Pedido del dueño: BASE / NUCLEO ocupa el lugar que antes tenía
  // STOCK GENERAL, arriba de la columna de MÓDULOS DEL SISTEMA.
  panelMod: { x: 16, y: 8, w: 300, h: 282 },
  base: { x: 32, y: 44, w: 268, h: 70 },
  // Gestión Operativa: al lado DERECHO de BASE / NUCLEO (pedido del dueño).
  gestionOp: { x: 332, y: 44, w: 268, h: 70 },
  cotiz: { x: 32, y: 124, w: 268, h: 70 },
  crm: { x: 32, y: 204, w: 268, h: 70 },
  // Mismo ancho y estilo que el panel de módulos, justo debajo.
  // El panel de automatización ya no aloja el Departamento de Compra
  // (pedido del dueño: se eliminó del Orquestador), así que se achica
  // a una sola tarjeta.
  panelAuto: { x: 16, y: 300, w: 300, h: 120 },
  distri: { x: 32, y: 336, w: 268, h: 64 },
  // Katuete es la CASA CENTRAL. Ya no se dibuja con el edificio isométrico
  // genérico: el centro y arriba va la FACHADA REAL de la sucursal (foto con
  // fondo transparente). Las otras 3 sucursales van adelante, en una fila.
  // Cartel arriba de la Casa Central.
  centralBanner: { x: 630, y: 150, w: 300, h: 56 },
  neBanner: { x: 230, y: 600, w: 300, h: 56 },
  lpBanner: { x: 610, y: 600, w: 300, h: 56 },
  sgBanner: { x: 990, y: 600, w: 300, h: 56 },
};

function Escenario({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ajustar = () => {
      const ancho = el.clientWidth;
      if (ancho > 0) setEscala(Math.min(1, ancho / W));
    };
    ajustar();
    const ro = new ResizeObserver(ajustar);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="hidden lg:block w-full" style={{ height: H * escala }}>
      <div style={{ position: "relative", width: W, height: H, transform: `scale(${escala})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

function Conector({ color = DORADO }: { color?: string }) {
  return <div className="mx-auto h-7 w-0.5 rounded" style={{ background: `linear-gradient(${color}, ${color}55)`, boxShadow: `0 0 10px ${color}66` }} />;
}

// ─── Casa Central: fachada real sobre una plataforma isométrica ───
// La foto de la sucursal se apoya en el mismo tipo de plataforma que usan
// las sucursales del dibujo (rombo azul). Así queda "medio 3D", a escala y
// apenas más grande que una sucursal: no un cartel gigante.
const CENTRAL_W = 500;
// La foto mide 1200x335: se mantiene la proporción exacta para no deformarla.
const CENTRAL_H = Math.round((CENTRAL_W * 335) / 1200); // 140
function CasaCentral({ cx = 780, base = 450 }: { cx?: number; base?: number }) {
  return (
    <g>
      {/* halo de luz en el piso */}
      <ellipse cx={cx} cy={base + 18} rx={300} ry={40} fill="url(#centralGlow)">
        <animate attributeName="opacity" values="0.55;1;0.55" dur="5s" repeatCount="indefinite" />
      </ellipse>
      {/*sin plataforma: el dueño quiere la fachada recortada sobre el fondo, sin la "vereda" isométrica que la rodeaba*/}
      {/* fachada real de Katuete (foto recortada, fondo transparente) */}
      <image
        href="/orquestador/central-viza-home.webp"
        x={cx - CENTRAL_W / 2}
        y={base - CENTRAL_H}
        width={CENTRAL_W}
        height={CENTRAL_H}
        preserveAspectRatio="xMidYMid meet"
      />
    </g>
  );
}

export function Orquestador({ user, isSupremo: isSupremoProp, onGoBase, onGoSales, onGoCrm, onGoGestion }: OrquestadorProps) {
  const inicial = (user.name || user.email).charAt(0).toUpperCase();
  // Pedido del dueño: CAMBIAR CONTRASEÑA y CERRAR SESIÓN viven SOLAMENTE al
  // lado del usuario en este header del Orquestador, para TODOS los roles.
  const [cambiarContrasenaOpen, setCambiarContrasenaOpen] = useState(false);
  const accesos = accesosDeUsuario(user);
  const esSupremo = isSupremoProp ?? accesos.esSupremo;
  const logout = () => { void signOut({ callbackUrl: "/" }); };
  // Pedido del dueño (cambio visual): la descripción del TIPO de usuario NO se
  // muestra debajo del nombre en el Orquestador. Queda únicamente visible para
  // el SUPREMO dentro de GESTIÓN DE ACCESOS. Permisos y roles sin cambios.

  return (
    <div
      className="relative min-h-screen flex flex-col overflow-x-clip"
      style={{
        fontFamily: FONT,
        // Pedido del dueño: fondo NEGRO puro. Se van los radiales azules que
        // teñían la pantalla; el Orquestador queda sobre negro y las tarjetas
        // doradas/azules siguen contrastando igual.
        background: "#000000",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
        }}
      />

      {/* ─── Barra superior ─── */}
      {/* Barra superior */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-black/80 backdrop-blur">
        <div className="relative max-w-[1400px] mx-auto flex flex-wrap items-center gap-3 px-4 md:px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl flex items-center justify-center text-sm font-black shadow-lg shrink-0" style={{ background: "linear-gradient(135deg, #b89853 0%, #D9B86B 100%)", color: AZUL_OSC }}>
              {inicial}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-white/50 font-medium">Bienvenido</p>
              <p className="text-sm font-bold text-[#D9B86B] truncate">{user.name}</p>
            </div>
          </div>

          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 hidden md:flex flex-col items-center">
            <p className="text-[22px] font-black tracking-[0.22em] leading-none" style={{ background: "linear-gradient(180deg, #f3dfa8 0%, #d9b86b 50%, #D9B86B 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
              VIZA HOME
            </p>
            <p className="text-[8px] font-bold tracking-[0.35em] text-white/40 mt-1">SISTEMA ORQUESTADOR</p>
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => setCambiarContrasenaOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 text-white/70 hover:text-white hover:bg-white/10 transition-colors text-[10px] font-bold tracking-wide" title="Cambiar contraseña">
              <KeyRound size={13} />
              <span className="hidden sm:inline">CONTRASEÑA</span>
            </button>
            <button type="button" onClick={logout} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-400/40 text-red-200 hover:text-white hover:bg-red-500/20 transition-colors text-[10px] font-bold tracking-wide" title="Cerrar sesión">
              <LogOut size={13} />
              <span className="hidden sm:inline">CERRAR SESIÓN</span>
            </button>
          </div>

        </div>
      </header>

      <CambiarContrasena
        email={user.email}
        open={cambiarContrasenaOpen}
        onClose={() => setCambiarContrasenaOpen(false)}
      />

      <main className="relative z-10 flex-1 flex flex-col items-center pt-4 pb-10">
        {/* ═══ ECOSISTEMA (pantallas grandes) ═══ */}
        <Escenario>
          <svg width={W} height={H} className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <defs>
              <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="4" />
              </filter>
              {/* Halo azul que apoya la fachada real de la Casa Central. */}
              <radialGradient id="centralGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.40" />
                <stop offset="55%" stopColor="#2563eb" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
              </radialGradient>
              {(Object.keys(COLORES) as Estilo[]).map((t) => (
                <Flecha key={t} id={`f-${t}`} color={COLORES[t]} />
              ))}
            </defs>

            {/* Las 3 sucursales, adelante y en fila. La Casa Central (centro
                y arriba) se muestra aparte con la FACHADA REAL de Katuete. */}
            <Edificio x={380} y={760} />
            <Edificio x={760} y={760} />
            <Edificio x={1140} y={760} />

            {/* Nueva Esperanza → Central */}
            <Linea d="M 530 612 C 570 600, 592 520, 626 452" t="pedidos" ida={false} />
            <Linea d="M 530 630 C 575 620, 606 545, 640 470" t="fisico" ida={false} />
            <Linea d="M 530 648 C 582 640, 620 570, 654 481" t="sync" ida={false} />
            {/* La Paloma → Central */}
            <Linea d="M 680 600 C 708 570, 740 535, 756 500" t="pedidos" ida={false} />
            <Linea d="M 780 600 L 780 498" t="fisico" ida={false} />
            <Linea d="M 860 600 C 832 570, 812 535, 804 500" t="sync" ida={false} />
            {/* Saltos del Guairá → Central */}
            <Linea d="M 990 612 C 950 600, 928 520, 934 452" t="pedidos" ida={false} />
            <Linea d="M 990 630 C 945 620, 914 545, 920 470" t="fisico" ida={false} />
            <Linea d="M 990 648 C 938 640, 900 570, 906 481" t="sync" ida={false} />

            {/* Módulos (columna izquierda) → Central: la primera línea sale
                de BASE / NUCLEO, que ocupa el lugar de Stock General. */}
            <Linea d="M 308 79 C 395 130, 470 270, 524 396" t="pedidos" ida={false} />
            <Linea d="M 308 159 C 400 200, 480 300, 527 418" t="pagos" ida={false} />
            <Linea d="M 308 239 C 405 275, 490 330, 530 440" t="post" ida={false} />

            {/* Casa Central: fachada REAL de la sucursal de Katuete sobre
                plataforma isométrica, a escala con las sucursales. */}
            <CasaCentral />
          </svg>

          {/* Columna izquierda: BASE / NUCLEO abre MÓDULOS DEL SISTEMA,
              seguida de COTIZADOR y CRM; abajo AUTOMATIZACIÓN / INTEGRACIÓN */}
          <div className="rounded-3xl" style={{ ...place(R.panelMod), ...GLASS }} />
          <p style={{ position: "absolute", left: R.panelMod.x, top: 20, width: R.panelMod.w }} className="text-center text-[13px] font-black tracking-[0.18em] text-white">
            MÓDULOS DEL SISTEMA
          </p>
          <div style={place(R.base)}><BaseCard onClick={onGoBase} /></div>
          <div style={place(R.gestionOp)}><GestionOperativaCard onClick={esSupremo ? onGoGestion : undefined} disabled={!esSupremo || !onGoGestion} /></div>
          <div style={place(R.cotiz)}><CotizadorCard onClick={onGoSales} /></div>
          <div style={place(R.crm)}><CrmCard onClick={onGoCrm} /></div>

          <div className="rounded-3xl" style={{ ...place(R.panelAuto), ...GLASS }} />
          <p style={{ position: "absolute", left: R.panelAuto.x, top: 312, width: R.panelAuto.w }} className="text-center text-[11px] font-black tracking-[0.16em] text-white">
            AUTOMATIZACIÓN / INTEGRACIÓN
          </p>
          <div style={place(R.distri)}><DistriCard /></div>

          {/* Cartel arriba de la Casa Central */}
          <div style={place(R.centralBanner)}><CentralBanner /></div>

          {/* Sucursales (adelante, en fila frente a la Central) */}
          <div style={place(R.neBanner)}><SucursalBanner nombre="NUEVA ESPERANZA" /></div>
          <div style={place(R.lpBanner)}><SucursalBanner nombre="LA PALOMA" /></div>
          <div style={place(R.sgBanner)}><SucursalBanner nombre="SALTOS DEL GUAIRA" /></div>
        </Escenario>

        {/* ═══ CELULAR / TABLET ═══ */}
        <div className="lg:hidden w-full max-w-md px-4 sm:px-6">
          <div className="h-[76px]"><BaseCard onClick={onGoBase} /></div>
          <div className="mt-2.5 h-[76px]"><GestionOperativaCard onClick={esSupremo ? onGoGestion : undefined} disabled={!esSupremo || !onGoGestion} /></div>
          <Conector />
          <div className="h-[76px]"><CotizadorCard onClick={onGoSales} /></div>
          <Conector color={C_COTIZ} />
          <div className="h-[76px]"><CrmCard onClick={onGoCrm} /></div>
          <Conector color={C_CRM} />
          <div className="h-[76px]"><DistriCard /></div>
          <Conector color={C_DISTRI} />
          <div className="grid grid-cols-1 gap-2.5">
            {SUCURSALES_CUADROS.map((nombre) => (
              <div key={nombre} className="h-[60px]"><SucursalBanner nombre={nombre} /></div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
