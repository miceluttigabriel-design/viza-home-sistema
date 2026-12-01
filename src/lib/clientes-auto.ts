// ============================================================================
//  ACTUALIZACION AUTOMATICA DE CLIENTES (CtrCredito -> VIZA)
// ----------------------------------------------------------------------------
//  El boton "Actualizar clientes" del cotizador ya no pide un archivo:
//  deja un PEDIDO en la base y la PC del robot (agente) lo atiende:
//    1. entra al CtrCredito,
//    2. exporta la planilla de ENTIDAD (clientes),
//    3. la importa en la tabla Cliente (upsert por codigo),
//    4. informa cuantos nuevos / actualizados entraron.
//
//  Es el mismo mecanismo que ya funciona para el STOCK AUTOMATICO
//  (config-stock-auto.ts): heartbeat, pedido manual, etapa en vivo y
//  resultado. Tabla AUTO-GESTIONADA: se crea sola la primera vez.
// ============================================================================
import { db } from "@/lib/db";
import { esEmailSoloLectura } from "@/lib/usuarios-consulta";

// Id fijo de la UNICA fila de configuracion. Siempre se usa la misma.
export const CONFIG_CLIENTES_AUTO_ID = "ACTIVA";

// Minutos que se considera "fresca" la senal de la PC del robot.
export const HEARTBEAT_CLIENTES_MINUTOS = 5;

// Un pedido manual sin atender vence a los 30 minutos: si la PC estaba
// apagada cuando alguien apreto el boton, no se dispara solo horas despues.
export const PEDIDO_CLIENTES_VIGENTE_MINUTOS = 30;

// Si la etapa quedo vieja (la PC se colgo a mitad de camino), se ignora.
export const ETAPA_CLIENTES_VIGENTE_MINUTOS = 15;

export interface ConfigClientesAuto {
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
  actualizadoPor: string;
  updatedAt: string | null;
  esDefault: boolean;
}

export const CONFIG_CLIENTES_AUTO_DEFAULT: ConfigClientesAuto = {
  ultimaCorrida: null,
  ultimaOk: null,
  ultimoMensaje: null,
  ultimosLeidos: 0,
  ultimosNuevos: 0,
  ultimosActualizados: 0,
  ultimosOmitidos: 0,
  pedidoManual: null,
  heartbeat: null,
  robotEnLinea: false,
  etapa: null,
  etapaMensaje: null,
  etapaDesde: null,
  actualizadoPor: "SISTEMA",
  updatedAt: null,
  esDefault: true,
};

// Estado por instancia de serverless (evita repetir el DDL en cada request).
let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

interface FilaConfig {
  ultimaCorrida: Date | null;
  ultimaOk: boolean | null;
  ultimoMensaje: string | null;
  ultimosLeidos: number;
  ultimosNuevos: number;
  ultimosActualizados: number;
  ultimosOmitidos: number;
  pedidoManual: Date | null;
  heartbeat: Date | null;
  etapa: string | null;
  etapaMensaje: string | null;
  etapaDesde: Date | null;
  actualizadoPor: string | null;
  updatedAt: Date | null;
}

// Crea la tabla si no existe. Idempotente: SOLO agrega una tabla nueva, jamas
// toca datos existentes. Mismos nombres que generaria `prisma db push`.
export async function ensureTablaConfigClientesAuto(): Promise<boolean> {
  if (estadoTabla === "lista") return true;
  if (estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "ConfigClientesAuto" (
         "id" TEXT NOT NULL,
         "ultimaCorrida" TIMESTAMP(3),
         "ultimaOk" BOOLEAN,
         "ultimoMensaje" TEXT,
         "ultimosLeidos" INTEGER NOT NULL DEFAULT 0,
         "ultimosNuevos" INTEGER NOT NULL DEFAULT 0,
         "ultimosActualizados" INTEGER NOT NULL DEFAULT 0,
         "ultimosOmitidos" INTEGER NOT NULL DEFAULT 0,
         "pedidoManual" TIMESTAMP(3),
         "heartbeat" TIMESTAMP(3),
         "etapa" TEXT,
         "etapaMensaje" TEXT,
         "etapaDesde" TIMESTAMP(3),
         "actualizadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "ConfigClientesAuto_pkey" PRIMARY KEY ("id")
       )`
    );
    // Por si la tabla se creo con una version anterior sin estas columnas.
    await db.$executeRawUnsafe(
      `ALTER TABLE "ConfigClientesAuto" ADD COLUMN IF NOT EXISTS "ultimosLeidos" INTEGER NOT NULL DEFAULT 0`
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "ConfigClientesAuto" ADD COLUMN IF NOT EXISTS "ultimosOmitidos" INTEGER NOT NULL DEFAULT 0`
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "ConfigClientesAuto" ADD COLUMN IF NOT EXISTS "etapa" TEXT`
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "ConfigClientesAuto" ADD COLUMN IF NOT EXISTS "etapaMensaje" TEXT`
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "ConfigClientesAuto" ADD COLUMN IF NOT EXISTS "etapaDesde" TIMESTAMP(3)`
    );
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

const aIso = (v: Date | null | undefined): string | null =>
  v instanceof Date ? v.toISOString() : v ? new Date(v).toISOString() : null;

const haceMinutos = (fecha: string | null, minutos: number): boolean => {
  if (!fecha) return false;
  const t = new Date(fecha).getTime();
  if (!Number.isFinite(t)) return false;
  return Date.now() - t > minutos * 60 * 1000;
};

const estaFresco = (fecha: string | null, minutos: number): boolean => {
  if (!fecha) return false;
  const t = new Date(fecha).getTime();
  if (!Number.isFinite(t)) return false;
  return Date.now() - t <= minutos * 60 * 1000;
};

// Lee la configuracion. Si la tabla no existe todavia (o falla), devuelve el
// default: el panel sigue andando y el robot no se queda mudo.
export async function getConfigClientesAuto(): Promise<ConfigClientesAuto> {
  try {
    const ok = await ensureTablaConfigClientesAuto();
    if (!ok) return { ...CONFIG_CLIENTES_AUTO_DEFAULT };

    const filas = await db.$queryRawUnsafe<FilaConfig[]>(
      `SELECT "ultimaCorrida", "ultimaOk", "ultimoMensaje", "ultimosLeidos",
              "ultimosNuevos", "ultimosActualizados", "ultimosOmitidos",
              "pedidoManual", "heartbeat", "etapa", "etapaMensaje",
              "etapaDesde", "actualizadoPor", "updatedAt"
         FROM "ConfigClientesAuto"
        WHERE "id" = $1
        LIMIT 1`,
      CONFIG_CLIENTES_AUTO_ID
    );

    const f = filas?.[0];
    if (!f) return { ...CONFIG_CLIENTES_AUTO_DEFAULT };

    const pedido = aIso(f.pedidoManual);
    const heartbeat = aIso(f.heartbeat);
    const etapaDesde = aIso(f.etapaDesde);
    const etapaVigente =
      f.etapa && etapaDesde && !haceMinutos(etapaDesde, ETAPA_CLIENTES_VIGENTE_MINUTOS)
        ? f.etapa
        : null;

    return {
      ultimaCorrida: aIso(f.ultimaCorrida),
      ultimaOk: typeof f.ultimaOk === "boolean" ? f.ultimaOk : null,
      ultimoMensaje: f.ultimoMensaje ?? null,
      ultimosLeidos: Number(f.ultimosLeidos) || 0,
      ultimosNuevos: Number(f.ultimosNuevos) || 0,
      ultimosActualizados: Number(f.ultimosActualizados) || 0,
      ultimosOmitidos: Number(f.ultimosOmitidos) || 0,
      // Un pedido viejo (PC apagada) se ignora: no se dispara solo.
      pedidoManual: haceMinutos(pedido, PEDIDO_CLIENTES_VIGENTE_MINUTOS) ? null : pedido,
      heartbeat,
      robotEnLinea: estaFresco(heartbeat, HEARTBEAT_CLIENTES_MINUTOS),
      etapa: etapaVigente,
      etapaMensaje: etapaVigente ? f.etapaMensaje ?? null : null,
      etapaDesde: etapaVigente ? etapaDesde : null,
      actualizadoPor: f.actualizadoPor || "SISTEMA",
      updatedAt: aIso(f.updatedAt),
      esDefault: false,
    };
  } catch {
    return { ...CONFIG_CLIENTES_AUTO_DEFAULT };
  }
}

// Boton ACTUALIZAR CLIENTES: deja un pedido para que la PC lo tome en <= 1 min.
export async function pedirActualizacionClientes(por: string): Promise<boolean> {
  try {
    const ok = await ensureTablaConfigClientesAuto();
    if (!ok) return false;
    await db.$executeRawUnsafe(
      `INSERT INTO "ConfigClientesAuto"
         ("id", "pedidoManual", "etapa", "etapaMensaje", "etapaDesde", "actualizadoPor", "updatedAt")
       VALUES ($1, NOW(), NULL, NULL, NULL, $2, NOW())
       ON CONFLICT ("id") DO UPDATE SET
         "pedidoManual" = NOW(),
         "etapa" = NULL,
         "etapaMensaje" = NULL,
         "etapaDesde" = NULL,
         "actualizadoPor" = EXCLUDED."actualizadoPor",
         "updatedAt" = NOW()`,
      CONFIG_CLIENTES_AUTO_ID,
      por
    );
    return true;
  } catch {
    return false;
  }
}

// Senal de vida de la PC (el robot la manda en cada consulta). Se escribe
// como maximo cada 2 minutos para no castigar la base con cada ping.
export async function registrarHeartbeatClientes(): Promise<void> {
  try {
    const ok = await ensureTablaConfigClientesAuto();
    if (!ok) return;
    await db.$executeRawUnsafe(
      `INSERT INTO "ConfigClientesAuto" ("id", "heartbeat", "actualizadoPor", "updatedAt")
       VALUES ($1, NOW(), 'AGENTE', NOW())
       ON CONFLICT ("id") DO UPDATE SET
         "heartbeat" = NOW()
       WHERE "ConfigClientesAuto"."heartbeat" IS NULL
          OR "ConfigClientesAuto"."heartbeat" < NOW() - INTERVAL '2 minutes'`,
      CONFIG_CLIENTES_AUTO_ID
    );
  } catch {
    // sin senal => el panel muestra "robot sin senal". Nada mas.
  }
}

// El robot informa en que paso esta (exportando / importando / listo / error).
export async function registrarEtapaClientes(
  etapa: string | null,
  mensaje: string | null = null
): Promise<void> {
  const limpia = (etapa || "").trim().slice(0, 40) || null;
  const texto = (mensaje || "").trim().slice(0, 200) || null;
  try {
    const ok = await ensureTablaConfigClientesAuto();
    if (!ok) return;
    await db.$executeRawUnsafe(
      `INSERT INTO "ConfigClientesAuto"
         ("id", "etapa", "etapaMensaje", "etapaDesde", "updatedAt")
       VALUES ($1, $2, $3, NOW(), NOW())
       ON CONFLICT ("id") DO UPDATE SET
         "etapa" = EXCLUDED."etapa",
         "etapaMensaje" = EXCLUDED."etapaMensaje",
         "etapaDesde" = NOW(),
         "updatedAt" = NOW()`,
      CONFIG_CLIENTES_AUTO_ID,
      limpia,
      texto
    );
  } catch {
    // La etapa es informativa: si falla, no rompe nada.
  }
}

// El robot termina una corrida (bien o mal) y lo deja registrado. Ademas
// limpia el pedido manual: ya se atendio.
export async function registrarResultadoClientes(datos: {
  ok: boolean;
  leidos?: number;
  nuevos?: number;
  actualizados?: number;
  omitidos?: number;
  mensaje: string;
}): Promise<void> {
  const leidos = Math.max(0, Math.trunc(Number(datos.leidos) || 0));
  const nuevos = Math.max(0, Math.trunc(Number(datos.nuevos) || 0));
  const actualizados = Math.max(0, Math.trunc(Number(datos.actualizados) || 0));
  const omitidos = Math.max(0, Math.trunc(Number(datos.omitidos) || 0));
  const mensaje = (datos.mensaje || "").slice(0, 500);
  const etapa = datos.ok === true ? "listo" : "error";
  try {
    const ok = await ensureTablaConfigClientesAuto();
    if (!ok) return;
    await db.$executeRawUnsafe(
      `INSERT INTO "ConfigClientesAuto"
         ("id", "ultimaCorrida", "ultimaOk", "ultimoMensaje", "ultimosLeidos",
          "ultimosNuevos", "ultimosActualizados", "ultimosOmitidos", "pedidoManual",
          "heartbeat", "etapa", "etapaMensaje", "etapaDesde", "actualizadoPor", "updatedAt")
       VALUES ($1, NOW(), $2, $3, $4, $5, $6, $7, NULL, NOW(), $8, $3, NOW(), 'AGENTE', NOW())
       ON CONFLICT ("id") DO UPDATE SET
         "ultimaCorrida" = NOW(),
         "ultimaOk" = EXCLUDED."ultimaOk",
         "ultimoMensaje" = EXCLUDED."ultimoMensaje",
         "ultimosLeidos" = EXCLUDED."ultimosLeidos",
         "ultimosNuevos" = EXCLUDED."ultimosNuevos",
         "ultimosActualizados" = EXCLUDED."ultimosActualizados",
         "ultimosOmitidos" = EXCLUDED."ultimosOmitidos",
         "pedidoManual" = NULL,
         "heartbeat" = NOW(),
         "etapa" = EXCLUDED."etapa",
         "etapaMensaje" = EXCLUDED."etapaMensaje",
         "etapaDesde" = NOW(),
         "actualizadoPor" = 'AGENTE',
         "updatedAt" = NOW()`,
      CONFIG_CLIENTES_AUTO_ID,
      datos.ok === true,
      mensaje,
      leidos,
      nuevos,
      actualizados,
      omitidos,
      etapa
    );
  } catch {
    // el proximo ping vuelve a mandar el estado; el panel no se rompe
  }
}

// Quien puede pedir/ver la actualizacion: SOLO el SUPREMO. El duenio pidio
// explicitamente que el boton "Actualizar clientes" no le figure a nadie mas
// (ni a los admin normales). Nada de usuarios de consulta solo lectura.
//
// OJO: esta funcion es la del BOTON. Para los endpoints que usa la PC del
// robot (heartbeat / etapa / resultado) va puedeOperarRobotClientes() de
// abajo; si no, el robot dejaria de dar senal al restringir el boton.
export function puedeActualizarClientes(
  role: string | null | undefined,
  email: string | null | undefined
): boolean {
  const r = (role || "").trim().toLowerCase();
  if (r !== "supremo_admin") return false;
  const e = (email || "").trim();
  if (!e) return false;
  return !esEmailSoloLectura(e, r);
}

// Quien puede HABLAR CON EL ROBOT (heartbeat, etapa en vivo, resultado).
// Es la cuenta del .env del agente (viza.cobranza@...), que es admin comun:
// se le permite admin y supremo, pero nunca a los usuarios de consulta.
// Esto NO habilita el boton ni la subida manual: eso sigue siendo solo supremo.
export function puedeOperarRobotClientes(
  role: string | null | undefined,
  email: string | null | undefined
): boolean {
  const r = (role || "").trim().toLowerCase();
  if (r !== "admin" && r !== "supremo_admin") return false;
  const e = (email || "").trim();
  if (!e) return false;
  return !esEmailSoloLectura(e, r);
}
