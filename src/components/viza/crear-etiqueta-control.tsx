"use client";

// ============================================================================
//  CREAR ETIQUETA - CONTROL EN GESTION OPERATIVA (botón + modal)
// ----------------------------------------------------------------------------
//  Pedido del dueño: el botón CREAR ETIQUETA vivía en la barra de LA BASE y
//  se mudó a GESTION OPERATIVA, donde solo entra el Supremo, para liberar
//  espacio en la Base. El modal y la lógica son los mismos de siempre
//  (Task 84); la API /api/products/labels sigue exigiendo supremo_admin.
//  Las etiquetas creadas se siguen viendo en la Base (filtros y menú de
//  cada fila): la Base las carga al abrirse, como siempre.
// ============================================================================

import { useEffect, useState } from "react";
import { Plus, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { EtiquetaCreada } from "@/lib/etiquetas";

export function CrearEtiquetaControl() {
  const [open, setOpen] = useState(false);
  const [creadas, setCreadas] = useState<EtiquetaCreada[]>([]);

  // Cargar las etiquetas creadas (para listarlas en el modal con su ×).
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await fetch("/api/products/labels");
        if (!res.ok) return;
        const data = await res.json();
        if (vivo && Array.isArray(data?.creadas)) setCreadas(data.creadas);
      } catch {
        // sin lista — el modal igual permite crear
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  return (
    <>
      <button
        id="btn-crear-etiqueta"
        onClick={() => setOpen(true)}
        className="h-7 px-2.5 rounded-lg text-white font-bold text-[11px] flex items-center gap-1 hover:brightness-110 transition-colors"
        style={{ background: "linear-gradient(135deg, #8a6d2f 0%, #b08a3e 100%)" }}
        title="Crear etiquetas nuevas de color (solo Supremo Usuario)"
      >
        <Tag className="h-3 w-3" />
        CREAR ETIQUETA
      </button>
      {open && (
        <ModalCrearEtiqueta
          onClose={() => setOpen(false)}
          creadas={creadas}
          onCreadas={(lista) => setCreadas(lista)}
        />
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// MODAL CREAR ETIQUETA (Task 84, pedido del dueño)
// Solo lo abre el supremo_admin (botón CREAR ETIQUETA de GESTION OPERATIVA).
// Crea etiquetas nuevas (nombre + color) que aparecen:
//   - en el menú de etiquetado de cada fila (bolita de color),
//   - en los filtros clickeables de la leyenda,
//   - y pintan la fila con su propio color.
// También lista las creadas con su × para borrarlas (al borrar, los
// productos que la tenían quedan sin etiqueta — lo hace el API).
// Las 4 fijas (verde/azul/dorado/rojo) NUNCA se tocan acá.
// ═══════════════════════════════════════════════════════════════
const PALETA_ETIQUETAS: string[] = [
  "#28A745", // verde
  "#007BFF", // azul
  "#FFC107", // dorado
  "#DC3545", // rojo
  "#6F42C1", // violeta
  "#E8590C", // naranja
  "#0CA678", // verde agua
  "#E64980", // rosa
  "#17A2B8", // celeste
  "#8B5E34", // marrón
  "#4B5563", // gris
  "#000000", // negro
];

function ModalCrearEtiqueta({
  onClose,
  creadas,
  onCreadas,
}: {
  onClose: () => void;
  creadas: EtiquetaCreada[];
  onCreadas: (lista: EtiquetaCreada[]) => void;
}) {
  // El padre monta este componente SOLO cuando el modal está abierto
  // ({modalEtiquetaOpen && ...}), así que los estados arrancan limpios en
  // cada apertura — sin effects de reset ni estados sincrónicos.
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState<string>(PALETA_ETIQUETAS[4]);
  const [ocupado, setOcupado] = useState(false);

  const crear = async () => {
    if (ocupado) return;
    if (!nombre.trim()) {
      toast.error("Poné un nombre para la etiqueta");
      return;
    }
    setOcupado(true);
    const toastId = toast.loading("Creando etiqueta...");
    try {
      const res = await fetch("/api/products/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: nombre.trim(), color }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo crear la etiqueta", { id: toastId });
        return;
      }
      toast.success(`Etiqueta "${data.etiqueta.nombre.toUpperCase()}" creada`, { id: toastId });
      onCreadas([...creadas, data.etiqueta].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setNombre("");
    } catch {
      toast.error("Error de red al crear la etiqueta", { id: toastId });
    } finally {
      setOcupado(false);
    }
  };

  const borrar = async (e: EtiquetaCreada) => {
    if (!window.confirm(
      `¿Borrar la etiqueta "${e.nombre.toUpperCase()}"?\n\nLos productos que la tenían quedan SIN etiqueta (igual que si se la sacaras a mano).`
    )) return;
    const toastId = toast.loading("Borrando etiqueta...");
    try {
      const res = await fetch(`/api/products/labels?id=${encodeURIComponent(e.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo borrar la etiqueta", { id: toastId });
        return;
      }
      toast.success(`Etiqueta "${e.nombre.toUpperCase()}" borrada`, { id: toastId });
      onCreadas(creadas.filter((x) => x.id !== e.id));
    } catch {
      toast.error("Error de red al borrar la etiqueta", { id: toastId });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[99990] flex items-center justify-center p-4"
      style={{ background: "rgba(28, 25, 23, 0.45)" }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto"
        onClick={(ev) => ev.stopPropagation()}
      >
        {/* Encabezado */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 sticky top-0 bg-white rounded-t-2xl">
          <h3 className="font-bold text-stone-900 flex items-center gap-2 text-sm">
            <Tag className="h-4 w-4" style={{ color: "#8a6d2f" }} />
            CREAR ETIQUETA
          </h3>
          <button
            onClick={onClose}
            className="h-7 w-7 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center transition-colors"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Nombre */}
          <div>
            <label className="text-xs font-semibold text-stone-600 block mb-1">
              NOMBRE de la etiqueta
            </label>
            <input
              value={nombre}
              // Task 100: el nombre de la etiqueta SIEMPRE en MAYÚSCULAS —
              // se pasa a mayúsculas mientras se escribe (y el server
              // normaliza igual al guardar, ver src/lib/etiquetas.ts).
              onChange={(ev) => setNombre(ev.target.value.toUpperCase())}
              onKeyDown={(ev) => {
                if (ev.key === "Enter") crear();
              }}
              maxLength={40}
              placeholder="Ej: RESERVADO, OFERTA, FALTANTE..."
              className="w-full h-9 px-3 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#b08a3e] focus:border-transparent"
            />
          </div>

          {/* Color: paleta + selector libre */}
          <div>
            <label className="text-xs font-semibold text-stone-600 block mb-1.5">
              COLOR
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {PALETA_ETIQUETAS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  title={c}
                  className="h-7 w-7 rounded-full transition-transform hover:scale-110"
                  style={{
                    backgroundColor: c,
                    border: color === c ? "3px solid #1c1917" : "2px solid #e7e5e4",
                  }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={color}
                onChange={(ev) => setColor(ev.target.value)}
                className="h-8 w-12 rounded border border-stone-300 cursor-pointer bg-white"
                title="Color personalizado"
              />
              <span className="text-xs font-mono text-stone-500">{color.toUpperCase()}</span>
            </div>
          </div>

          {/* Vista previa */}
          <div
            className="rounded-lg px-3 py-2 flex items-center gap-2"
            style={{ background: `${color}26`, borderLeft: `5px solid ${color}` }}
          >
            <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: color }} />
            <span className="text-sm font-semibold" style={{ color: "#1c1917" }}>
              {nombre.trim().toUpperCase() || "Vista previa de la etiqueta"}
            </span>
          </div>

          {/* Botón crear */}
          <button
            onClick={crear}
            disabled={ocupado}
            className={`w-full h-10 rounded-lg text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
              ocupado ? "opacity-60 cursor-not-allowed" : "hover:brightness-110"
            }`}
            style={{ background: "linear-gradient(135deg, #8a6d2f 0%, #b08a3e 100%)" }}
          >
            <Plus className="h-4 w-4" />
            CREAR ETIQUETA
          </button>

          {/* Etiquetas ya creadas */}
          <div className="pt-1">
            <p className="text-xs font-semibold text-stone-600 mb-1.5">
              ETIQUETAS CREADAS ({creadas.length})
            </p>
            {creadas.length === 0 ? (
              <p className="text-xs text-stone-400">
                Todavía no creaste etiquetas. Las de siempre (SELECCIONADO, PARA PEDIDO,
                DESCONTINUADO, QUEMA STOCK) siguen funcionando igual y no se pueden borrar.
              </p>
            ) : (
              <div className="space-y-1.5">
                {creadas.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between gap-2 rounded-lg px-3 py-1.5"
                    style={{ background: `${e.color}26`, borderLeft: `5px solid ${e.color}` }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: e.color }} />
                      <span className="text-sm font-semibold text-stone-800 truncate">{e.nombre.toUpperCase()}</span>
                    </div>
                    <button
                      onClick={() => borrar(e)}
                      className="h-6 w-6 rounded-md bg-white hover:bg-rose-50 text-stone-400 hover:text-rose-600 flex items-center justify-center transition-colors shrink-0"
                      title="Borrar etiqueta (los productos etiquetados quedan sin etiqueta)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

