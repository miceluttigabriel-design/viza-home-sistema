// ═══════════════════════════════════════════════════════════════════════════
// BASE DE CLIENTES (pedido del dueño)
//
// "quiero un buscador por código de cliente… ya tenemos todos los clientes
//  dentro del CTR… es únicamente exportar igual ya hacemos con los productos
//  para la base… y una opción también de nuevo cliente… quiero un botón que
//  yo apriete manual y de ahí el robot actualice la base de cliente"
//
// · La base vive en la tabla Cliente (Prisma) con las columnas del export
//   del CTR: CODIGO, NOMBRE, DOCUMENTO, TELEFONO, ESTADO (+ email/dirección).
// · El botón manual sube el Excel/CSV exportado del CTR y hace UPSERT por
//   código: actualiza los que ya están y agrega los nuevos. No borra nada.
// · El buscador pega por código, nombre, documento (CI/RUC) o teléfono.
//
// Tabla AUTO-GESTIONADA: si el `prisma db push` todavía no corrió, la primera
// operación crea la tabla sola con SQL idempotente (mismo patrón que
// ProductMinMax / ProductCapacidad). Si algo falla, el resto de la app sigue
// funcionando igual.
// ═══════════════════════════════════════════════════════════════════════════
import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";

export interface ClienteDTO {
  id: string;
  codigo: string;
  nombre: string;
  documento: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  observaciones: string | null;
  estado: string;
  origen: string;
}

export interface ClienteSeleccion {
  codigo: string;
  nombre: string;
  documento: string;
  telefono: string;
  email: string;
  direccion: string;
}

export interface ClienteImportResultado {
  ok: boolean;
  archivo: string;
  leidos: number;
  nuevos: number;
  actualizados: number;
  omitidos: number;
  errores: string[];
}

export interface UltimaImportacionCliente {
  archivo: string | null;
  leidos: number;
  nuevos: number;
  actualizados: number;
  omitidos: number;
  fecha: string; // ISO
}

// ─── DDL idempotente (mismos nombres que el schema de Prisma) ──────────────
let estadoTabla: "desconocida" | "lista" | "sinDDL" = "desconocida";

const esErrorTablaFaltante = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return code === "P2021" || code === "P2022";
};

export async function ensureTablaClientes(): Promise<boolean> {
  if (estadoTabla === "lista") return true;
  if (estadoTabla === "sinDDL") return false;
  try {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "Cliente" (
         "id" TEXT NOT NULL,
         "codigo" TEXT NOT NULL,
         "nombre" TEXT NOT NULL,
         "documento" TEXT,
         "telefono" TEXT,
         "email" TEXT,
         "direccion" TEXT,
         "observaciones" TEXT,
         "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
         "origen" TEXT NOT NULL DEFAULT 'CTR',
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "Cliente_pkey" PRIMARY KEY ("id")
       )`
    );
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "Cliente_codigo_key" ON "Cliente"("codigo")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "Cliente_nombre_idx" ON "Cliente"("nombre")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "Cliente_documento_idx" ON "Cliente"("documento")`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "Cliente_telefono_idx" ON "Cliente"("telefono")`
    );
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "ClienteImportLog" (
         "id" TEXT NOT NULL,
         "archivo" TEXT,
         "leidos" INTEGER NOT NULL DEFAULT 0,
         "nuevos" INTEGER NOT NULL DEFAULT 0,
         "actualizados" INTEGER NOT NULL DEFAULT 0,
         "omitidos" INTEGER NOT NULL DEFAULT 0,
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "ClienteImportLog_pkey" PRIMARY KEY ("id")
       )`
    );
    estadoTabla = "lista";
    return true;
  } catch {
    estadoTabla = "sinDDL";
    return false;
  }
}

// ─── Helpers de limpieza ───────────────────────────────────────────────────
function limpiar(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor).replace(/\s+/g, " ").trim();
}

function normalizarEstado(valor: unknown): string {
  const estado = limpiar(valor).toUpperCase();
  return estado || "ACTIVO";
}

function normalizarHeader(valor: unknown): string {
  return limpiar(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
}

// ─── Búsqueda para el selector del presupuesto ─────────────────────────────
export async function buscarClientes(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  estado?: string;
}): Promise<{ clientes: ClienteDTO[]; total: number; page: number; pageSize: number; totalPages: number }> {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(params.pageSize) || 10));

  const ejecutar = async () => {
    const q = limpiar(params.q);
    const where: any = {};
    if (q) {
      where.OR = [
        { codigo: { contains: q, mode: "insensitive" } },
        { nombre: { contains: q, mode: "insensitive" } },
        { documento: { contains: q, mode: "insensitive" } },
        { telefono: { contains: q, mode: "insensitive" } },
      ];
    }
    if (params.estado) where.estado = params.estado.toUpperCase();

    const [total, filas] = await db.$transaction([
      db.cliente.count({ where }),
      db.cliente.findMany({
        where,
        orderBy: [{ nombre: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          codigo: true,
          nombre: true,
          documento: true,
          telefono: true,
          email: true,
          direccion: true,
          observaciones: true,
          estado: true,
          origen: true,
        },
      }),
    ]);
    return { filas, total };
  };

  let resultado: { filas: ClienteDTO[]; total: number };
  try {
    resultado = await ejecutar();
  } catch (error) {
    if (!esErrorTablaFaltante(error)) throw error;
    const creada = await ensureTablaClientes();
    if (!creada) return { clientes: [], total: 0, page, pageSize, totalPages: 1 };
    resultado = await ejecutar();
  }

  const { filas, total } = resultado;
  return {
    clientes: filas,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ─── Alta manual de cliente ────────────────────────────────────────────────
export interface NuevoClienteInput {
  codigo?: string;
  nombre: string;
  documento?: string;
  telefono?: string;
  email?: string;
  direccion?: string;
  observaciones?: string;
  estado?: string;
}

async function siguienteCodigo(): Promise<string> {
  // Postgres: toma el mayor código numérico de la base y suma 1.
  const filas = await db.$queryRaw<Array<{ max: bigint | null }>>(
    Prisma.sql`SELECT MAX(NULLIF(regexp_replace("codigo", '\\D', '', 'g'), '')::bigint) AS max FROM "Cliente"`
  );
  const max = filas[0]?.max;
  const siguiente = (max === null || max === undefined ? BigInt(0) : max) + BigInt(1);
  return siguiente.toString();
}

export async function crearCliente(input: NuevoClienteInput): Promise<ClienteDTO> {
  const creada = await ensureTablaClientes();
  if (!creada) throw new Error("No se pudo preparar la tabla de clientes");

  const nombre = limpiar(input.nombre);
  if (!nombre) throw new Error("El nombre del cliente es obligatorio");

  let codigo = limpiar(input.codigo);
  if (!codigo) codigo = await siguienteCodigo();

  const yaExiste = await db.cliente.findUnique({ where: { codigo } });
  if (yaExiste) {
    throw new Error(`Ya existe un cliente con el código ${codigo}`);
  }

  return db.cliente.create({
    data: {
      codigo,
      nombre,
      documento: limpiar(input.documento) || null,
      telefono: limpiar(input.telefono) || null,
      email: limpiar(input.email) || null,
      direccion: limpiar(input.direccion) || null,
      observaciones: limpiar(input.observaciones) || null,
      estado: normalizarEstado(input.estado),
      origen: "MANUAL",
    },
    select: {
      id: true,
      codigo: true,
      nombre: true,
      documento: true,
      telefono: true,
      email: true,
      direccion: true,
      observaciones: true,
      estado: true,
      origen: true,
    },
  });
}

// ─── Lectura del Excel/CSV exportado del CTR ───────────────────────────────
const CAMPOS_CLIENTE: Record<string, string[]> = {
  codigo: [
    "CODIGO",
    "COD",
    "CODIGOCLIENTE",
    "CODCLIENTE",
    "NROCLIENTE",
    "NUMEROCLIENTE",
    "NRO",
    "CODIGOENTIDAD",
    "CODENTIDAD",
    "NROENTIDAD",
  ],
  nombre: [
    "NOMBRE",
    "NOMBRECOMPLETO",
    "CLIENTE",
    "RAZONSOCIAL",
    "NOMBREYAPELLIDO",
    "NOMBRES",
    "TITULAR",
    "NOMBREENTIDAD",
    "DENOMINACION",
    "APELLIDOYNOMBRE",
  ],
  documento: [
    "DOCUMENTO",
    "DOC",
    "CI",
    "CEDULA",
    "RUC",
    "CIRUC",
    "CEDULAIDENTIDAD",
    "CICLIENTE",
    "DOCUMENTOIDENTIDAD",
    "CIRUC",
    "RUCCH",
    "NRODOCUMENTO",
    "NRODOC",
    "DOCUMENTONRO",
    "RUCENTIDAD",
  ],
  telefono: [
    "TELEFONO",
    "TEL",
    "CELULAR",
    "WHATSAPP",
    "TELEFONOWHATSAPP",
    "TELEFONOCELULAR",
    "CONTACTO",
    "MOVIL",
    "TELEFONOENTIDAD",
    "TELENTIDAD",
  ],
  estado: ["ESTADO", "SITUACION", "STATUS", "CONDICION"],
  email: ["EMAIL", "CORREO", "CORREOELECTRONICO", "MAIL"],
  direccion: ["DIRECCION", "DOMICILIO", "DIRECCIONPARTICULAR", "DIRECCIONCLIENTE"],
};

function mapearHeaders(fila: unknown[]): Record<string, number> | null {
  const mapa: Record<string, number> = {};
  fila.forEach((celda, indice) => {
    const header = normalizarHeader(celda);
    if (!header) return;
    for (const [campo, alias] of Object.entries(CAMPOS_CLIENTE)) {
      if (mapa[campo] !== undefined) continue;
      if (alias.includes(header)) {
        mapa[campo] = indice;
        break;
      }
    }
  });
  // Para que sirva, como mínimo tiene que haber código y nombre.
  if (mapa.codigo === undefined || mapa.nombre === undefined) return null;
  return mapa;
}

function leerMatriz(buffer: Buffer, nombreArchivo: string): unknown[][] {
  const esCsv = /\.csv$/i.test(nombreArchivo);
  let wb: XLSX.WorkBook;
  if (esCsv) {
    const texto = buffer.toString("utf8");
    // El export del CTR puede venir con coma, punto y coma o tab.
    const primeraLinea = texto.split(/\r?\n/, 1)[0] || "";
    const contar = (c: string) => primeraLinea.split(c).length - 1;
    const candidatos: Array<[string, number]> = [
      [",", contar(",")],
      [";", contar(";")],
      ["\t", contar("\t")],
    ];
    candidatos.sort((a, b) => b[1] - a[1]);
    const separador = candidatos[0][1] > 0 ? candidatos[0][0] : ",";
    wb = XLSX.read(texto, { type: "string", FS: separador, raw: true });
  } else {
    wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  }
  const hoja = wb.Sheets[wb.SheetNames[0]];
  if (!hoja) return [];
  return XLSX.utils.sheet_to_json<unknown[]>(hoja, {
    header: 1,
    raw: true,
    defval: "",
    blankrows: false,
  });
}

export async function importarClientes(
  buffer: Buffer,
  nombreArchivo: string
): Promise<ClienteImportResultado> {
  const resultado: ClienteImportResultado = {
    ok: false,
    archivo: nombreArchivo,
    leidos: 0,
    nuevos: 0,
    actualizados: 0,
    omitidos: 0,
    errores: [],
  };

  const lista = await ensureTablaClientes();
  if (!lista) throw new Error("No se pudo preparar la tabla de clientes");

  const matriz = leerMatriz(buffer, nombreArchivo);
  if (matriz.length === 0) throw new Error("El archivo no tiene filas");

  // La fila de encabezados no siempre es la primera: se busca en las primeras.
  let indiceHeader = -1;
  let headers: Record<string, number> | null = null;
  for (let i = 0; i < Math.min(20, matriz.length); i++) {
    const posible = mapearHeaders(matriz[i] || []);
    if (posible) {
      indiceHeader = i;
      headers = posible;
      break;
    }
  }
  if (!headers) {
    throw new Error(
      "No se encontraron las columnas CODIGO y NOMBRE. Exportá la lista del CTR con esos títulos."
    );
  }

  const valor = (fila: unknown[], campo: string): string => {
    const col = headers![campo];
    if (col === undefined) return "";
    return limpiar(fila[col]);
  };

  // Deduplicar por código (si el export repite, gana la última fila).
  const porCodigo = new Map<string, {
    codigo: string;
    nombre: string;
    documento: string | null;
    telefono: string | null;
    email: string | null;
    direccion: string | null;
    observaciones: string | null;
    estado: string;
  }>();

  for (let i = indiceHeader + 1; i < matriz.length; i++) {
    const fila = matriz[i] || [];
    const codigo = valor(fila, "codigo");
    const nombre = valor(fila, "nombre");
    resultado.leidos++;
    if (!codigo) {
      resultado.omitidos++;
      if (resultado.errores.length < 20) {
        resultado.errores.push(`Fila ${i + 1}: sin código, se omite`);
      }
      continue;
    }
    if (!nombre) {
      resultado.omitidos++;
      if (resultado.errores.length < 20) {
        resultado.errores.push(`Fila ${i + 1}: sin nombre, se omite`);
      }
      continue;
    }
    porCodigo.set(codigo, {
      codigo,
      nombre,
      documento: valor(fila, "documento") || null,
      telefono: valor(fila, "telefono") || null,
      email: valor(fila, "email") || null,
      direccion: valor(fila, "direccion") || null,
      observaciones: null,
      estado: normalizarEstado(valor(fila, "estado")),
    });
  }

  const filas = [...porCodigo.values()];
  const TAMANO_LOTE = 500;

  for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
    const lote = filas.slice(i, i + TAMANO_LOTE);
    const codigos = lote.map((c) => c.codigo);
    const existentes = await db.cliente.count({ where: { codigo: { in: codigos } } });

    const values = lote.map(
      (c) =>
        Prisma.sql`(${randomUUID()}, ${c.codigo}, ${c.nombre}, ${c.documento}, ${c.telefono}, ${c.email}, ${c.direccion}, ${c.observaciones}, ${c.estado}, ${"CTR"}, NOW(), NOW())`
    );

    await db.$executeRaw(
      Prisma.sql`
        INSERT INTO "Cliente" (
          "id", "codigo", "nombre", "documento", "telefono", "email",
          "direccion", "observaciones", "estado", "origen", "createdAt", "updatedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("codigo") DO UPDATE SET
          "nombre" = EXCLUDED."nombre",
          "documento" = EXCLUDED."documento",
          "telefono" = EXCLUDED."telefono",
          "email" = EXCLUDED."email",
          "direccion" = EXCLUDED."direccion",
          "estado" = EXCLUDED."estado",
          "updatedAt" = NOW()
      `
    );

    resultado.nuevos += lote.length - existentes;
    resultado.actualizados += existentes;
  }

  resultado.ok = true;

  // Registro para el cuadrito "última actualización" del botón.
  try {
    await db.$executeRaw(
      Prisma.sql`
        INSERT INTO "ClienteImportLog" ("id", "archivo", "leidos", "nuevos", "actualizados", "omitidos", "createdAt")
        VALUES (${randomUUID()}, ${nombreArchivo}, ${resultado.leidos}, ${resultado.nuevos}, ${resultado.actualizados}, ${resultado.omitidos}, NOW())
      `
    );
  } catch {
    // el log es informativo: si falla, la importación ya está hecha igual
  }

  return resultado;
}

export async function ultimaImportacionClientes(): Promise<UltimaImportacionCliente | null> {
  const creada = await ensureTablaClientes();
  if (!creada) return null;
  try {
    const filas = await db.$queryRaw<
      Array<{
        archivo: string | null;
        leidos: number;
        nuevos: number;
        actualizados: number;
        omitidos: number;
        createdAt: Date;
      }>
    >(
      Prisma.sql`SELECT "archivo", "leidos", "nuevos", "actualizados", "omitidos", "createdAt"
                 FROM "ClienteImportLog" ORDER BY "createdAt" DESC LIMIT 1`
    );
    const fila = filas[0];
    if (!fila) return null;
    return {
      archivo: fila.archivo,
      leidos: Number(fila.leidos) || 0,
      nuevos: Number(fila.nuevos) || 0,
      actualizados: Number(fila.actualizados) || 0,
      omitidos: Number(fila.omitidos) || 0,
      fecha: new Date(fila.createdAt).toISOString(),
    };
  } catch {
    return null;
  }
}

export async function totalClientes(): Promise<number> {
  const creada = await ensureTablaClientes();
  if (!creada) return 0;
  try {
    return await db.cliente.count();
  } catch {
    return 0;
  }
}
