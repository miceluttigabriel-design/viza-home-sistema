"use client";
import { useEffect, useRef } from "react";

// true solo si la pestana esta visible y hubo actividad (mouse, teclado,
// toque o scroll) en los ultimos 3 minutos. Sirve para no consultar la
// base de datos (Neon) cuando nadie esta usando la pantalla: asi la base
// puede dormirse y no gasta horas del plan.
export function useUsuarioActivoRef(minutosInactividad = 3) {
  const ultimaActividad = useRef(Date.now());
  useEffect(() => {
    const marcar = () => { ultimaActividad.current = Date.now(); };
    const eventos = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"] as const;
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true }));
    document.addEventListener("visibilitychange", marcar);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, marcar));
      document.removeEventListener("visibilitychange", marcar);
    };
  }, []);
  return () =>
    !document.hidden &&
    Date.now() - ultimaActividad.current < minutosInactividad * 60 * 1000;
}
