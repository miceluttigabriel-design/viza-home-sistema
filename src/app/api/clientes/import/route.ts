// ═══════════════════════════════════════════════════════════════════════════
// ACTUALIZACIÓN MANUAL DE LA BASE DE CLIENTES (pedido del dueño)
//
// "quiero un botón que yo apriete manual y de ahí el robot actualice la base
//  de cliente… es únicamente exportar igual ya hacemos con los productos"
//
//   GET  /api/clientes/import
//        Devuelve si el usuario puede importar (admin / supremo_admin), la
//        última actualización y el total de clientes cargados.
//
//   POST /api/clientes/import   (multipart, campo "file")
//        Recibe el Excel/CSV exportado del CTR y hace UPSERT por código:
//        actualiza los existentes y agrega los nuevos. No borra nada.
//
// La lógica de lectura/guardado vive en src/lib/clientes.ts.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { esEmailSoloLectura } from "@/lib/usuarios-consulta";
import {
  importarClientes,
  totalClientes,
  ultimaImportacionClientes,
} from "@/lib/clientes";

export const runtime = "nodejs";
// Con 100.000+ clientes el archivo tarda: se le da margen en Vercel.
export const maxDuration = 300;

function puedeImportar(session: any): boolean {
  // SOLO el SUPREMO: el boton "Actualizar clientes" y la subida manual no
  // deben figurar para los demas usuarios (pedido del duenio).
  const rol = session?.user?.role;
  const email = session?.user?.email || "";
  if (esEmailSoloLectura(email)) return false;
  return rol === "supremo_admin";
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const [ultima, total] = await Promise.all([
      ultimaImportacionClientes(),
      totalClientes(),
    ]);

    return NextResponse.json({
      puedeImportar: puedeImportar(session),
      ultima,
      total,
    });
  } catch (error) {
    console.error("Error leyendo estado de clientes:", error);
    return NextResponse.json({ error: "Error al leer el estado" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!puedeImportar(session)) {
      return NextResponse.json(
        { error: "Solo el usuario supremo puede actualizar la base de clientes" },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No se encontró el archivo" }, { status: 400 });
    }

    const nombre = file.name || "clientes.xlsx";
    const buffer = Buffer.from(await file.arrayBuffer());
    const resultado = await importarClientes(buffer, nombre);

    return NextResponse.json({ ...resultado, ok: true });
  } catch (error) {
    const mensaje =
      error instanceof Error ? error.message : "Error al actualizar la base de clientes";
    console.error("Error importando clientes:", error);
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }
}
