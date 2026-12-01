// ============================================================================
//  CLIENTES AUTOMATICOS - API (la PC del robot informa el resultado)
// ----------------------------------------------------------------------------
//  POST /api/clientes/auto/resultado
//  Body: { ok, leidos, nuevos, actualizados, omitidos, mensaje }
//  Guarda como quedo la ultima corrida y LIMPIA el pedido manual (ya se
//  atendio). Lo que se guarda se ve en el cotizador, debajo del buscador.
// ============================================================================
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  puedeOperarRobotClientes,
  registrarResultadoClientes,
} from "@/lib/clientes-auto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (
      !puedeOperarRobotClientes(
        (session.user as any)?.role,
        (session.user as any)?.email
      )
    ) {
      return NextResponse.json(
        { error: "El usuario del robot tiene que ser admin (no de consulta)" },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    await registrarResultadoClientes({
      ok: body?.ok === true,
      leidos: Number(body?.leidos) || 0,
      nuevos: Number(body?.nuevos) || 0,
      actualizados: Number(body?.actualizados) || 0,
      omitidos: Number(body?.omitidos) || 0,
      mensaje: typeof body?.mensaje === "string" ? body.mensaje : "",
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error guardando el resultado de clientes automaticos:", error);
    return NextResponse.json({ error: "Error al guardar el resultado" }, { status: 500 });
  }
}
