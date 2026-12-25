"use client";

// ============================================================================
//  STOCK AUTOMATICO - CONTROL EN LA BASE (interruptor + boton)
// ----------------------------------------------------------------------------
//  Lo que ve el duenio DENTRO DE LA BASE, al lado de los chips de siempre:
//
//    [Switch] STOCK AUTOMATICO: ACTIVADO     [ACTUALIZAR AHORA]
//    [PC: en linea hace 12 s]   [Ultima: 16:19 · 2141 actualizados]
//
//  · El Switch prende/apaga el robot (se guarda en la base, tabla
//    ConfigStockAuto). Apagado = la PC no importa nada, pero sigue dando
//    senal de vida.
//  · ACTUALIZAR AHORA deja un pedido y la PC lo ejecuta en menos de 1 minuto
//    (sin esperar a la proxima hora). Mientras corre, el panel lo muestra y
//    al terminar avisa con un toast: cuantos nuevos y cuantos actualizados.
//  · El chip de la PC dice si la maquina esta encendida y conectada. Si esta
//    apagada, se ve al instante (no miente "todo bien").
// ============================================================================

import { useUsuarioActivoRef } from "@/hooks/use-usuario-activo";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";

interface EstadoStockAuto {
  habilitado: boolean;
  ultimaCorrida: string | null;
  ultimaOk: boolean | null;
  ultimoMensaje: string | null;
  ultimosNuevos: number;
  ultimosActualizados: number;
  ultimosEliminados?: number;
  pedidoManual: string | null;
  heartbeat: string | null;
  actualizadoPor?: string | null;
  puedeControlar?: boolean;
  // Etapa en vivo que informa el agente (exportando / preview / aplicando).
  etapa?: string | null;
  mensaje?: string | null;
  desde?: string | null;
}

// Si la ultima senal de la PC tiene mas de estos minutos, se considera
// apagada / sin internet.
const FRESCO_MIN = 6;
const SENTINELA = "SIN-CORRIDA";

function textoHace(iso: string | null): string {
  if (!iso) return "nunca";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "nunca";
  if (ms < 0) return "ahora";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `hace ${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

// Etapas que el agente informa mientras trabaja. El boton las muestra para
// que el duenio sepa que esta pasando (no un spinner mudo).
const ETAPAS_EN_CURSO = new Set(["exportando", "preview", "aplicando"]);

function textoBotonEtapa(etapa: string | null | undefined): string | null {
  if (etapa === "exportando") return "EXPORTANDO...";
  if (etapa === "preview") return "LEYENDO...";
  if (etapa === "aplicando") return "IMPORTANDO...";
  return null;
}

interface StockAutoControlProps {
  /**
   * Se llama cuando una corrida manual termina BIEN. La Base lo usa para
   * volver a pedir los productos: sin esto el toast decia "Stock actualizado"
   * pero la tabla seguia mostrando el stock viejo hasta recargar la pagina.
   */
  onActualizado?: () => void;
}

export function StockAutoControl({ onActualizado }: StockAutoControlProps = {}) {
  const usuarioActivo = useUsuarioActivoRef(3);
  const [estado, setEstado] = useState<EstadoStockAuto | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [pidiendo, setPidiendo] = useState(false);
  // ultimaCorrida al momento de apretar el boton: cuando cambia, la corrida
  // termino (sirve para avisar el resultado exacto).
  const [esperandoDesde, setEsperandoDesde] = useState<string | null>(null);
  const vivo = useRef(true);
  // Ref para no re-disparar el efecto (y el toast) si el padre pasa una
  // funcion nueva en cada render.
  const onActualizadoRef = useRef(onActualizado);
  // Última corrida YA vista: sirve para enterarse de CUALQUIER importación
  // del robot (programada o manual), no solo del botón ACTUALIZAR de acá.
  const ultimaCorridaVista = useRef<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const res = await fetch("/api/stock-auto", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as EstadoStockAuto;
      if (vivo.current && data && typeof data.habilitado === "boolean") {
        const anterior = ultimaCorridaVista.current;
        const actual = data.ultimaCorrida ?? SENTINELA;
        const primeraLectura = anterior === null;
        setEstado(data);
        ultimaCorridaVista.current = actual;
        // Toda corrida nueva que terminó bien refresca la Base: así STOCK
        // TOTAL y STOCK CT/NE/KT/LP/STD se actualizan solos también cuando
        // el robot importa solo (sin que nadie apretó el botón).
        if (!primeraLectura && anterior !== actual && data.ultimaOk !== false) {
          onActualizadoRef.current?.();
        }
      }
    } catch {
      // sin estado: el chip queda como estaba, nada se rompe
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    void cargar();
    return () => {
      vivo.current = false;
    };
  }, [cargar]);

  // Refresco: 60 s normal, 5 s mientras esperamos una corrida manual o el
  // agente esta en pleno trabajo (exportando / leyendo / importando).
  useEffect(() => {
    const etapaActiva = Boolean(estado?.etapa && ETAPAS_EN_CURSO.has(estado.etapa));
    const ms = esperandoDesde || etapaActiva ? 5000 : 60000;
    const id = window.setInterval(() => { if (usuarioActivo() || esperandoDesde || etapaActiva) void cargar(); }, ms);
    return () => window.clearInterval(id);
  }, [cargar, esperandoDesde, estado?.etapa]);

  useEffect(() => {
    onActualizadoRef.current = onActualizado;
  }, [onActualizado]);

  // La corrida manual termino: avisar el resultado.
  useEffect(() => {
    if (!esperandoDesde || !estado) return;
    const actual = estado.ultimaCorrida ?? SENTINELA;
    if (actual === esperandoDesde) return;
    setEsperandoDesde(null);
    setPidiendo(false);
    if (estado.ultimaOk === false) {
      toast.error(
        `La actualizacion de stock fallo: ${estado.ultimoMensaje || "sin detalle"}`,
        { duration: 15000 }
      );
    } else {
      toast.success(
        `Stock actualizado: ${estado.ultimosNuevos} nuevos · ${estado.ultimosActualizados} actualizados` +
          (estado.ultimosEliminados ? ` · ${estado.ultimosEliminados} eliminados` : ""),
        { duration: 10000 }
      );
      // La tabla de la Base se refresca sola desde `cargar()` cuando cambia
      // ultimaCorrida (also para corridas programadas, sin botón manual).
    }
  }, [estado, esperandoDesde]);

  // Si en 10 minutos no hay respuesta (PC apagada), cortar la espera.
  // Si en 3 minutos no hay respuesta, cortar la espera: el ciclo completo
  // tarda ~40 s y la PC lo toma en menos de 1 minuto. Antes eran 10 minutos y
  // el boton quedaba girando ("ACTUALIZANDO...") mucho tiempo.
  useEffect(() => {
    if (!esperandoDesde) return;
    const id = window.setTimeout(() => {
      setEsperandoDesde(null);
      setPidiendo(false);
      toast.warning(
        "La PC no respondio. Fijate que este encendida y con internet (el chip de la PC tiene que decir EN LINEA).",
        { duration: 12000 }
      );
    }, 3 * 60 * 1000);
    return () => window.clearTimeout(id);
  }, [esperandoDesde]);

  const moverInterruptor = async (nuevo: boolean) => {
    if (guardando) return;
    setGuardando(true);
    const id = toast.loading(
      nuevo ? "Activando el stock automatico..." : "Pausando el stock automatico..."
    );
    try {
      const res = await fetch("/api/stock-auto", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habilitado: nuevo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Error HTTP ${res.status}`);
      }
      setEstado((e) => (e ? { ...e, habilitado: data.habilitado === true } : e));
      toast.success(
        nuevo
          ? "Stock automatico ACTIVADO: la PC actualiza sola todos los dias de 07:00 a 21:00, cada 1 hora."
          : "Stock automatico PAUSADO: la PC no va a importar nada hasta que lo vuelvas a activar.",
        { id, duration: 9000 }
      );
    } catch (error) {
      toast.error(`Error: ${(error as Error).message}`, { id });
    } finally {
      setGuardando(false);
    }
  };

  const pedirAhora = async () => {
    if (pidiendo || esperandoDesde) return;
    setPidiendo(true);
    // ¿La PC está dando señal? Si está apagada / sin internet NO dejamos el
    // botón girando para siempre: avisamos claro. El pedido igual queda en
    // cola (vence a los 30 min) y se ejecuta solo cuando la PC vuelva.
    const senal = estado?.heartbeat
      ? Date.now() - new Date(estado.heartbeat).getTime()
      : Number.POSITIVE_INFINITY;
    const pcEnLinea = Number.isFinite(senal) && senal < FRESCO_MIN * 60 * 1000;
    const id = toast.loading("Enviando el pedido a la PC...");
    try {
      const base = estado?.ultimaCorrida ?? SENTINELA;
      const res = await fetch("/api/stock-auto/pedido", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Error HTTP ${res.status}`);
      }
      setEstado((e) => (e ? { ...e, ...data } : e));

      if (!pcEnLinea) {
        setPidiendo(false);
        toast.warning(
          "La PC no esta dando senal: puede estar apagada, sin internet o el robot no pudo entrar al sistema. El pedido queda guardado 30 minutos y se ejecuta solo cuando la PC vuelva a estar en linea.",
          { id, duration: 14000 }
        );
        return;
      }

      setEsperandoDesde(base);
      toast.success(
        "Pedido enviado: la PC arranca en menos de 1 minuto. Te aviso cuando termine.",
        { id, duration: 7000 }
      );
    } catch (error) {
      setPidiendo(false);
      toast.error(`Error: ${(error as Error).message}`, { id });
    }
  };

  if (!estado || estado.puedeControlar === false) return null;

  const activo = estado.habilitado;
  const ultimaSenalMs = estado.heartbeat
    ? Date.now() - new Date(estado.heartbeat).getTime()
    : Number.POSITIVE_INFINITY;
  const enLinea = Number.isFinite(ultimaSenalMs) && ultimaSenalMs < FRESCO_MIN * 60 * 1000;
  const etapaEnCurso = Boolean(estado.etapa && ETAPAS_EN_CURSO.has(estado.etapa));
  const ocupado = guardando || pidiendo || Boolean(esperandoDesde) || etapaEnCurso;
  // Pedido enviado con la PC apagada: queda en cola 30 minutos.
  const pedidoEnCola = Boolean(estado.pedidoManual) && !enLinea;
  const textoBoton = textoBotonEtapa(estado.etapa) || (esperandoDesde ? "ACTUALIZANDO..." : "ACTUALIZAR");
  const textoPc = enLinea
    ? `en linea ${textoHace(estado.heartbeat)}`
    : estado.heartbeat
      ? `sin senal ${textoHace(estado.heartbeat)}`
      : "nunca conectada";

  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      {/* Interruptor ON/OFF */}
      <span
        className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full ring-1 text-[11px] font-semibold ${
          activo
            ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
            : "bg-stone-100 text-stone-700 ring-stone-300"
        }`}
        title={
          "Stock automatico: con el interruptor ACTIVADO la PC exporta el inventario del CtrCredito e importa la planilla directamente en LA BASE todos los dias de 07:00 a 21:00, cada 1 hora. Apagado, no importa nada."
        }
      >
        <RefreshCw className={`h-3 w-3 ${Boolean(esperandoDesde) ? "animate-spin" : ""}`} />
        STOCK AUTO:
        <Switch
          checked={activo}
          disabled={guardando}
          onCheckedChange={(v) => void moverInterruptor(v)}
          aria-label="Activar o desactivar la actualizacion automatica de stock"
        />
        {activo ? "ACTIVADO" : "DESACTIVADO"}
      </span>

      {/* Boton: correr ahora */}
      <button
        id="btn-stock-auto-ahora"
        type="button"
        onClick={() => void pedirAhora()}
        disabled={ocupado}
        className={`h-7 px-2.5 rounded-lg text-white font-bold text-[11px] flex items-center gap-1 transition-all ${
          ocupado ? "opacity-60 cursor-not-allowed" : "hover:brightness-110"
        }`}
        style={{ background: "linear-gradient(135deg, #8a6d2f 0%, #b08a3e 100%)" }}
        title={
          etapaEnCurso
            ? estado.mensaje || "La PC esta trabajando en este momento."
            : "Pedirle a la PC que exporte el CtrCredito e importe la planilla AHORA (sin esperar a la proxima hora)"
        }
      >
        <RefreshCw
          className={`h-3 w-3 ${Boolean(esperandoDesde) || etapaEnCurso ? "animate-spin" : ""}`}
        />
        {textoBoton}
      </button>

      {/* Estado de la PC */}
      <span
        className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full ring-1 text-[11px] font-semibold ${
          enLinea
            ? "bg-sky-50 text-sky-800 ring-sky-200"
            : "bg-rose-50 text-rose-700 ring-rose-200"
        }`}
        title={
          enLinea
            ? "La PC del robot esta encendida y conectada (deja una senal cada minuto)."
            : estado.heartbeat
              ? `La PC del robot no da senal desde ${textoHace(estado.heartbeat)}. Puede estar apagada, sin internet o el robot no pudo entrar al sistema (correo/clave). La actualizacion automatica NO va a pasar hasta que vuelva.`
              : "La PC del robot todavia nunca se conecto. Instala y arranca el agente en esa PC para que el stock se actualice solo."
        }
      >
        {enLinea ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
        PC: {textoPc}
      </span>

      {/* Pedido esperando a que la PC vuelva */}
      {pedidoEnCola && (
        <span
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full ring-1 text-[11px] font-semibold bg-amber-50 text-amber-800 ring-amber-200"
          title="El pedido quedo guardado. Se ejecuta solo cuando la PC vuelva a estar en linea, siempre que no pasen mas de 30 minutos."
        >
          PEDIDO EN COLA
        </span>
      )}

      {/* Chip "ULTIMA": ELIMINADO (pedido del duenio). El resultado de la
          ultima importacion ya se ve en el chip de STOCK de arriba
          ("STOCK · fecha · +N nuevos · N actualizados"), asi que aca era
          repetido (y mostraba errores viejos que confundian). */}
    </span>
  );
}
