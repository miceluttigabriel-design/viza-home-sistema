import ExcelJS from "exceljs";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { puedeUsarEncargadoCompra } from "@/lib/acceso-encargado-compra";
import { esEmailSoloLectura } from "@/lib/usuarios-consulta";
import { db } from "@/lib/db";
import { whereParaFiltrosBase } from "@/lib/filtros-base-export";
import { calcularPlanCompra, type FilaCompra } from "@/lib/encargado-compra";
import { cargarDatosEncargado } from "@/lib/encargado-datos";
import { leerVentasMensuales, mesParaguay } from "@/lib/venta-mensual";

// ═══════════════════════════════════════════════════════════════════
// RELATORIO DE COMPRAS — botón al lado de COMPRAS en LA BASE
//
// Pedido del dueño: el Excel respeta EXACTAMENTE los filtros de la Base
// (búsqueda, proveedor, etiquetas, columnas — y se pueden combinar). Sin
// filtros, baja TODOS los productos que disparan la regla MIN / MAX.
// Trae: COD, DESCRIPCION, COLOR, CANTIDAD A COMPRAR, PRIORIDAD y los
// ULTIMOS VENDIDOS DEL MES por sucursal (NE/KT/LP/STD). CENTRAL y STOCK
// TOTAL nunca cuentan como venta.
//
// Usa el MISMO motor que el botón COMPRAS (soloMinMax=1), sin IA y sin
// guardar historial. El sistema recomienda: no genera órdenes de compra.
// ═══════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const txt = (valor: unknown): string => String(valor ?? "").trim();
const num = (valor: unknown): number => Math.round(Number(valor) || 0);

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const role = String((session.user as any)?.role || "");
    const email = String((session.user as any)?.email || "").trim().toLowerCase();
    if (!puedeUsarEncargadoCompra(email, role)) {
      return NextResponse.json(
        {
          error:
            "El Departamento de Compra está habilitado solo para el supremo y los usuarios autorizados",
        },
        { status: 403 }
      );
    }

    const veBaseCompleta =
      role === "admin" ||
      role === "supremo_admin" ||
      role === "vip" ||
      esEmailSoloLectura(email, role);

    const { searchParams } = new URL(req.url);

    // 1) LOS MISMOS FILTROS DE LA BASE. Sin parámetros el where queda vacío.
    const where = await whereParaFiltrosBase(searchParams, veBaseCompleta);
    const productosBase = await db.product.findMany({
      where,
      select: { id: true, sku: true },
    });
    const skUsPermitidos = new Set(productosBase.map((p) => p.sku));

    // 2) MISMO CÁLCULO DEL BOTÓN COMPRAS: SOLO MIN/MAX.
    const { nodos, productos } = await cargarDatosEncargado("compra");
    const plan = calcularPlanCompra({
      nodos,
      productos,
      generadoEn: new Date().toISOString(),
      soloMinMax: true,
    });

    // 3) INTERSECCIÓN: necesidad de compra ∩ lo que el admin está viendo.
    const filas = plan.filas.filter((f) => skUsPermitidos.has(f.sku));

    // 4) ÚLTIMOS VENDIDOS DEL MES (solo NE/KT/LP/STD; el mes va en la clave).
    const ventas = await leerVentasMensuales();
    const ventasPorSku = new Map(ventas.ranking.map((v) => [v.sku, v]));
    const mes = ventas.mes || mesParaguay();

    // ─── Excel ────────────────────────────────────────────────────────────
    const wb = new ExcelJS.Workbook();
    wb.creator = "VIZA HOME";
    wb.created = new Date();
    const ws = wb.addWorksheet("RELATORIO DE COMPRAS", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    type Col = {
      header: string;
      width: number;
      fn: (f: FilaCompra) => string | number;
    };
    const columnas: Col[] = [
      { header: "COD", width: 13, fn: (f) => txt(f.sku) },
      { header: "DESCRIPCION", width: 52, fn: (f) => txt(f.producto) },
      {
        header: "COLOR",
        width: 18,
        fn: (f) =>
          txt(
            f.color ||
              (Array.isArray(f.colores) && f.colores.length > 0
                ? f.colores.join(" / ")
                : "")
          ),
      },
      { header: "PROVEEDOR", width: 24, fn: (f) => txt(f.proveedor) },
      { header: "STOCK TOTAL", width: 13, fn: (f) => num(f.stockSucursales + f.central) },
      { header: "MIN", width: 10, fn: (f) => (f.stockMin === null ? "" : num(f.stockMin)) },
      { header: "MAX", width: 10, fn: (f) => (f.stockMax === null ? "" : num(f.stockMax)) },
      { header: "CANTIDAD A COMPRAR", width: 20, fn: (f) => num(f.compra) },
      { header: "PRIORIDAD", width: 12, fn: (f) => txt(f.prioridad) },
      { header: "REGLA", width: 12, fn: () => "MIN/MAX" },
      {
        header: "ULTIMOS VENDIDOS DEL MES",
        width: 24,
        fn: (f) => num(ventasPorSku.get(f.sku)?.total ?? 0),
      },
      {
        header: "NE",
        width: 9,
        fn: (f) => num(ventasPorSku.get(f.sku)?.porSucursal["NUEVA ESPERANZA"] ?? 0),
      },
      {
        header: "KT",
        width: 9,
        fn: (f) => num(ventasPorSku.get(f.sku)?.porSucursal["KATUETE"] ?? 0),
      },
      {
        header: "LP",
        width: 9,
        fn: (f) => num(ventasPorSku.get(f.sku)?.porSucursal["LA PALOMA"] ?? 0),
      },
      {
        header: "STD",
        width: 9,
        fn: (f) => num(ventasPorSku.get(f.sku)?.porSucursal["SALTOS DEL GUAIRA"] ?? 0),
      },
      { header: "MES", width: 13, fn: () => mes },
    ];

    const header = ws.getRow(1);
    columnas.forEach((c, i) => {
      const cell = header.getCell(i + 1);
      cell.value = c.header;
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0D3D5E" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FF0F2A3D" } },
        left: { style: "thin", color: { argb: "FF0F2A3D" } },
        bottom: { style: "thin", color: { argb: "FF0F2A3D" } },
        right: { style: "thin", color: { argb: "FF0F2A3D" } },
      };
      ws.getColumn(i + 1).width = c.width;
    });
    header.height = 32;

    const numericas = new Set([5, 6, 7, 8, 10, 11, 12, 13, 14]);
    filas.forEach((f, idx) => {
      const row = ws.getRow(idx + 2);
      columnas.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        const valor = c.fn(f);
        cell.value = valor === "" ? null : valor;
        cell.font = { size: 10, color: { argb: "FF1C1917" } };
        cell.alignment = {
          horizontal: numericas.has(i + 1) ? "right" : "left",
          vertical: "middle",
        };
        if (numericas.has(i + 1)) cell.numFmt = "#,##0";
        cell.border = { bottom: { style: "hair", color: { argb: "FFE7E5E4" } } };
        if (idx % 2 === 1) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAF9F6" } };
        }
      });
      row.height = 17;
    });

    const totalRow = ws.getRow(filas.length + 2);
    totalRow.getCell(1).value = `TOTAL (${filas.length} código${filas.length === 1 ? "" : "s"})`;
    totalRow.getCell(8).value = filas.reduce((acc, f) => acc + num(f.compra), 0);
    totalRow.getCell(10).value = filas.reduce(
      (acc, f) => acc + num(ventasPorSku.get(f.sku)?.total ?? 0),
      0
    );
    for (let c = 1; c <= columnas.length; c++) {
      const cell = totalRow.getCell(c);
      cell.font = { bold: true, size: 10, color: { argb: "FF6B531F" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3E3B8" } };
      if (c === 8 || c === 10) {
        cell.numFmt = "#,##0";
        cell.alignment = { horizontal: "right" };
      }
    }
    totalRow.height = 20;

    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(2, filas.length + 1), column: columnas.length },
    };
    ws.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:1",
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    };

    const resumen = wb.addWorksheet("RESUMEN");
    const filtrosAplicados: string[] = [];
    if (txt(searchParams.get("search"))) filtrosAplicados.push(`BÚSQUEDA: ${txt(searchParams.get("search"))}`);
    if (txt(searchParams.get("etiquetaColor"))) {
      filtrosAplicados.push(`ETIQUETA: ${txt(searchParams.get("etiquetaColor"))}`);
    }
    const filtrosCrudos = txt(searchParams.get("filters"));
    if (filtrosCrudos) filtrosAplicados.push(`COLUMNAS: ${filtrosCrudos}`);
    const lineasResumen: Array<[string, string | number]> = [
      ["RELATORIO DE COMPRAS", ""],
      ["REGLA", "STOCK TOTAL < MIN → comprar hasta MAX (solo productos con MIN en LA BASE)"],
      ["MES DE VENTAS", mes],
      ["GENERADO EN", new Date().toLocaleString("es-PY", { timeZone: "America/Asuncion" })],
      ["FILTROS", filtrosAplicados.length > 0 ? filtrosAplicados.join(" | ") : "NINGUNO (todos los productos según MIN/MAX)"],
      ["CÓDIGOS A COMPRAR", filas.length],
      ["UNIDADES A COMPRAR", filas.reduce((acc, f) => acc + num(f.compra), 0)],
      ["ULTIMOS VENDIDOS DEL MES", filas.reduce((acc, f) => acc + num(ventasPorSku.get(f.sku)?.total ?? 0), 0)],
      ["VENTAS", "NE / KT / LP / STD. CENTRAL y STOCK TOTAL NO cuentan."],
    ];
    lineasResumen.forEach(([k, v], i) => {
      const row = resumen.getRow(i + 1);
      row.getCell(1).value = k;
      row.getCell(2).value = v;
      row.getCell(1).font = { bold: true, color: { argb: "FF0D3D5E" } };
      row.getCell(2).alignment = { wrapText: true, vertical: "middle" };
    });
    resumen.getColumn(1).width = 30;
    resumen.getColumn(2).width = 110;

    const buffer = await wb.xlsx.writeBuffer();
    const fecha = mes.replace("-", "");
    const filename = `RELATORIO_COMPRAS_${fecha}.xlsx`;

    return new NextResponse(Buffer.from(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Total-Productos": String(filas.length),
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });
  } catch (error: any) {
    console.error("Error exportando relatorio de compras:", error);
    return NextResponse.json(
      { error: error?.message || "No se pudo generar el relatorio de compras" },
      { status: 500 }
    );
  }
}
