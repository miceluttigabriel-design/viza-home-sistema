"use client";

// ACTUALIZAR BASE DE CLIENTES desde GESTION OPERATIVA.
// Antes vivía dentro del buscador de clientes de ventas. El dueño pidió
// mudarlo acá: un clic deja el pedido al robot, que exporta la planilla
// de ENTIDAD del CTR y actualiza la base. La subida manual queda como
// respaldo si la PC del robot está apagada.
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";

interface EstadoAutoClientes {
  ultimaCorrida: string | null;
  ultimaOk: boolean | null;
  ultimoMensaje: string | null;
  ultimosNuevos: number;
  ultimosActualizados: number;
  pedidoManual: string | null;
  robotEnLinea: boolean;
  etapa: string | null;
  etapaMensaje: string | null;
  puedeActualizar?: boolean;
}

export function ClientesActualizarControl() {
  const [total, setTotal] = useState(0);
  const [puedeImportar, setPuedeImportar] = useState(false);
  const [auto, setAuto] = useState<EstadoAutoClientes | null>(null);
  const [actualizandoRobot, setActualizandoRobot] = useState(false);
  const [importando, setImportando] = useState(false);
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
        setTotal(Number(data.total) || 0);
      }
      if (resAuto.ok) {
        const data: EstadoAutoClientes = await resAuto.json();
        setAuto(data);
        ultimaCorridaRef.current = data.ultimaCorrida ?? null;
      }
    } catch {
      // silencioso: el control sigue visible y se puede reintentar
    }
  }, []);

  useEffect(() => {
    cargarEstado();
  }, [cargarEstado]);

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
            `Base de clientes actualizada: ${data.ultimosNuevos} nuevos · ${data.ultimosActualizados} actualizados`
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
        toast.error("El robot no respondió. Revisá que la PC esté encendida y conectada.");
      }
    } catch {
      // red lenta: se reintenta en el próximo latido
    }
  }, [cargarEstado, pararPolling]);

  const actualizarConRobot = async () => {
    if (actualizandoRobot || importando) return;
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
      toast.success(
        data.robotEnLinea
          ? "Pedido enviado. El robot está exportando los clientes del CTR…"
          : "Pedido enviado. La PC del robot está sin señal; se ejecutará cuando vuelva."
      );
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

  const actualizarBaseManual = async (archivo: File) => {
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

  useEffect(() => {
    if (auto?.pedidoManual && !actualizandoRobot && !pollingRef.current) {
      setActualizandoRobot(true);
      finalizadoRef.current = false;
      inicioPedidoRef.current = Date.now();
      ultimaCorridaRef.current = auto.ultimaCorrida ?? null;
      pollingRef.current = setInterval(consultarAuto, 4000);
    }
  }, [auto?.pedidoManual, auto?.ultimaCorrida, actualizandoRobot, consultarAuto]);

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  const textoActualizar = actualizandoRobot
    ? auto?.etapa === "exportando"
      ? "EXPORTANDO CLIENTES DEL CTR…"
      : auto?.etapa === "importando"
        ? "IMPORTANDO CLIENTES…"
        : "ACTUALIZANDO BASE DE CLIENTES…"
    : auto?.pedidoManual
      ? "ACTUALIZACIÓN DE CLIENTES PENDIENTE…"
      : "ACTUALIZAR BASE DE CLIENTES";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          if (archivo) actualizarBaseManual(archivo);
        }}
      />
      <button
        onClick={actualizarConRobot}
        disabled={actualizandoRobot || importando}
        className="h-7 px-2.5 rounded-lg text-white font-bold text-[11px] flex items-center gap-1 hover:brightness-110 transition-colors disabled:opacity-60"
        style={{ background: "linear-gradient(135deg, #155789 0%, #0d3d5e 100%)" }}
        title="El robot exporta la planilla de clientes del CTR y actualiza la base"
      >
        {actualizandoRobot ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <RefreshCw className="h-3 w-3" />
        )}
        {textoActualizar}
      </button>
      {puedeImportar ? (
        <button
          onClick={() => fileRef.current?.click()}
          disabled={importando || actualizandoRobot}
          className="h-7 px-2.5 rounded-lg border border-stone-300 bg-white text-stone-700 font-bold text-[11px] flex items-center gap-1 hover:bg-stone-50 transition-colors disabled:opacity-60"
          title="Subir el Excel/CSV exportado del CTR manualmente (respaldo)"
        >
          <Upload className="h-3 w-3" />
          {importando ? "SUBIENDO PLANILLA…" : "SUBIR PLANILLA DE CLIENTES"}
        </button>
      ) : null}
      <span className="text-[11px] text-stone-500">
        {total > 0
          ? `${total.toLocaleString("es-PY")} clientes en la base`
          : "Base de clientes vacía"}
        {auto
          ? ` · Robot ${auto.robotEnLinea ? "en línea" : "sin señal"}`
          : ""}
        {actualizandoRobot && auto?.etapaMensaje ? ` · ${auto.etapaMensaje}` : ""}
      </span>
    </div>
  );
}
