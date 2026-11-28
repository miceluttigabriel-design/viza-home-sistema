import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { puedeUsarEncargadoCompra } from "@/lib/acceso-encargado-compra";
import { leerVentasMensuales } from "@/lib/venta-mensual";

// ═══════════════════════════════════════════════════════════════════
// VENTAS MENSUALES DEL BOTÓN COMPRAS
// GET /api/stock/ventas-mensuales?mes=YYYY-MM
// Sin ?mes usa el mes actual de Paraguay (America/Asuncion).
// La venta se detecta por BAJADA de stock en NE/KT/LP/STD: CENTRAL y
// STOCK TOTAL no se cuentan. El mes va en la clave, así arranca en cero
// cada 1º sin borrar el historial de los meses anteriores.
// ═══════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    const role = String((session.user as { role?: string | null })?.role || "");
    const email = String((session.user as { email?: string | null })?.email || "");
    if (!puedeUsarEncargadoCompra(email, role)) {
      return NextResponse.json(
        { error: "El Departamento de Compra está habilitado solo para el supremo y los usuarios autorizados" },
        { status: 403 }
      );
    }

    const mes = new URL(req.url).searchParams.get("mes") || undefined;
    const datos = await leerVentasMensuales(mes);
    return NextResponse.json(datos);
  } catch (error: unknown) {
    console.error("Error en /api/stock/ventas-mensuales:", error);
    return NextResponse.json(
      {
        error:
          (error as { message?: string })?.message ||
          "No se pudieron leer las ventas mensuales",
      },
      { status: 500 }
    );
  }
}
