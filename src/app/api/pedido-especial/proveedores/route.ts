// ─── BASE DE PROVEEDORES del PEDIDO ESPECIAL (pedido del dueño) ───
//
// GET    → cualquier usuario logueado VISUALIZA la base completa.
//          Devuelve { proveedores, puedeEditar } — puedeEditar solo
//          true para el supremo y los admins Vilmar/Baltazar.
// POST   → crear proveedor.   SOLO supremo / Vilmar / Baltazar.
// PUT    → editar proveedor.  SOLO supremo / Vilmar / Baltazar.
// DELETE → eliminar proveedor. SOLO supremo / Vilmar / Baltazar.
//
// El permiso se re-valida SIEMPRE en el servidor (la UI solo oculta
// los botones): ver src/lib/permisos-proveedores.ts.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { puedeEditarProveedores } from "@/lib/permisos-proveedores";
import {
  actualizarProveedor,
  crearProveedor,
  eliminarProveedor,
  listarProveedores,
  validarDatosProveedor,
} from "@/lib/proveedores-pedido-especial";

async function sesionYPermiso() {
  const session = await getServerSession(authOptions);
  if (!session) return null;
  const email = (session.user?.email || "").trim().toLowerCase();
  const role = (session.user as { role?: string } | undefined)?.role;
  return { email, role, puedeEditar: puedeEditarProveedores(role, email) };
}

const sinPermiso = () =>
  NextResponse.json(
    {
      error:
        "Solo el usuario Supremo y los admins Vilmar y Baltazar pueden editar la base de proveedores.",
    },
    { status: 403 }
  );

export async function GET() {
  try {
    const s = await sesionYPermiso();
    if (!s) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const proveedores = await listarProveedores();
    return NextResponse.json({ proveedores, puedeEditar: s.puedeEditar });
  } catch (error) {
    console.error("Error listando proveedores:", error);
    return NextResponse.json(
      { error: "No se pudo cargar la base de proveedores." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const s = await sesionYPermiso();
    if (!s) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (!s.puedeEditar) return sinPermiso();
    const body = await req.json().catch(() => ({}));
    const { datos, error } = validarDatosProveedor(body);
    if (!datos) return NextResponse.json({ error }, { status: 400 });
    const proveedor = await crearProveedor(datos, s.email);
    return NextResponse.json({ proveedor });
  } catch (error) {
    console.error("Error creando proveedor:", error);
    return NextResponse.json(
      { error: "No se pudo guardar el proveedor." },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const s = await sesionYPermiso();
    if (!s) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (!s.puedeEditar) return sinPermiso();
    const body = await req.json().catch(() => ({}));
    const id = String(body?.id ?? "").trim();
    if (!id)
      return NextResponse.json({ error: "Falta el proveedor a editar." }, { status: 400 });
    const { datos, error } = validarDatosProveedor(body);
    if (!datos) return NextResponse.json({ error }, { status: 400 });
    const proveedor = await actualizarProveedor(id, datos, s.email);
    if (!proveedor)
      return NextResponse.json(
        { error: "Ese proveedor ya no existe en la base." },
        { status: 404 }
      );
    return NextResponse.json({ proveedor });
  } catch (error) {
    console.error("Error editando proveedor:", error);
    return NextResponse.json(
      { error: "No se pudo guardar el proveedor." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const s = await sesionYPermiso();
    if (!s) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (!s.puedeEditar) return sinPermiso();
    const body = await req.json().catch(() => ({}));
    const id = String(body?.id ?? "").trim();
    if (!id)
      return NextResponse.json({ error: "Falta el proveedor a eliminar." }, { status: 400 });
    const ok = await eliminarProveedor(id);
    if (!ok)
      return NextResponse.json(
        { error: "Ese proveedor ya no existe en la base." },
        { status: 404 }
      );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error eliminando proveedor:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar el proveedor." },
      { status: 500 }
    );
  }
}
