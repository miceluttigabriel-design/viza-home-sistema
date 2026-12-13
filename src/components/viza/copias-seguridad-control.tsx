"use client";

// ============================================================================
//  COPIAS DE SEGURIDAD - CONTROL EN GESTION OPERATIVA (interruptor + botón)
// ----------------------------------------------------------------------------
//  Pedido del dueño: este control vivía en la barra de LA BASE y se mudó a
//  GESTION OPERATIVA, donde solo entra el Supremo, para dejar más espacio
//  en la Base. La lógica es la misma de siempre (Task 134):
//    · Interruptor ON/OFF de las copias automáticas (ConfigBackup).
//      ACTIVADO → el cron manda la copia por correo a viza@viza.com.py a
//      las 08:00, 14:00 y 23:00 (hora de Paraguay).
//    · Botón ENVIAR COPIA: genera el Excel completo y lo manda YA, sin
//      esperar al cron, aunque el interruptor esté desactivado.
//  La API /api/config-backup sigue validando el permiso en el servidor
//  (Supremo / viza@viza.com.py, src/lib/permisos-backup.ts).
// ============================================================================

import { useEffect, useState } from "react";
import { DatabaseBackup, Send } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";

export function CopiasSeguridadControl() {
  // backupActivado === null = todavía cargando (switch deshabilitado).
  const [backupActivado, setBackupActivado] = useState<boolean | null>(null);
  const [backupSaving, setBackupSaving] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await fetch("/api/config-backup");
        if (!res.ok) return;
        const data = await res.json();
        if (vivo && typeof data?.activado === "boolean") {
          setBackupActivado(data.activado);
        }
      } catch {
        // sin estado — el chip queda pendiente y nada se rompe
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  // Mover el interruptor: PUT /api/config-backup. El toast avisa AL
  // INSTANTE si al activar faltan variables SMTP en Vercel (diagnóstico
  // sin secretos) — así el dueño sabe exactamente qué cargar.
  const moverCopiasSeguridad = async (nuevoEstado: boolean) => {
    if (backupSaving) return;
    setBackupSaving(true);
    const toastId = toast.loading(nuevoEstado ? "Activando copias de seguridad..." : "Desactivando copias de seguridad...");
    try {
      const res = await fetch("/api/config-backup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activado: nuevoEstado }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Error HTTP ${res.status}`);
      }
      setBackupActivado(data.activado);
      if (data.activado) {
        const diag = data.diagnostico;
        if (diag && !diag.listo && Array.isArray(diag.faltantes) && diag.faltantes.length > 0) {
          toast.warning(
            `Copias ACTIVADAS — pero faltan variables en Vercel: ${diag.faltantes.join(", ")}. Cargalas (LEEME Task 134) y hacé Redeploy para que los envíos salgan.`,
            { id: toastId, duration: 12000 }
          );
        } else {
          toast.success(
            "Copias de seguridad ACTIVADAS: envíos a viza@viza.com.py a las 08:00, 14:00 y 23:00 (hora de Paraguay).",
            { id: toastId, duration: 8000 }
          );
        }
      } else {
        toast.success("Copias de seguridad DESACTIVADAS: los envíos automáticos quedan pausados.", { id: toastId });
      }
    } catch (error) {
      toast.error(`Error: ${(error as Error).message}`, { id: toastId });
    } finally {
      setBackupSaving(false);
    }
  };

  // ENVIAR COPIA AHORA: genera el Excel completo y lo manda YA a
  // viza@viza.com.py, sin esperar al cron. Sale aunque el interruptor
  // esté DESACTIVADO: es una acción explícita del dueño.
  const enviarCopiaAhora = async () => {
    const toastId = toast.loading("Generando la copia de la base y enviando...");
    try {
      const res = await fetch("/api/cron/backup-excel");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Error HTTP ${res.status}`);
      }
      if (data?.skipped) {
        toast.warning(data.motivo || "Copias desactivadas.", { id: toastId, duration: 10000 });
        return;
      }
      if (data?.sent) {
        toast.success(
          `Copia enviada a ${data.to || "viza@viza.com.py"} — ${data.filename} (${data.sizeKb} KB).`,
          { id: toastId, duration: 8000 }
        );
      } else {
        const falt = data?.diagnostico?.faltantes;
        const pista = Array.isArray(falt) && falt.length > 0
          ? ` Faltan variables en Vercel: ${falt.join(", ")}.`
          : (data?.sendError ? ` ${data.sendError}` : "");
        throw new Error(`El correo no salió.${pista}`);
      }
    } catch (error) {
      toast.error(`Error: ${(error as Error).message}`, { id: toastId, duration: 20000 });
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 text-[11px] font-semibold"
        title="Copias de seguridad automáticas: con el interruptor ACTIVADO el sistema manda la copia de la base a viza@viza.com.py a las 08:00, 14:00 y 23:00 (hora de Paraguay). Desactívalo y los envíos automáticos quedan pausados."
      >
        <DatabaseBackup className="h-3 w-3" />
        COPIAS:
        <Switch
          checked={backupActivado === true}
          disabled={backupActivado === null || backupSaving}
          onCheckedChange={(v) => moverCopiasSeguridad(v)}
          aria-label="Activar o desactivar las copias de seguridad automáticas"
        />
        {backupActivado === null ? "…" : backupActivado ? "ACTIVADAS" : "DESACTIVADAS"}
      </span>
      <button
        id="btn-backup-ahora"
        onClick={enviarCopiaAhora}
        className="h-7 px-2.5 rounded-lg text-white font-bold text-[11px] flex items-center gap-1 hover:brightness-110 transition-colors"
        style={{ background: "linear-gradient(135deg, #155789 0%, #1e6ba8 100%)" }}
        title="Generar la copia de la base y enviarla YA por correo a viza@viza.com.py (sin esperar al cron)"
      >
        <Send className="h-3 w-3" />
        ENVIAR COPIA
      </button>
    </span>
  );
}
