// ============================================================================
//  CLIENTES AUTOMATICOS - API (estado + boton ACTUALIZAR CLIENTES)
// ----------------------------------------------------------------------------
//  GET  /api/clientes/auto
//       Devuelve el estado del robot: pedido pendiente, etapa en vivo,
//       ultima corrida, si la PC esta en linea y si el usuario puede pedirla.
//
//  POST /api/clientes/auto
//       Deja un pedido de actualizacion. La PC del robot lo ve en su
//       siguiente consulta (<= 1 minuto), exporta la planilla de ENTIDAD del
//       CtrCredito y la importa en la base de clientes.
//
//  Solo admin / supremo_admin (NUNCA usuarios de consulta solo lectura).
// ============================================================================
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  getConfigClientesAuto,
  pedirActualizacionClientes,
  puedeActualizarClientes,
} from "@/lib/clientes-auto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const cfg = await getConfigClientesAuto();
    return NextResponse.json({
      ...cfg,
      puedeActualizar: puedeActualizarClientes(
        (session.user as any)?.role,
        (session.user as any)?.email
      ),
    });
  } catch (error) {
    console.error("Error leyendo config de clientes automaticos:", error);
    return NextResponse.json({ error: "No se pudo leer el estado" }, { status: 500 });
  }
}

export async function POST() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (
      !puedeActualizarClientes(
        (session.user as any)?.role,
        (session.user as any)?.email
      )
    ) {
      return NextResponse.json(
        { error: "Solo el usuario supremo puede actualizar la base de clientes" },
        { status: 403 }
      );
    }

    const quien =
      (session.user as any)?.name || (session.user as any)?.email || "admin";
    const ok = await pedirActualizacionClientes(quien);
    if (!ok) {
      return NextResponse.json(
        { error: "No se pudo enviar el pedido (intenta de nuevo)" },
        { status: 500 }
      );
    }

    const cfg = await getConfigClientesAuto();
    return NextResponse.json({ ok: true, ...cfg });
  } catch (error) {
    console.error("Error pidiendo actualizacion de clientes:", error);
    return NextResponse.json({ error: "Error al pedir la actualizacion" }, { status: 500 });
  }
}
