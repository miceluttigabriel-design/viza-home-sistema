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

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Great_Vibes } from "next/font/google";

const fuenteNavidad = Great_Vibes({ weight: "400", subsets: ["latin"] });
const NavidadCtx = createContext(false);
import type { CSSProperties, ReactNode } from "react";
import { Database, Calculator, Network, BarChart3, Lock, KeyRound, LogOut, Settings } from "lucide-react";
import { signOut } from "next-auth/react";
import { accesosDeUsuario } from "@/lib/acceso-modulos";
import { CambiarContrasena } from "@/components/viza/cambiar-contrasena";
import { ESQUINA_TL, ESQUINA_TR, ESQUINA_BL, ESQUINA_BR } from "@/components/viza/navidad-esquinas";

const SUCURSALES_CUADROS = ["NUEVA ESPERANZA", "KATUETE", "LA PALOMA", "SALTOS DEL GUAIRA"] as const;

// ─── ÉPOCA DE NATAL (pedido del dueño 2026-12-25) ─────────────────────
// Del 1 de diciembre al 6 de enero el Orquestador se decora solo: nieve
// cayendo, título "Feliz Natal, equipe Viza Home", sucursales con nieve
// en el techo, guirnalda de luces, corona y arbolito — manteniendo el
// dibujo original de cada sucursal, solo decorado. Fuera de época,
// la pantalla vuelve a ser la de siempre sin tocar nada.
function esEpocaNavidad(ahora = new Date()): boolean {
  const mes = ahora.getMonth();
  return mes === 11 || (mes === 0 && ahora.getDate() <= 6);
}

// Nieve cayendo sobre toda la pantalla (solo visual, no tapa clicks).
// Copos deterministas (sin Math.random en render) con vaivén lateral.
const COPOS = Array.from({ length: 150 }, (_, i) => {
  const semilla = (i * 2654435761) % 1000;
  return {
    left: (semilla % 100) + ((i * 37) % 10) / 10,
    size: 4 + (semilla % 7),
    dur: 7 + (semilla % 9),
    delay: -((semilla % 140) / 10),
    sway: 18 + (semilla % 42),
    opacity: 0.55 + ((semilla % 45) / 100),
  };
});

function NieveNavidad() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-50" aria-hidden="true">
      <style>{`
        @keyframes viza-nieve-cae {
          0% { transform: translate3d(0, -6vh, 0); }
          100% { transform: translate3d(var(--vaiven, 24px), 106vh, 0); }
        }
        @keyframes viza-luz-navidad {
          0%, 100% { opacity: 0.35; }
          50% { opacity: 1; }
        }
        .viza-copo {
          position: absolute;
          top: 0;
          border-radius: 9999px;
          background: radial-gradient(circle, #ffffff 0%, rgba(255,255,255,0.55) 60%, transparent 100%);
          animation: viza-nieve-cae linear infinite;
          will-change: transform;
        }
      `}</style>
      {COPOS.map((c, i) => (
        <span
          key={i}
          className="viza-copo"
          style={
            {
              left: `${c.left}%`,
              width: c.size,
              height: c.size,
              opacity: c.opacity,
              animationDuration: `${c.dur}s`,
              animationDelay: `${c.delay}s`,
              "--vaiven": `${c.sway}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

// Moño rojo de Navidad (como los de las referencias) para los carteles.
function MonoNavidad({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 48 34" className={className} style={style} aria-hidden="true">
      <path d="M24 15 C14 4, 3 4, 4 13 C5 21, 15 20, 24 16 Z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="1" />
      <path d="M24 15 C34 4, 45 4, 44 13 C43 21, 33 20, 24 16 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1" />
      <path d="M22 18 L17 32 L22 29 L25 33 L26 18 Z" fill="#991b1b" />
      <circle cx="24" cy="15.5" r="3.4" fill="#7f1d1d" stroke="#fca5a5" strokeWidth="0.8" />
    </svg>
  );
}

// Título de la época, arriba del ecosistema (estilo de la preview
// aprobada por el dueño 2026-12-25: dorado elegante, lazos y ornamento).
function TituloNavidad() {
  return (
    <div className="relative z-20 flex flex-col items-center text-center px-4 pt-1 pb-1 select-none">
      <p
        className={`${fuenteNavidad.className} text-[58px] sm:text-[84px] leading-none`}
        style={{
          background: "linear-gradient(180deg, #fff7e0 0%, #f6e3ac 35%, #e3c476 60%, #b89853 100%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          filter: "drop-shadow(0 3px 14px rgba(227,196,118,0.45))",
          padding: "0 0.18em",
        }}
      >
        Feliz Natal
      </p>
      <div className="mt-1 flex items-center gap-3" aria-hidden="true">
        <span className="h-px w-16 sm:w-24" style={{ background: "linear-gradient(90deg, transparent, #d9b86b)" }} />
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#e3c476" strokeWidth="1.6" strokeLinecap="round">
          <path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10M12 2l-2.5 3M12 2l2.5 3M12 22l-2.5-3M12 22l2.5-3" />
        </svg>
        <span className="h-px w-16 sm:w-24" style={{ background: "linear-gradient(90deg, #d9b86b, transparent)" }} />
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <MonoNavidad className="h-6 w-9 -rotate-12" />
        <p className="text-[12px] sm:text-[14px] font-bold uppercase tracking-[0.42em] text-amber-100/95">
          Equipe Viza Home
        </p>
        <MonoNavidad className="h-6 w-9 rotate-12" />
      </div>
      {/* guirnalda de lucecitas bajo el título */}
      <div className="mt-2.5 flex items-center gap-2.5" aria-hidden="true">
        {["#dc2626", "#f59e0b", "#22c55e", "#facc15", "#dc2626", "#22c55e", "#f59e0b", "#dc2626", "#facc15", "#22c55e", "#dc2626"].map((c, i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: c, boxShadow: `0 0 8px ${c}`, animation: `viza-luz-navidad 1.6s ease-in-out ${i * 0.16}s infinite` }}
          />
        ))}
      </div>
    </div>
  );
}

// Marco de Navidad de la preview aprobada: ramas de pino con bolas rojas
// y doradas, bayas y lucecitas en las cuatro esquinas de la pantalla.
// Solo decoración (pointer-events-none), no tapa ni mueve nada.
function EsquinaNavidad({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const agujas = Array.from({ length: 26 }, (_, i) => {
    const t = i / 25;
    const x = 8 + t * 150;
    const y = 6 + t * t * 92;
    const len = 34 - t * 14;
    return { x, y, x2: x - len * 0.55, y2: y + len };
  });
  const agujas2 = Array.from({ length: 20 }, (_, i) => {
    const t = i / 19;
    const x = 6 + t * t * 96;
    const y = 10 + t * 132;
    const len = 30 - t * 12;
    return { x, y, x2: x + len, y2: y - len * 0.4 };
  });
  return (
    <svg viewBox="0 0 190 170" className={className} style={style} aria-hidden="true">
      <defs>
        <radialGradient id="bolaRoja" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#fca5a5" />
          <stop offset="35%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </radialGradient>
        <radialGradient id="bolaDorada" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="40%" stopColor="#d9b86b" />
          <stop offset="100%" stopColor="#92600f" />
        </radialGradient>
      </defs>
      {agujas.map((a, i) => (
        <line key={`a${i}`} x1={a.x} y1={a.y} x2={a.x2} y2={a.y2} stroke={i % 3 === 0 ? "#22c55e" : "#166534"} strokeWidth="3.4" strokeLinecap="round" opacity="0.95" />
      ))}
      {agujas2.map((a, i) => (
        <line key={`b${i}`} x1={a.x} y1={a.y} x2={a.x2} y2={a.y2} stroke={i % 3 === 0 ? "#16a34a" : "#14532d"} strokeWidth="3.2" strokeLinecap="round" opacity="0.95" />
      ))}
      {/* nieve sobre las ramas */}
      {[[30, 14], [74, 22], [118, 40], [16, 58], [26, 104]].map(([x, y], i) => (
        <ellipse key={`n${i}`} cx={x} cy={y} rx="13" ry="4.5" fill="#ffffff" opacity="0.8" />
      ))}
      {/* bolas colgando */}
      <line x1="52" y1="10" x2="52" y2="34" stroke="#d9b86b" strokeWidth="1.4" />
      <circle cx="52" cy="52" r="18" fill="url(#bolaRoja)" />
      <circle cx="45" cy="44" r="5" fill="#ffffff" opacity="0.55" />
      <line x1="104" y1="16" x2="104" y2="36" stroke="#d9b86b" strokeWidth="1.4" />
      <circle cx="104" cy="51" r="15" fill="url(#bolaDorada)" />
      <circle cx="98" cy="44" r="4" fill="#ffffff" opacity="0.6" />
      <circle cx="30" cy="96" r="13" fill="url(#bolaRoja)" />
      <circle cx="25" cy="90" r="3.6" fill="#ffffff" opacity="0.55" />
      <circle cx="76" cy="86" r="10" fill="url(#bolaDorada)" />
      {/* bayas rojas */}
      {[[66, 70], [74, 78], [60, 80], [128, 66], [136, 74], [40, 128], [48, 136]].map(([x, y], i) => (
        <circle key={`ba${i}`} cx={x} cy={y} r="4" fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.7" />
      ))}
      {/* lucecitas cálidas */}
      {[[88, 34], [140, 52], [22, 76], [58, 116], [112, 84]].map(([x, y], i) => (
        <circle key={`l${i}`} cx={x} cy={y} r="3" fill="#fde68a">
          <animate attributeName="opacity" values="0.35;1;0.35" dur="1.8s" begin={`${i * 0.3}s`} repeatCount="indefinite" />
        </circle>
      ))}
    </svg>
  );
}

function MarcoNavidad({ soloAbajo = false }: { soloAbajo?: boolean } = {}) {
  // Esquinas recortadas de la preview aprobada por el dueño: pino real
  // con bolas rojas y doradas. La máscara radial funde el borde verde
  // de la foto con el fondo de la pantalla.
  const base = "pointer-events-none absolute z-20 w-[200px] sm:w-[290px] select-none";
  const mascara = (dir: string): CSSProperties => ({
    WebkitMaskImage: `radial-gradient(120% 120% at ${dir}, black 34%, transparent 92%)`,
    maskImage: `radial-gradient(120% 120% at ${dir}, black 34%, transparent 92%)`,
  });
  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden" aria-hidden="true">
      {!soloAbajo && <img src={ESQUINA_TL} alt="" className={`${base} left-0 top-0`} style={mascara("0% 0%")} />}
      {!soloAbajo && <img src={ESQUINA_TR} alt="" className={`${base} right-0 top-0`} style={mascara("100% 0%")} />}
      <img src={ESQUINA_BL} alt="" className={`${base} bottom-0 left-0`} style={mascara("0% 100%")} />
      <img src={ESQUINA_BR} alt="" className={`${base} bottom-0 right-0`} style={mascara("100% 100%")} />
    </div>
  );
}

// Guirnalda de luces de colores sobre un borde (SVG, puntos que titilan).
const LUCES_NAVIDAD = ["#dc2626", "#facc15", "#22c55e", "#f59e0b", "#38bdf8"];
function GuirnaldaLuces({ puntos, r = 3.2 }: { puntos: { x: number; y: number }[]; r?: number }) {
  return (
    <g aria-hidden="true">
      <polyline
        points={puntos.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="none"
        stroke="#14532d"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.9"
      />
      {puntos.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y + r + 1} r={r} fill={LUCES_NAVIDAD[i % LUCES_NAVIDAD.length]}>
          <animate attributeName="opacity" values="0.35;1;0.35" dur="1.7s" begin={`${(i % 7) * 0.22}s`} repeatCount="indefinite" />
        </circle>
      ))}
    </g>
  );
}

// Corona navideña con moño (SVG) para fachadas.
function CoronaNavidad({ x, y, r = 13 }: { x: number; y: number; r?: number }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      <circle r={r} fill="none" stroke="#166534" strokeWidth={r * 0.52} />
      <circle r={r} fill="none" stroke="#22c55e" strokeWidth={r * 0.22} strokeDasharray="3 5" opacity="0.8" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <circle
          key={a}
          cx={r * Math.cos((a * Math.PI) / 180)}
          cy={r * Math.sin((a * Math.PI) / 180)}
          r={r * 0.16}
          fill="#dc2626"
        />
      ))}
      <g transform={`translate(0 ${-r - 2}) scale(${r / 26})`}>
        <path d="M0 0 C-10 -9, -20 -8, -19 -1 C-18 5, -9 4, 0 1 Z" fill="#b91c1c" />
        <path d="M0 0 C10 -9, 20 -8, 19 -1 C18 5, 9 4, 0 1 Z" fill="#dc2626" />
        <circle r="3" fill="#7f1d1d" />
      </g>
    </g>
  );
}

// Arbolito de Navidad con estrella y bolas (SVG), al lado de la sucursal.
function ArbolNavidad({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} aria-hidden="true">
      <ellipse cx="0" cy="46" rx="30" ry="7" fill="#ffffff" opacity="0.85" />
      <rect x="-3.5" y="34" width="7" height="10" fill="#713f12" />
      <polygon points="0,-52 20,-16 -20,-16" fill="#14532d" />
      <polygon points="0,-38 26,2 -26,2" fill="#166534" />
      <polygon points="0,-20 32,24 -32,24" fill="#15803d" />
      <polygon points="0,-52 20,-16 8,-16 0,-40" fill="#ffffff" opacity="0.35" />
      {[
        [-9, -26, "#dc2626"], [8, -20, "#facc15"], [-14, -4, "#f59e0b"], [12, 0, "#dc2626"],
        [-6, 10, "#38bdf8"], [16, 14, "#facc15"], [-18, 16, "#dc2626"], [2, -34, "#facc15"],
      ].map(([cx, cy, c], i) => (
        <circle key={i} cx={cx as number} cy={cy as number} r="3" fill={c as string}>
          <animate attributeName="opacity" values="0.5;1;0.5" dur="1.9s" begin={`${i * 0.24}s`} repeatCount="indefinite" />
        </circle>
      ))}
      <path
        d="M0 -66 L3.2 -57.5 L12 -57.5 L5 -52 L7.6 -43.5 L0 -48.5 L-7.6 -43.5 L-5 -52 L-12 -57.5 L-3.2 -57.5 Z"
        fill="#facc15"
        stroke="#b45309"
        strokeWidth="0.8"
      >
        <animate attributeName="opacity" values="0.75;1;0.75" dur="2.2s" repeatCount="indefinite" />
      </path>
    </g>
  );
}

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

const GLASS_NAVIDAD: CSSProperties = {
  background: "linear-gradient(160deg, rgba(10,46,26,0.55), rgba(4,23,13,0.88))",
  border: "1.5px solid rgba(217,184,107,0.55)",
  boxShadow: "0 0 26px rgba(217,184,107,0.22), inset 0 0 18px rgba(217,184,107,0.08)",
};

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
  const navidad = useContext(NavidadCtx);
  const estilo: CSSProperties = navidad && !desarrollo
    ? {
        background: "linear-gradient(160deg, rgba(10,46,26,0.92), rgba(4,23,13,0.96))",
        border: "1.5px solid rgba(217,184,107,0.85)",
        boxShadow: "0 0 22px rgba(217,184,107,0.35), inset 0 0 18px rgba(217,184,107,0.10)",
      }
    : desarrollo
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
        className={`h-10 w-10 shrink-0 flex items-center justify-center ${navidad && !desarrollo ? "rounded-full [&_svg]:!text-[#e3c476]" : "rounded-xl"}`}
        style={
          navidad && !desarrollo
            ? { background: "rgba(217,184,107,0.10)", border: "1.5px solid rgba(217,184,107,0.85)" }
            : { background: "rgba(0,0,0,0.10)", border: "1px solid rgba(0,0,0,0.35)" }
        }
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div
          className={`text-[12px] font-black leading-tight tracking-tight ${
            desarrollo ? "text-red-900" : navidad ? "text-amber-50 [&_*]:!text-amber-50" : "text-black"
          }`}
        >
          {titulo}
        </div>
        {!onClick && (
          <p className="mt-1 text-[9.5px] font-black tracking-widest">
            {desarrollo ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-[8.5px] tracking-normal text-red-700">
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
  // Mismo estilo DORADO con letra negra que BASE / NUCLEO, COTIZADOR y CRM.
  // Solo el administrador supremo puede abrirla (sin acceso = apagada).
  return (
    <Tarjeta
      icon={<Settings className="h-5 w-5" style={{ color: "#000" }} />}
      titulo={<div className="text-[12px] font-black text-black leading-none tracking-tight">GESTION OPERATIVA</div>}
      onClick={disabled ? undefined : onClick}
      bloqueado={!!disabled}
      hint="abrir GESTION OPERATIVA"
    />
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
      titulo={<span className="text-[10.5px] leading-[1.05]">DEPARTAMENTO DISTRIBUCIÓN/LOGÍSTICA</span>}
      bloqueado
      desarrollo
      hint="Módulo en desarrollo — sin acceso para ningún usuario"
    />
  );
}
// Cartel de sucursal (como los banners del ejemplo)
function SucursalBanner({ nombre, navidad = false }: { nombre: string; navidad?: boolean }) {
  return (
    <div className="relative h-full w-full rounded-xl px-4 flex items-center justify-center text-center gap-2.5 select-none" style={BANNER_DORADO} title={`${nombre} — stock controlado por el Departamento Distribución/Logística`}>
      {navidad && <MonoNavidad className="absolute -top-3 -left-2 h-6 w-9 -rotate-12 drop-shadow" />}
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
function CentralBanner({ navidad = false }: { navidad?: boolean }) {
  // En Navidad la Central va sin la placa dorada (preview aprobada por
  // el dueño 2026-12-25); el resto del año el cartel sigue igual.
  if (navidad) return null;
  return (
    <div
      className="relative h-full w-full rounded-xl px-4 flex items-center justify-center text-center gap-2.5 select-none"
      style={BANNER_DORADO}
      title="CASA CENTRAL — Central en el primer piso + Salón Katuete en planta baja"
    >
      {navidad && <MonoNavidad className="absolute -top-3 -right-2 h-6 w-9 rotate-12 drop-shadow" />}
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
function Edificio({ x, y, s = 1, h = 56, pisos = 1, navidad = false }: { x: number; y: number; s?: number; h?: number; pisos?: number; navidad?: boolean }) {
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
      {navidad && (
        <g aria-hidden="true">
          {/* nieve sobre el techo y en la plataforma */}
          <polygon points={`0,${-60 - h * (pisos - 1)} 120,${-h * (pisos - 1)} 0,${60 - h * (pisos - 1)} -120,${-h * (pisos - 1)}`} fill="#ffffff" opacity="0.88" />
          <polygon points={`0,${h - 58} 120,${h} 0,${h + 58} -120,${h}`} fill="#ffffff" opacity="0.28" />
          {/* guirnalda de luces en el borde delantero del techo */}
          <GuirnaldaLuces
            puntos={[
              ...Array.from({ length: 7 }, (_, i) => ({ x: -120 + i * 20, y: -h * (pisos - 1) + i * 10 })),
              ...Array.from({ length: 6 }, (_, i) => ({ x: 20 + i * 20, y: 50 - h * (pisos - 1) - i * 10 })),
            ]}
          />
          {/* corona en la esquina de la fachada */}
          <CoronaNavidad x={0} y={h + 26} r={12} />
          {/* arbolito al lado de la sucursal */}
          <ArbolNavidad x={-104} y={h + 6} s={0.92} />
          <ArbolNavidad x={112} y={h + 18} s={0.62} />
        </g>
      )}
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
  panelMod: { x: 16, y: 8, w: 300, h: 362 },
  // Gestión Operativa: ARRIBA de BASE / NUCLEO, dentro de MÓDULOS DEL SISTEMA
  // (pedido del dueño).
  gestionOp: { x: 32, y: 44, w: 268, h: 70 },
  base: { x: 32, y: 124, w: 268, h: 70 },
  cotiz: { x: 32, y: 204, w: 268, h: 70 },
  crm: { x: 32, y: 284, w: 268, h: 70 },
  // Mismo ancho y estilo que el panel de módulos, justo debajo.
  // El panel de automatización ya no aloja el Departamento de Compra
  // (pedido del dueño: se eliminó del Orquestador), así que se achica
  // a una sola tarjeta.
  panelAuto: { x: 16, y: 380, w: 300, h: 120 },
  distri: { x: 32, y: 416, w: 268, h: 64 },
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
function CasaCentral({ cx = 780, base = 450, navidad = false }: { cx?: number; base?: number; navidad?: boolean }) {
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
      {navidad && (
        <g aria-hidden="true">
          {/* nieve en el piso frente a la fachada */}
          <ellipse cx={cx} cy={base + 16} rx={290} ry={26} fill="#ffffff" opacity="0.75" />
          {/* guirnalda de luces colgando sobre la fachada */}
          <GuirnaldaLuces
            r={3.6}
            puntos={Array.from({ length: 17 }, (_, i) => {
              const t = i / 16;
              return {
                x: cx - 230 + t * 460,
                y: base - CENTRAL_H - 6 + Math.sin(t * Math.PI) * 26,
              };
            })}
          />
          <CoronaNavidad x={cx} y={base - CENTRAL_H + 40} r={20} />
          <ArbolNavidad x={cx - 285} y={base - 40} s={1.55} />
          <ArbolNavidad x={cx + 285} y={base - 40} s={1.55} />
        </g>
      )}
    </g>
  );
}

// Navidad: la pantalla ES el cartel aprobado por el dueño, con un botón
// transparente sobre cada módulo. En computadora se usa la versión
// horizontal (entra entera, sin cortar); en celular, la vertical original.
type BotonCartel = { nombre: string; onClick?: () => void };
const CARTEL_ANCHO = { src: "/orquestador/navidad-cartel-ancho.webp", w: 2060, h: 1000, x: 84, ys: [320, 485, 650, 813] };
const CARTEL_ALTO = { src: "/orquestador/navidad-cartel.webp", w: 1173, h: 1466, x: 44, ys: [425, 590, 755, 918] };

function CartelNavidad({ cartel, botones, className, style }: { cartel: typeof CARTEL_ANCHO; botones: BotonCartel[]; className: string; style?: CSSProperties }) {
  return (
    <div className={`relative ${className}`} style={style}>
      <img
        src={cartel.src}
        alt="Feliz Natal, equipe Viza Home"
        width={cartel.w}
        height={cartel.h}
        fetchPriority="high"
        className="block w-full h-auto"
        // realce suave de calidad del cartel
        // (contraste/color, sin deformar la imagen)
        style={{
          WebkitMaskImage: "linear-gradient(90deg, transparent 0, black 2.5%, black 97.5%, transparent 100%)",
          maskImage: "linear-gradient(90deg, transparent 0, black 2.5%, black 97.5%, transparent 100%)",
          filter: "contrast(1.04) saturate(1.07) brightness(1.02)",
        }}
      />


      {/* fundido verde sobre los adornos superiores del cartel: el marco
          de las esquinas de la pantalla es el que se ve, como abajo */}
      <div className="pointer-events-none absolute left-0 top-0 h-[34%] w-[19%]" aria-hidden="true"
        style={{ background: "radial-gradient(90% 90% at 30% 25%, #0a2a16 55%, transparent 100%)" }} />
      <div className="pointer-events-none absolute right-0 top-0 h-[34%] w-[19%]" aria-hidden="true"
        style={{ background: "radial-gradient(90% 90% at 70% 25%, #0a2a16 55%, transparent 100%)" }} />
      {/* lineas de conexion animadas: modulos -> sucursales (estelas doradas) */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox={`0 0 ${cartel.w} ${cartel.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="estelaDorada" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f3d68a" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#f3d68a" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#f3d68a" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        {cartel.ys.map((y, i) => {
          const y1 = y + 61;
          const destinos = [360, 560, 760, 560];
          const y2 = destinos[i] ?? 560;
          const d = `M 430 ${y1} C 800 ${y1 + 130}, 1180 ${y2 + 150}, 1490 ${y2}`;
          return (
            <g key={i}>
              <path d={d} fill="none" stroke="#f3d68a" strokeWidth="4" strokeLinecap="round" strokeDasharray="10 12" opacity="0.55">
                <animate attributeName="stroke-dashoffset" from="160" to="0" dur="5s" repeatCount="indefinite" />
              </path>
              <circle r="8" fill="#fde68a">
                <animateMotion dur={`${4.5 + i}s`} repeatCount="indefinite" path={d} />
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.88;1" dur={`${4.5 + i}s`} repeatCount="indefinite" />
              </circle>
            </g>
          );
        })}
      </svg>
      {botones.map((b, i) => (
        <button
          key={b.nombre}
          type="button"
          aria-label={b.nombre}
          title={b.nombre}
          onClick={b.onClick}
          disabled={!b.onClick}
          className="absolute rounded-2xl transition-shadow enabled:cursor-pointer enabled:hover:shadow-[0_0_28px_rgba(243,214,138,0.8)] focus-visible:outline-2 focus-visible:outline-amber-200"
          style={{ left: `${(cartel.x / cartel.w) * 100}%`, width: `${(326 / cartel.w) * 100}%`, top: `${(cartel.ys[i] / cartel.h) * 100}%`, height: `${(123 / cartel.h) * 100}%` }}
        />
      ))}
    </div>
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
  const navidad = esEpocaNavidad();
  // Pedido del dueño (cambio visual): la descripción del TIPO de usuario NO se
  // muestra debajo del nombre en el Orquestador. Queda únicamente visible para
  // el SUPREMO dentro de GESTIÓN DE ACCESOS. Permisos y roles sin cambios.

  return (
    <NavidadCtx.Provider value={navidad}>
    <div
      className="relative min-h-screen flex flex-col overflow-x-clip"
      style={{
        fontFamily: FONT,
        // Pedido del dueño: fondo NEGRO puro. Se van los radiales azules que
        // teñían la pantalla; el Orquestador queda sobre negro y las tarjetas
        // doradas/azules siguen contrastando igual.
        // En época de Navidad el fondo negro pasa a verde oscuro
        // navideño (como las referencias); el resto del año, negro puro.
        background: navidad
          ? "radial-gradient(900px 480px at 50% 0%, rgba(217,184,107,0.20) 0%, transparent 60%), radial-gradient(1100px 620px at 50% -8%, #14532d 0%, #0a2e1a 42%, #04170d 78%, #020b06 100%)"
          : "#000000",
        // Mismo verde del borde del cartel, para que no se noten los costados.
        ...(navidad ? { background: "#0a2a16" } : {}),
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

      <main className={`relative z-10 flex-1 flex flex-col items-center ${navidad ? "justify-center" : "pt-4 pb-10"}`}>
        {navidad ? (
          (() => {
            const botones: BotonCartel[] = [
              { nombre: "Gestión Operativa", onClick: esSupremo ? onGoGestion : undefined },
              { nombre: "Base / Núcleo", onClick: onGoBase },
              { nombre: "Cotizador", onClick: onGoSales },
              { nombre: "CRM", onClick: onGoCrm },
            ];
            return (
              <>
                {/* entra entera: limitada por el ancho y por el alto libre bajo la barra */}
                <CartelNavidad cartel={CARTEL_ANCHO} botones={botones} className="hidden lg:block" style={{ width: "min(100%, calc((100dvh - 92px) * 2.06))" }} />
                <CartelNavidad cartel={CARTEL_ALTO} botones={botones} className="w-full max-w-[1000px] lg:hidden" />
                {/* marco de pino equilibrado en las 4 esquinas + nieve cayendo,
                    como la preview aprobada; la vineta suaviza las uniones */}
                <div
                  className="pointer-events-none fixed inset-0 z-10"
                  aria-hidden="true"
                  style={{ background: "radial-gradient(120% 90% at 50% 45%, transparent 55%, rgba(2,11,6,0.55) 100%)" }}
                />
                <MarcoNavidad />
                <NieveNavidad />
              </>
            );
          })()
        ) : (
          <>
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
            <Edificio x={380} y={760} navidad={navidad} />
            <Edificio x={760} y={760} navidad={navidad} />
            <Edificio x={1140} y={760} navidad={navidad} />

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
            <CasaCentral navidad={navidad} />
          </svg>

          {/* Columna izquierda: BASE / NUCLEO abre MÓDULOS DEL SISTEMA,
              seguida de COTIZADOR y CRM; abajo AUTOMATIZACIÓN / INTEGRACIÓN */}
          <div className="rounded-3xl" style={{ ...place(R.panelMod), ...(navidad ? GLASS_NAVIDAD : GLASS) }} />
          <p style={{ position: "absolute", left: R.panelMod.x, top: 20, width: R.panelMod.w }} className="text-center text-[13px] font-black tracking-[0.18em] text-white">
            MÓDULOS DEL SISTEMA
          </p>
          <div style={place(R.gestionOp)}><GestionOperativaCard onClick={esSupremo ? onGoGestion : undefined} disabled={!esSupremo || !onGoGestion} /></div>
          <div style={place(R.base)}><BaseCard onClick={onGoBase} /></div>
          <div style={place(R.cotiz)}><CotizadorCard onClick={onGoSales} /></div>
          <div style={place(R.crm)}><CrmCard onClick={onGoCrm} /></div>

          <div className="rounded-3xl" style={{ ...place(R.panelAuto), ...(navidad ? GLASS_NAVIDAD : GLASS) }} />
          <p style={{ position: "absolute", left: R.panelAuto.x, top: 392, width: R.panelAuto.w }} className="text-center text-[11px] font-black tracking-[0.16em] text-white">
            AUTOMATIZACIÓN / INTEGRACIÓN
          </p>
          <div style={place(R.distri)}><DistriCard /></div>

          {/* Cartel arriba de la Casa Central */}
          <div style={place(R.centralBanner)}><CentralBanner navidad={navidad} /></div>

          {/* Sucursales (adelante, en fila frente a la Central) */}
          <div style={place(R.neBanner)}><SucursalBanner nombre="NUEVA ESPERANZA" navidad={navidad} /></div>
          <div style={place(R.lpBanner)}><SucursalBanner nombre="LA PALOMA" navidad={navidad} /></div>
          <div style={place(R.sgBanner)}><SucursalBanner nombre="SALTOS DEL GUAIRA" navidad={navidad} /></div>
        </Escenario>

        {/* ═══ CELULAR / TABLET ═══ */}
        <div className="lg:hidden w-full max-w-md px-4 sm:px-6">
          <div className="h-[76px]"><GestionOperativaCard onClick={esSupremo ? onGoGestion : undefined} disabled={!esSupremo || !onGoGestion} /></div>
          <div className="mt-2.5 h-[76px]"><BaseCard onClick={onGoBase} /></div>
          <Conector />
          <div className="h-[76px]"><CotizadorCard onClick={onGoSales} /></div>
          <Conector color={C_COTIZ} />
          <div className="h-[76px]"><CrmCard onClick={onGoCrm} /></div>
          <Conector color={C_CRM} />
          <div className="h-[76px]"><DistriCard /></div>
          <Conector color={C_DISTRI} />
          <div className="grid grid-cols-1 gap-2.5">
            {SUCURSALES_CUADROS.map((nombre) => (
              <div key={nombre} className="h-[60px]"><SucursalBanner nombre={nombre} navidad={navidad} /></div>
            ))}
          </div>
        </div>
          </>
        )}
      </main>
    </div>
    </NavidadCtx.Provider>
  );
}
