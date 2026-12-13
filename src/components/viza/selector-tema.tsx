"use client";

// ─── SELECTOR DE TEMA ORIGINAL / DARK (pedido del dueño) ───
// Píldora compacta azul marino y dorada, la misma en LA BASE y en el CRM.
// El modo DARK cambia SOLO el fondo de la pantalla; tarjetas, tabla y
// celdas quedan con los colores originales. La preferencia se guarda en
// localStorage con la MISMA clave en ambas pantallas, así el tema elegido
// en una se respeta en la otra.
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export const CLAVE_TEMA = "viza-base-tema";
export const FONDO_DARK =
  "linear-gradient(180deg, #0b1220 0%, #0d1526 45%, #101a30 100%)";

export function useTemaOscuro() {
  const [temaOscuro, setTemaOscuro] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(CLAVE_TEMA) === "dark") {
        setTemaOscuro(true);
      }
    } catch {
      // Sin localStorage: arranca en el modo original.
    }
  }, []);
  const cambiarTema = (oscuro: boolean) => {
    setTemaOscuro(oscuro);
    try {
      window.localStorage.setItem(CLAVE_TEMA, oscuro ? "dark" : "original");
    } catch {
      // Preferencia no persistida: el cambio sigue en esta sesión.
    }
  };
  return { temaOscuro, cambiarTema };
}

export function SelectorTema({
  temaOscuro,
  onCambiar,
}: {
  temaOscuro: boolean;
  onCambiar: (oscuro: boolean) => void;
}) {
  const segmento = (activo: boolean) =>
    activo
      ? {
          background: "linear-gradient(135deg, #b89853 0%, #D9B86B 100%)",
          color: "#0d3d5e",
        }
      : { background: "transparent", color: "rgba(255,255,255,0.65)" };

  return (
    <span
      className="inline-flex items-center h-7 p-0.5 rounded-full shrink-0"
      style={{
        background: "linear-gradient(135deg, #0d3d5e 0%, #155789 100%)",
        border: "1px solid #b89853",
        boxShadow: "0 2px 8px rgba(13,61,94,0.30)",
      }}
      title="Tema: ORIGINAL o DARK (solo cambia el fondo)"
    >
      <button
        type="button"
        onClick={() => onCambiar(false)}
        className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[10px] font-black tracking-wide transition-all"
        style={segmento(!temaOscuro)}
      >
        <Sun className="h-3 w-3" />
        ORIGINAL
      </button>
      <button
        type="button"
        onClick={() => onCambiar(true)}
        className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[10px] font-black tracking-wide transition-all"
        style={segmento(temaOscuro)}
      >
        <Moon className="h-3 w-3" />
        DARK
      </button>
    </span>
  );
}
