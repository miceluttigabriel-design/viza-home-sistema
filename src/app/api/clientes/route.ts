// ═══════════════════════════════════════════════════════════════════════════
// API DE CLIENTES (pedido del dueño)
//
//   GET  /api/clientes?q=...&page=1&pageSize=10&estado=ACTIVO
//        Busca en la base de clientes por CÓDIGO, NOMBRE, DOCUMENTO (CI/RUC)
//        o TELÉFONO. Cualquier usuario logueado (es para los presupuestos).
//
//   POST /api/clientes
//        Alta manual de un cliente nuevo desde el cuadro CLIENTE.
//        Body: { codigo?, nombre, documento?, telefono?, email?, direccion?,
//                observaciones?, estado? }
//
// La lógica vive en src/lib/clientes.ts (tabla auto-gestionada).
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buscarClientes, crearCliente } from "@/lib/clientes";
import { esEmailSoloLectura } from "@/lib/usuarios-consulta";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const resultado = await buscarClientes({
      q: searchParams.get("q") || "",
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 10),
      estado: searchParams.get("estado") || undefined,
    });

    return NextResponse.json(resultado);
  } catch (error) {
    console.error("Error buscando clientes:", error);
    return NextResponse.json({ error: "Error al buscar clientes" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (esEmailSoloLectura(((session.user as any)?.email || ""))) {
      return NextResponse.json(
        { error: "Usuario de consulta SOLO LECTURA: no puede crear clientes" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const cliente = await crearCliente({
      codigo: body?.codigo,
      nombre: body?.nombre,
      documento: body?.documento,
      telefono: body?.telefono,
      email: body?.email,
      direccion: body?.direccion,
      observaciones: body?.observaciones,
      estado: body?.estado,
    });

    return NextResponse.json({ ok: true, cliente });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : "Error al crear el cliente";
    console.error("Error creando cliente:", error);
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }
}
