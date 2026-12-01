"use client";

// ═══════════════════════════════════════════════════════════════════════════
// SELECTOR DE CLIENTE (pedido del dueño)
//
// En el cuadro CLIENTE de los presupuestos:
//   · buscador por CÓDIGO, CI/RUC o NOMBRE contra la base de clientes del CTR
//     (misma data que se exporta, igual que la base de productos);
//   · al elegir un resultado se completan Nombre, Documento y Teléfono;
//   · opción NUEVO CLIENTE con todos los campos (código opcional, nombre,
//     documento, teléfono, email, dirección, observaciones y estado);
//   · botón ACTUALIZAR CLIENTES (solo admin / supremo) de UN SOLO CLIC:
//     deja un pedido al robot, el robot exporta la planilla de ENTIDAD del
//     CTR, la importa y actualiza la base. Muestra el progreso en vivo.
//   · "Subir planilla manual" queda como respaldo si la PC del robot está
//     apagada (misma importación de siempre).
//
// Todo es presentación + llamadas a /api/clientes; no toca cálculos ni PDFs.
// ═══════════════════════════════════════════════════════════════════════════
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  UserPlus,
  X,
  Loader2,
  BadgeCheck,
  RefreshCw,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";

export interface ClienteSeleccion {
  codigo: string;
  nombre: string;
  documento: string;
  telefono: string;
  email: string;
  direccion: string;
}

interface ClienteApi {
  id: string;
  codigo: string;
  nombre: string;
  documento: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  estado: string;
  origen: string;
}

interface UltimaImportacion {
  archivo: string | null;
  leidos: number;
  nuevos: number;
  actualizados: number;
  omitidos: number;
  fecha: string;
}

interface EstadoAutoClientes {
  ultimaCorrida: string | null;
  ultimaOk: boolean | null;
  ultimoMensaje: string | null;
  ultimosLeidos: number;
  ultimosNuevos: number;
  ultimosActualizados: number;
  ultimosOmitidos: number;
  pedidoManual: string | null;
  heartbeat: string | null;
  robotEnLinea: boolean;
  etapa: string | null;
  etapaMensaje: string | null;
  etapaDesde: string | null;
  puedeActualizar?: boolean;
}

interface ClientePickerProps {
  onSelect: (cliente: ClienteSeleccion) => void;
  /** Se llama al limpiar la selección (opcional). */
  onClear?: () => void;
}

const AZUL = "#155789";

const VACIO = {
  codigo: "",
  nombre: "",
  documento: "",
  telefono: "",
  email: "",
  direccion: "",
  observaciones: "",
  estado: "ACTIVO",
};

function formatearFecha(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toLocaleString("es-PY", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ClientePicker({ onSelect, onClear }: ClientePickerProps) {
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<ClienteApi[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [verLista, setVerLista] = useState(false);
  const [seleccion, setSeleccion] = useState<ClienteSeleccion | null>(null);

  const [modoNuevo, setModoNuevo] = useState(false);
  const [form, setForm] = useState({ ...VACIO });
  const [guardando, setGuardando] = useState(false);

  const [puedeImportar, setPuedeImportar] = useState(false);
  const [ultima, setUltima] = useState<UltimaImportacion | null>(null);
  const [total, setTotal] = useState(0);
  const [importando, setImportando] = useState(false);
  const [auto, setAuto] = useState<EstadoAutoClientes | null>(null);
  const [actualizandoRobot, setActualizandoRobot] = useState(false);

  const contenedorRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inicioPedidoRef = useRef(0);
  const ultimaCorridaRef = useRef<string | null>(null);
  const finalizadoRef = useRef(false);

  const cargarEstado = useCallback(async () => {
    try {
      const [resImport, resAuto] = await Promise.all([
        fetch("/api/clientes/import", { cache: "no-store" }),
        fetch("/api/clientes/auto", { cache: "no-store" }),
      ]);

      if (resImport.ok) {
        const data = await resImport.json();
        setPuedeImportar(!!data.puedeImportar);
        setUltima(data.ultima ?? null);
        setTotal(Number(data.total) || 0);
      }
      if (resAuto.ok) {
        const data: EstadoAutoClientes = await resAuto.json();
        setAuto(data);
        ultimaCorridaRef.current = data.ultimaCorrida ?? null;
      }
    } catch {
      // silencioso: el buscador sigue funcionando igual
    }
  }, []);

  useEffect(() => {
    cargarEstado();
  }, [cargarEstado]);

  // Buscar con un pequeño retraso mientras se escribe.
  useEffect(() => {
    const texto = q.trim();
    if (!texto) {
      setResultados([]);
      return;
    }
    let cancelado = false;
    setBuscando(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/clientes?q=${encodeURIComponent(texto)}&pageSize=8`
        );
        const data = await res.json();
        if (cancelado) return;
        setResultados(Array.isArray(data.clientes) ? data.clientes : []);
        setVerLista(true);
      } catch {
        if (!cancelado) setResultados([]);
      } finally {
        if (!cancelado) setBuscando(false);
      }
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [q]);

  // Cerrar la lista al hacer click fuera.
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        setVerLista(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const elegir = (c: ClienteApi) => {
    const cliente: ClienteSeleccion = {
      codigo: c.codigo || "",
      nombre: c.nombre || "",
      documento: c.documento || "",
      telefono: c.telefono || "",
      email: c.email || "",
      direccion: c.direccion || "",
    };
    setSeleccion(cliente);
    onSelect(cliente);
    setQ("");
    setResultados([]);
    setVerLista(false);
    toast.success(`Cliente ${c.codigo} · ${c.nombre}`);
  };

  const limpiarSeleccion = () => {
    setSeleccion(null);
    onClear?.();
  };

  const guardarNuevo = async () => {
    if (!form.nombre.trim()) {
      toast.error("El nombre del cliente es obligatorio");
      return;
    }
    setGuardando(true);
    try {
      const res = await fetch("/api/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo guardar el cliente");
      const creado = data.cliente as ClienteApi;
      elegir(creado);
      setModoNuevo(false);
      setForm({ ...VACIO });
      cargarEstado();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el cliente");
    } finally {
      setGuardando(false);
    }
  };

  const actualizarBase = async (archivo: File) => {
    setImportando(true);
    try {
      const fd = new FormData();
      fd.append("file", archivo);
      const res = await fetch("/api/clientes/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo actualizar la base");
      toast.success(
        `Base de clientes actualizada: ${data.nuevos} nuevos · ${data.actualizados} actualizados`
      );
      if (data.omitidos > 0) {
        toast.message(`${data.omitidos} filas omitidas (sin código o sin nombre)`);
      }
      cargarEstado();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo actualizar la base"
      );
    } finally {
      setImportando(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const pararPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const consultarAuto = useCallback(async () => {
    try {
      const res = await fetch("/api/clientes/auto", { cache: "no-store" });
      if (!res.ok) return;
      const data: EstadoAutoClientes = await res.json();
      setAuto(data);

      const termino =
        !data.pedidoManual &&
        !!data.ultimaCorrida &&
        data.ultimaCorrida !== ultimaCorridaRef.current;

      if (termino && !finalizadoRef.current) {
        finalizadoRef.current = true;
        pararPolling();
        setActualizandoRobot(false);
        ultimaCorridaRef.current = data.ultimaCorrida;
        if (data.ultimaOk) {
          toast.success(
            `Clientes actualizados: ${data.ultimosNuevos} nuevos · ${data.ultimosActualizados} actualizados`
          );
        } else {
          toast.error(data.ultimoMensaje || "El robot no pudo actualizar los clientes");
        }
        cargarEstado();
        return;
      }

      if (Date.now() - inicioPedidoRef.current > 15 * 60 * 1000) {
        finalizadoRef.current = true;
        pararPolling();
        setActualizandoRobot(false);
        toast.error(
          "El robot no respondió. Revisá que la PC esté encendida y conectada."
        );
      }
    } catch {
      // red lenta: se reintenta en el próximo latido del polling
    }
  }, [cargarEstado, pararPolling]);

  const actualizarConRobot = async () => {
    if (actualizandoRobot || importando) return;

    // Ya hay un pedido esperando a la PC del robot: no se duplica, solo se
    // retoma el seguimiento (por si la página se recargó o el robot tardó).
    if (auto?.pedidoManual) {
      setActualizandoRobot(true);
      finalizadoRef.current = false;
      inicioPedidoRef.current = Date.now();
      ultimaCorridaRef.current = auto.ultimaCorrida ?? null;
      pararPolling();
      pollingRef.current = setInterval(consultarAuto, 4000);
      void consultarAuto();
      toast.message("Ya hay un pedido pendiente; el robot lo toma en el próximo minuto.");
      return;
    }

    setActualizandoRobot(true);
    finalizadoRef.current = false;
    inicioPedidoRef.current = Date.now();
    ultimaCorridaRef.current = auto?.ultimaCorrida ?? null;

    try {
      const res = await fetch("/api/clientes/auto", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo pedir la actualización");
      setAuto(data);
      ultimaCorridaRef.current = data.ultimaCorrida ?? ultimaCorridaRef.current;

      if (data.robotEnLinea) {
        toast.success("Pedido enviado. El robot está exportando los clientes del CTR…");
      } else {
        toast.message(
          "Pedido enviado. La PC del robot está sin señal; se ejecutará cuando vuelva."
        );
      }

      pararPolling();
      pollingRef.current = setInterval(consultarAuto, 4000);
      void consultarAuto();
    } catch (error) {
      setActualizandoRobot(false);
      toast.error(
        error instanceof Error ? error.message : "No se pudo pedir la actualización"
      );
    }
  };

  // Si la página se recargó con un pedido pendiente, retomar el progreso.
  useEffect(() => {
    if (auto?.pedidoManual && !actualizandoRobot && !pollingRef.current) {
      setActualizandoRobot(true);
      finalizadoRef.current = false;
      inicioPedidoRef.current = Date.now();
      ultimaCorridaRef.current = auto.ultimaCorrida ?? null;
      pollingRef.current = setInterval(consultarAuto, 4000);
    }
  }, [auto?.pedidoManual, auto?.ultimaCorrida, actualizandoRobot, consultarAuto]);

  // Limpiar el polling al desmontar.
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  const etapaRobot = auto?.etapa;
  const puedeGestionar = puedeImportar || auto?.puedeActualizar === true;
  const textoActualizar = actualizandoRobot
    ? etapaRobot === "exportando"
      ? "Exportando del CTR…"
      : etapaRobot === "importando"
        ? "Importando…"
        : "Actualizando…"
    : auto?.pedidoManual
      ? "Actualización pendiente…"
      : "Actualizar clientes";

  return (
    <div ref={contenedorRef} className="mb-3 space-y-2">
      {/* ── Cliente ya elegido ─────────────────────────────────────────── */}
      {seleccion ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
              <BadgeCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">{seleccion.nombre}</span>
            </p>
            <p className="text-[11px] text-stone-600 mt-0.5">
              Código: <span className="font-semibold">{seleccion.codigo}</span>
              {seleccion.documento ? ` · Doc: ${seleccion.documento}` : ""}
              {seleccion.telefono ? ` · Tel: ${seleccion.telefono}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={limpiarSeleccion}
            className="shrink-0 h-8 px-2.5 rounded-lg border border-stone-300 bg-white text-[11px] font-bold text-stone-600 hover:bg-stone-50 flex items-center gap-1"
          >
            <X className="h-3.5 w-3.5" />
            Cambiar
          </button>
        </div>
      ) : (
        <>
          {/* ── Buscador + acciones ─────────────────────────────────────── */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => {
                  if (q.trim()) setVerLista(true);
                }}
                placeholder="Buscar cliente por código, CI/RUC o nombre…"
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-stone-200 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 outline-none"
              />
              {buscando ? (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400 animate-spin" />
              ) : null}

              {verLista && q.trim() ? (
                <div className="absolute z-40 top-full mt-1 w-full bg-white rounded-xl border border-stone-200 shadow-2xl max-h-80 overflow-y-auto">
                  {buscando && resultados.length === 0 ? (
                    <div className="p-3 text-sm text-stone-500 text-center">Buscando…</div>
                  ) : resultados.length === 0 ? (
                    <div className="p-3 text-sm text-stone-500 text-center">
                      No se encontraron clientes para &quot;{q}&quot;
                    </div>
                  ) : (
                    resultados.map((c) => (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => elegir(c)}
                        className="w-full text-left px-3 py-2 border-b border-stone-100 last:border-0 hover:bg-rose-50 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900 truncate">
                            {c.nombre}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            Código: <span className="font-semibold">{c.codigo}</span>
                            {c.documento ? ` · Doc: ${c.documento}` : ""}
                            {c.telefono ? ` · Tel: ${c.telefono}` : ""}
                          </p>
                        </div>
                        {c.estado && c.estado.toUpperCase() !== "ACTIVO" ? (
                          <span className="shrink-0 px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                            {c.estado}
                          </span>
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModoNuevo((v) => !v)}
                className="h-10 px-3 rounded-lg border border-stone-300 bg-white text-xs font-bold text-stone-700 hover:bg-stone-50 flex items-center gap-1.5"
              >
                <UserPlus className="h-4 w-4" />
                Nuevo cliente
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${modoNuevo ? "rotate-180" : ""}`}
                />
              </button>

              {puedeGestionar ? (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const archivo = e.target.files?.[0];
                      if (archivo) actualizarBase(archivo);
                    }}
                  />
                  <button
                    type="button"
                    onClick={actualizarConRobot}
                    disabled={actualizandoRobot || importando}
                    className="h-10 px-3 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 disabled:opacity-60"
                    style={{ backgroundColor: AZUL }}
                    title="El robot exporta la planilla de clientes del CTR y actualiza la base"
                  >
                    {actualizandoRobot ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    {textoActualizar}
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Info de la base: total, última actualización y estado del robot.
              Los avisos de gestión (base vacía, estado del robot) SOLO los ve
              el supremo: al resto no se le muestra nada de eso. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
            <span className="flex items-center gap-1">
              <RefreshCw className="h-3 w-3" />
              {total > 0
                ? `${total.toLocaleString("es-PY")} clientes en la base`
                : puedeGestionar
                  ? "Base de clientes vacía: usá ACTUALIZAR CLIENTES"
                  : "Sin clientes cargados"}
            </span>
            {ultima ? (
              <span>
                Última actualización: {formatearFecha(ultima.fecha)}
                {ultima.archivo ? ` · ${ultima.archivo}` : ""}
              </span>
            ) : null}
            {puedeGestionar && auto ? (
              <span
                className={`flex items-center gap-1 ${
                  auto.robotEnLinea ? "text-emerald-600" : "text-amber-600"
                }`}
                title={
                  auto.robotEnLinea
                    ? "La PC del robot está encendida y conectada"
                    : "La PC del robot no está dando señal; el pedido se ejecutará cuando vuelva"
                }
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    auto.robotEnLinea ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                Robot {auto.robotEnLinea ? "en línea" : "sin señal"}
              </span>
            ) : null}
            {puedeGestionar && actualizandoRobot && auto?.etapaMensaje ? (
              <span className="text-stone-600">{auto.etapaMensaje}</span>
            ) : null}
            {puedeImportar ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={importando || actualizandoRobot}
                className="underline underline-offset-2 hover:text-stone-700 disabled:opacity-50"
                title="Subir el Excel/CSV exportado del CTR manualmente (respaldo)"
              >
                {importando ? "Subiendo planilla…" : "Subir planilla manual"}
              </button>
            ) : null}
          </div>
        </>
      )}

      {/* ── Alta de cliente nuevo ─────────────────────────────────────── */}
      {modoNuevo && !seleccion ? (
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 space-y-2">
          <p className="text-[11px] font-bold uppercase text-stone-600">
            Nuevo cliente
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Campo
              label="Código (opcional)"
              value={form.codigo}
              onChange={(v) => setForm((f) => ({ ...f, codigo: v }))}
              placeholder="Automático si se deja vacío"
            />
            <Campo
              label="Nombre completo *"
              value={form.nombre}
              onChange={(v) => setForm((f) => ({ ...f, nombre: v }))}
              placeholder="Juan Pérez"
            />
            <Campo
              label="CI / RUC"
              value={form.documento}
              onChange={(v) => setForm((f) => ({ ...f, documento: v }))}
              placeholder="Ej: 1234567-8"
            />
            <Campo
              label="Teléfono / WhatsApp"
              value={form.telefono}
              onChange={(v) => setForm((f) => ({ ...f, telefono: v }))}
              placeholder="+598 99 123 456"
            />
            <Campo
              label="Email"
              value={form.email}
              onChange={(v) => setForm((f) => ({ ...f, email: v }))}
              placeholder="cliente@email.com"
            />
            <div>
              <label className="text-[10px] uppercase font-semibold text-stone-500">
                Estado
              </label>
              <select
                value={form.estado}
                onChange={(e) => setForm((f) => ({ ...f, estado: e.target.value }))}
                className="w-full h-9 mt-0.5 px-2 rounded-lg border border-stone-200 bg-white text-sm focus:border-rose-400 outline-none"
              >
                <option value="ACTIVO">ACTIVO</option>
                <option value="BLOQUEADO">BLOQUEADO</option>
              </select>
            </div>
          </div>
          <Campo
            label="Dirección"
            value={form.direccion}
            onChange={(v) => setForm((f) => ({ ...f, direccion: v }))}
            placeholder="Calle y número, ciudad"
          />
          <div>
            <label className="text-[10px] uppercase font-semibold text-stone-500">
              Observaciones
            </label>
            <textarea
              value={form.observaciones}
              onChange={(e) =>
                setForm((f) => ({ ...f, observaciones: e.target.value }))
              }
              rows={2}
              placeholder="Referencias del cliente, condiciones, etc."
              className="w-full mt-0.5 px-2 py-1.5 rounded-lg border border-stone-200 text-sm focus:border-rose-400 outline-none resize-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setModoNuevo(false);
                setForm({ ...VACIO });
              }}
              className="h-9 px-3 rounded-lg border border-stone-300 bg-white text-xs font-bold text-stone-600 hover:bg-stone-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={guardarNuevo}
              disabled={guardando}
              className="h-9 px-4 rounded-lg bg-stone-900 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-stone-800 disabled:opacity-60"
            >
              {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Guardar cliente
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Campo({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="text-[10px] uppercase font-semibold text-stone-500">
        {label}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-9 mt-0.5 px-2 rounded-lg border border-stone-200 bg-white text-sm focus:border-rose-400 outline-none"
      />
    </div>
  );
}
