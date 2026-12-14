"use client";

// Actualizar datos del Pedido Especial desde GESTION OPERATIVA.
// Antes este botón vivía dentro de la pantalla Pedido Especial con el
// nombre genérico "Actualizar". El dueño pidió mudarlo acá y nombrarlo
// claro: recarga proveedores, grupos, tipos, porcentajes y tasa desde
// la BASE, forzando el recálculo del mapa de porcentajes.
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

export function PedidoEspecialActualizarControl() {
  const [actualizando, setActualizando] = useState(false);

  const actualizar = async () => {
    if (actualizando) return;
    setActualizando(true);
    try {
      const [resConfig, resCatalogo, resTasa] = await Promise.all([
        fetch("/api/pedido-especial/config"),
        fetch("/api/pedido-especial/catalogo?actualizar=1"),
        fetch("/api/config-cambio"),
      ]);
      if (!resConfig.ok || !resCatalogo.ok || !resTasa.ok) {
        throw new Error("No se pudieron recargar los datos");
      }
      const [config, catalogo] = await Promise.all([
        resConfig.json().catch(() => ({})),
        resCatalogo.json().catch(() => ({})),
      ]);
      const proveedores = Array.isArray(catalogo?.proveedores)
        ? catalogo.proveedores.length
        : 0;
      const combinaciones = Array.isArray(config?.combinaciones)
        ? config.combinaciones.length
        : 0;
      toast.success(
        `Pedido Especial actualizado: ${proveedores} proveedores y ${combinaciones} combinaciones de la BASE`
      );
    } catch {
      toast.error("No se pudo actualizar el Pedido Especial. Probá de nuevo.");
    } finally {
      setActualizando(false);
    }
  };

  return (
    <button
      onClick={actualizar}
      disabled={actualizando}
      className="h-7 px-2.5 rounded-lg text-white font-bold text-[11px] flex items-center gap-1 hover:brightness-110 transition-colors disabled:opacity-60"
      style={{ background: "linear-gradient(135deg, #155789 0%, #0d3d5e 100%)" }}
      title="Recargar proveedores, grupos, tipos, porcentajes y tasa del Pedido Especial desde la BASE"
    >
      <RefreshCw className={`h-3 w-3 ${actualizando ? "animate-spin" : ""}`} />
      {actualizando
        ? "ACTUALIZANDO PEDIDO ESPECIAL…"
        : "ACTUALIZAR DATOS DEL PEDIDO ESPECIAL"}
    </button>
  );
}
