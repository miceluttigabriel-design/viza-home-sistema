// ============================================================
// BASE DE PROVEEDORES del PEDIDO ESPECIAL — SERVIDOR
//
// La planilla de proveedores del dueño (78 filas) vive en la tabla
// ProveedorPedidoEspecial para poder EDITARLA y GUARDARLA desde la
// pantalla. Editan SOLO el supremo y los admins Vilmar/Baltazar
// (src/lib/permisos-proveedores.ts); el resto solo consulta.
//
// TABLA AUTO-GESTIONADA (mismo patrón probado de PedidoEspecialTipo /
// PedidoEspecialPresupuesto): si la tabla no existe, la primera
// operación la crea sola con SQL idempotente y la SIEMBRA con los 78
// proveedores de src/lib/proveedores-base.ts (ids determinísticos
// "prov-semilla-N", así una siembra repetida no duplica). Sin pasos
// manuales ni `prisma db push` obligatorio.
// ============================================================
import { db } from "@/lib/db";
import { PROVEEDORES_BASE } from "@/lib/proveedores-base";

export interface ProveedorGuardado {
  id: string;
  idEntidad: string;
  proveedor: string;
  vendedor: string;
  telefono: string;
  email: string;
  correoAdm: string;
  updatedBy: string;
  updatedAt: string;
}

let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2021" || code === "P2022";
};

export async function ensureTablaProveedores(): Promise<boolean> {
  if (estadoTabla === "lista") return true;
  if (estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "ProveedorPedidoEspecial" (
         "id" TEXT NOT NULL,
         "idEntidad" TEXT NOT NULL DEFAULT '',
         "proveedor" TEXT NOT NULL,
         "vendedor" TEXT NOT NULL DEFAULT '',
         "telefono" TEXT NOT NULL DEFAULT '',
         "email" TEXT NOT NULL DEFAULT '',
         "correoAdm" TEXT NOT NULL DEFAULT '',
         "createdBy" TEXT NOT NULL DEFAULT '',
         "updatedBy" TEXT NOT NULL DEFAULT '',
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "ProveedorPedidoEspecial_pkey" PRIMARY KEY ("id")
       )`
    );
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

// Siembra inicial: solo si la tabla está VACÍA. Ids determinísticos +
// skipDuplicates: si dos pedidos siembran a la vez, no se duplica nada.
async function sembrarSiVacia(): Promise<void> {
  const total = await db.proveedorPedidoEspecial.count();
  if (total > 0) return;
  await db.proveedorPedidoEspecial.createMany({
    data: PROVEEDORES_BASE.map((p, i) => ({
      id: `prov-semilla-${i + 1}`,
      idEntidad: p.idEntidad,
      proveedor: p.proveedor,
      vendedor: p.vendedor,
      telefono: p.telefono,
      email: p.email,
      correoAdm: p.correoAdm,
      createdBy: "planilla",
      updatedBy: "planilla",
    })),
    skipDuplicates: true,
  });
}

type FilaProveedor = {
  id: string;
  idEntidad: string;
  proveedor: string;
  vendedor: string;
  telefono: string;
  email: string;
  correoAdm: string;
  updatedBy: string;
  updatedAt: Date;
};

const aGuardado = (f: FilaProveedor): ProveedorGuardado => ({
  id: f.id,
  idEntidad: f.idEntidad,
  proveedor: f.proveedor,
  vendedor: f.vendedor,
  telefono: f.telefono,
  email: f.email,
  correoAdm: f.correoAdm,
  updatedBy: f.updatedBy,
  updatedAt: f.updatedAt instanceof Date ? f.updatedAt.toISOString() : String(f.updatedAt || ""),
});

// Lista completa ordenada por proveedor. Si la tabla todavía no existe,
// se crea + siembra y se reintenta una vez.
export async function listarProveedores(): Promise<ProveedorGuardado[]> {
  const intentar = async (): Promise<ProveedorGuardado[]> => {
    await sembrarSiVacia();
    const filas = await db.proveedorPedidoEspecial.findMany({
      orderBy: [{ proveedor: "asc" }, { idEntidad: "asc" }],
    });
    return filas.map(aGuardado);
  };
  try {
    return await intentar();
  } catch (error) {
    if (esErrorTablaFaltante(error) && (await ensureTablaProveedores())) {
      return intentar();
    }
    throw error;
  }
}

// ─── Validación de entrada (crear/editar) ───
export interface DatosProveedor {
  idEntidad: string;
  proveedor: string;
  vendedor: string;
  telefono: string;
  email: string;
  correoAdm: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validarDatosProveedor(body: unknown): {
  datos: DatosProveedor | null;
  error: string | null;
} {
  const b = (body || {}) as Record<string, unknown>;
  const proveedor = String(b.proveedor ?? "").trim().replace(/\s+/g, " ").slice(0, 160);
  if (!proveedor) return { datos: null, error: "Escribí el nombre del proveedor." };
  const email = String(b.email ?? "").trim().slice(0, 160);
  if (email && !EMAIL_RE.test(email))
    return { datos: null, error: "El e-mail del vendedor no parece válido." };
  const correoAdm = String(b.correoAdm ?? "").trim().slice(0, 160);
  if (correoAdm && !EMAIL_RE.test(correoAdm))
    return { datos: null, error: "El correo adm no parece válido." };
  return {
    error: null,
    datos: {
      idEntidad: String(b.idEntidad ?? "").trim().slice(0, 30),
      proveedor,
      vendedor: String(b.vendedor ?? "").trim().replace(/\s+/g, " ").slice(0, 120),
      // Teléfono: solo dígitos (con código de país), como la planilla.
      telefono: String(b.telefono ?? "").replace(/\D/g, "").slice(0, 20),
      email,
      correoAdm,
    },
  };
}

export async function crearProveedor(
  datos: DatosProveedor,
  emailUsuario: string
): Promise<ProveedorGuardado> {
  await ensureTablaProveedores();
  const fila = await db.proveedorPedidoEspecial.create({
    data: { ...datos, createdBy: emailUsuario, updatedBy: emailUsuario },
  });
  return aGuardado(fila);
}

export async function actualizarProveedor(
  id: string,
  datos: DatosProveedor,
  emailUsuario: string
): Promise<ProveedorGuardado | null> {
  await ensureTablaProveedores();
  const existe = await db.proveedorPedidoEspecial.findUnique({ where: { id } });
  if (!existe) return null;
  const fila = await db.proveedorPedidoEspecial.update({
    where: { id },
    data: { ...datos, updatedBy: emailUsuario },
  });
  return aGuardado(fila);
}

export async function eliminarProveedor(id: string): Promise<boolean> {
  await ensureTablaProveedores();
  const existe = await db.proveedorPedidoEspecial.findUnique({ where: { id } });
  if (!existe) return false;
  await db.proveedorPedidoEspecial.delete({ where: { id } });
  return true;
}
