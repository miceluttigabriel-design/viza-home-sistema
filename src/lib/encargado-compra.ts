// ═══════════════════════════════════════════════════════════════════
// DEPARTAMENTO DE COMPRA — MOTOR DE CÁLCULO (Task 161)
//
// Pedido del dueño: "el cuadro de necesidades va a pertenecer al
// DEPARTAMENTO DE COMPRA... que trabaje de la misma forma... allá adentro
// él va analizar la necesidad de la compra".
//
// QUÉ HACE (determinístico, sin IA):
//   · Lee el stock real de las 4 sucursales + CENTRAL y las ventas
//     detectadas (bajadas de stock entre análisis).
//   · CENTRAL (stock ya comprado, en tránsito o en depósito) SOLO cuenta
//     como stock disponible: NUNCA es destino de compra. El ENCARGADO DE
//     DISTRIBUCIÓN lo reparte entre las sucursales.
//   · Si LA BASE tiene MIN / MAX para el producto, ESA REGLA MANDA: con
//     STOCK TOTAL (4 sucursales + CENTRAL) por debajo del MIN, se compra
//     hasta completar el MAX. Es lo que dispara el botón COMPRAS de la Base.
//   · Sin MIN configurado, Calcula el objetivo SOLO de las 4 sucursales de
//     venta:
//       - con STOCK IDEAL: la suma de los ideales de las sucursales;
//       - sin ideal: el stock actual + lo vendido (reponer lo que salió).
//   · Necesidad de compra = lo que falta a las sucursales después de contar
//     TODO el stock disponible (sucursales + CENTRAL). Si CENTRAL alcanza,
//     la necesidad es 0: eso lo cubre el DEPARTAMENTO DISTRIBUCIÓN/LOGÍSTICA.
//   · Prioriza por quiebre (0 en sucursales) y por ventas detectadas.
//   · Agrupa por PROVEEDOR (columna FABRICANTE de la Base), TIPO y COLOR.
//
// REGLA DE ORO: el sistema NO genera órdenes de compra ni compra nada.
// Solo recomienda y deja el PDF listo para que el dueño decida.
// ═══════════════════════════════════════════════════════════════════

import {
  SUCURSALES_BALANCE,
  codigoNumero,
  ordenarSucursales,
  type EntradaPlanEncargado,
  type EntradaProductoEncargado,
} from "@/lib/encargado-distribucion";
import { esBienDeEmpresa } from "@/lib/bienes-empresa";

// Task 161 + Task 168 (pedido del dueño): el Departamento de Compra trabaja con:
//   · productos SELECCIONADO (etiqueta verde) o PARA PEDIDO (etiqueta azul);
//   · productos SIN etiqueta (en blanco, todavía sin categoría);
//   · códigos desde 100.000 en adelante (los códigos viejos se descartan).
// Cualquier otra etiqueta (DESCONTINUADO, QUEMA STOCK, etc.) queda FUERA:
// si un producto en blanco recibe una etiqueta de DESCONTINUADO, el Encargado
// de Compra deja de considerarlo.
export const CODIGO_MINIMO_COMPRA = 100_000;

export function codigoCompraValido(sku: unknown): boolean {
  const n = codigoNumero(sku);
  return n !== null && n >= CODIGO_MINIMO_COMPRA;
}

export type PrioridadCompra = "ALTA" | "MEDIA" | "BAJA";
export type ReglaCompra = "MINMAX" | "IDEAL" | "VENTAS";

export const PRIORIDAD_ORDEN: Record<PrioridadCompra, number> = {
  ALTA: 0,
  MEDIA: 1,
  BAJA: 2,
};

export interface DetalleSucursalCompra {
  sucursal: string;
  saldo: number;
  objetivo: number;
  falta: number;
  vendido: number;
}

export interface FilaCompra {
  sku: string;
  producto: string;
  tipo: string | null;
  color: string | null;
  colores: string[];
  marca: string | null;
  proveedor: string;
  categoria: string | null;
  /** saldo por sucursal (sin CENTRAL) */
  saldos: Record<string, number>;
  central: number;
  stockSucursales: number;
  stockRed: number; // sucursales + CENTRAL
  objetivoRed: number;
  faltaRed: number;
  compra: number;
  vendidoRed: number;
  prioridad: PrioridadCompra;
  /** qué regla disparó la fila: MIN/MAX de la Base, Stock Ideal o ventas */
  regla: ReglaCompra;
  /** NULL = el producto no tiene MIN/MAX configurado en LA BASE */
  stockMin: number | null;
  stockMax: number | null;
  detalle: DetalleSucursalCompra[];
}

export interface ProveedorCompra {
  proveedor: string;
  productos: number;
  unidades: number;
  prioritarios: number;
}

// Venta detectada por BAJA DE STOCK en una sucursal desde la última foto:
//   anterior = lo que había antes, actual = lo que hay hoy, vendido = la baja.
// El dueño pidió que esto se muestre aunque la sucursal haya quedado en 0 o
// el producto ya no aparezca en ninguna sucursal.
export interface VentaCompra {
  sku: string;
  producto: string;
  tipo: string | null;
  color: string | null;
  proveedor: string;
  sucursal: string;
  anterior: number;
  actual: number;
  vendido: number;
}

export interface ResumenCompra {
  productos: number;
  unidades: number;
  proveedores: number;
  prioridadAlta: number;
  prioridadMedia: number;
  prioridadBaja: number;
  productosAnalizados: number;
  productosConVenta: number;
  unidadesVendidas: number;
  unidadesEnCentral: number;
  /** productos descartados por tener una etiqueta que no es SELECCIONADO
   *  (verde) ni PARA PEDIDO (azul); los productos SIN etiqueta SÍ se analizan */
  noSeleccionados: number;
  /** productos descartados por código menor a 100.000 */
  codigosIgnorados: number;
  /** filas disparadas por MIN/MAX de LA BASE */
  porMinMax: number;
  /** productos con MIN/MAX cargado, aún los que no disparan compra */
  minMaxConfigurados: number;
}

export interface PlanCompra {
  generadoEn: string;
  modo: ReglaCompra | "MIXTO";
  /** true = plan del botón COMPRAS: ningún otro criterio entra */
  soloMinMax: boolean;
  sucursales: string[];
  nodos: string[];
  filas: FilaCompra[];
  proveedores: ProveedorCompra[];
  /** bajas de stock por sucursal (aunque el producto ya no exista en la red) */
  ventas: VentaCompra[];
  resumen: ResumenCompra;
  alertas: string[];
}

// Task 169 (pedido del dueño): PDF POR PROVEEDOR.
// Toma el plan completo y devuelve una vista SOLO de ese proveedor: filas,
// ventas, la fila del proveedor y el resumen recalculado. El cálculo de la
// compra NO cambia: es el mismo plan, únicamente filtrado para el PDF.
export function filtrarPlanPorProveedor(
  plan: PlanCompra,
  proveedor: string
): PlanCompra {
  const objetivo = String(proveedor || "").trim().toUpperCase();
  const filas = plan.filas.filter(
    (f) => String(f.proveedor || "SIN PROVEEDOR").trim().toUpperCase() === objetivo
  );
  const ventas = plan.ventas.filter(
    (v) => String(v.proveedor || "SIN PROVEEDOR").trim().toUpperCase() === objetivo
  );
  const proveedores = plan.proveedores.filter(
    (p) => String(p.proveedor || "").trim().toUpperCase() === objetivo
  );
  const skusConVenta = new Set(ventas.map((v) => v.sku));
  const resumen: ResumenCompra = {
    productos: filas.length,
    unidades: filas.reduce((acc, f) => acc + f.compra, 0),
    proveedores: filas.length > 0 ? 1 : 0,
    prioridadAlta: filas.filter((f) => f.prioridad === "ALTA").length,
    prioridadMedia: filas.filter((f) => f.prioridad === "MEDIA").length,
    prioridadBaja: filas.filter((f) => f.prioridad === "BAJA").length,
    productosAnalizados: plan.resumen.productosAnalizados,
    productosConVenta: skusConVenta.size,
    unidadesVendidas: ventas.reduce((acc, v) => acc + v.vendido, 0),
    unidadesEnCentral: filas.reduce((acc, f) => acc + f.central, 0),
    noSeleccionados: plan.resumen.noSeleccionados,
    codigosIgnorados: plan.resumen.codigosIgnorados,
    porMinMax: filas.filter((f) => f.regla === "MINMAX").length,
    minMaxConfigurados: plan.resumen.minMaxConfigurados,
  };
  return {
    ...plan,
    filas,
    ventas,
    proveedores,
    resumen,
    // Las alertas son globales: en el PDF del proveedor no se muestran.
    alertas: [],
  };
}

// ─── Análisis que devuelve la IA (o el respaldo determinístico) ───
export interface AnalisisCompraIA {
  activa: boolean;
  modelo: string | null;
  resumen: string;
  prioridades: string[];
  alertas: string[];
  recomendaciones: string[];
  mensaje: string;
  error?: string;
}

function numero(v: unknown): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

function entero(v: unknown): number {
  return Math.max(0, Math.round(numero(v)));
}

function compararCodigo(a: string, b: string): number {
  const na = Number(String(a).replace(/\D/g, ""));
  const nb = Number(String(b).replace(/\D/g, ""));
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return String(a).localeCompare(String(b), "es");
}

function prioridadDe(
  stockSucursales: number,
  objetivoRed: number,
  vendidoRed: number,
  detalle: DetalleSucursalCompra[]
): PrioridadCompra {
  const quiebres = detalle.filter((d) => d.saldo <= 0 && d.objetivo > 0).length;
  const cobertura = objetivoRed > 0 ? stockSucursales / objetivoRed : 1;
  if (stockSucursales <= 0 || quiebres >= 2 || cobertura < 0.5) return "ALTA";
  if (quiebres === 1 || vendidoRed > 0) return "MEDIA";
  return "BAJA";
}

function objetivoSucursales(
  producto: EntradaProductoEncargado,
  sucursales: string[]
): { objetivos: number[]; conIdeal: boolean } {
  const ideales = sucursales.map((s) => entero(producto.ideales[s]));
  const hayIdeal = ideales.some((v) => v > 0);

  if (hayIdeal) {
    const definidos = ideales.filter((v) => v > 0);
    const promedio = definidos.length
      ? definidos.reduce((a, b) => a + b, 0) / definidos.length
      : 0;
    return {
      objetivos: ideales.map((v) => (v > 0 ? v : Math.max(0, Math.round(promedio)))),
      conIdeal: true,
    };
  }

  // Sin ideal: cada sucursal necesita AL MENOS 1 unidad. Si además vendió,
  // se repone lo vendido. Así un producto seleccionado con 1 sola unidad en
  // la red genera necesidad de compra para cubrir las otras sucursales
  // (aunque no haya ventas ni Stock Ideal configurado).
  return {
    objetivos: sucursales.map((s) =>
      Math.max(1, entero(producto.saldos[s]) + entero(producto.vendido[s]))
    ),
    conIdeal: false,
  };
}

// MIN/MAX es una regla GLOBAL (STOCK TOTAL de la red), no un ideal por
// sucursal. Se reparte parejo solo para el detalle visible; la compra se
// calcula con el TOTAL, nunca sumando estas filas.
function repartirObjetivo(total: number, cantidad: number): number[] {
  if (cantidad <= 0) return [];
  const base = Math.floor(total / cantidad);
  const resto = total - base * cantidad;
  return Array.from({ length: cantidad }, (_, i) => base + (i < resto ? 1 : 0));
}

// ═══════════════════════════════════════════════════════════════════
// CÁLCULO PRINCIPAL
// ═══════════════════════════════════════════════════════════════════
export function calcularPlanCompra(entrada: EntradaPlanEncargado): PlanCompra {
  const nodos = ordenarSucursales(entrada.nodos);
  // REGLA DEL DUEÑO: SOLO las 4 sucursales de venta generan necesidad de
  // compra. CENTRAL (y cualquier otro depósito) NUNCA es destino de compra:
  // son productos YA COMPRADOS que están en tránsito o en el depósito
  // central. Su stock se cuenta como disponible y el ENCARGADO DE
  // DISTRIBUCIÓN lo reparte entre las sucursales.
  const sucursales: string[] = SUCURSALES_BALANCE.filter((s) => nodos.includes(s));
  const nodosDeposito = nodos.filter((n) => !sucursales.includes(n));
  const generadoEn = entrada.generadoEn || new Date().toISOString();
  // Pedido del dueño: el botón COMPRAS de LA BASE usa SOLAMENTE MIN/MAX.
  // Sin MIN cargado, el producto NO figura acá. El Departamento de Compra
  // completo sigue con su cálculo anterior (ventas / Stock Ideal).
  const soloMinMax = entrada.soloMinMax === true;

  const filas: FilaCompra[] = [];
  const ventas: VentaCompra[] = [];
  const alertas = new Set<string>();
  let productosAnalizados = 0;
  let productosConVenta = 0;
  let unidadesVendidas = 0;
  let unidadesEnCentral = 0;
  let conIdeal = 0;
  let sinIdeal = 0;
  const modos = new Set<ReglaCompra>();
  let sinProveedor = 0;
  let noSeleccionados = 0;
  let codigosIgnorados = 0;
  let bienesEmpresa = 0;
  let minMaxConfigurados = 0;

  for (const producto of entrada.productos || []) {
    const stockMin = entero(producto.stockMin);
    // Si MAX no vino (o es menor al MIN), el techo queda en el propio MIN:
    // nunca se propone comprar de menos para "llegar" a un número imposible.
    const stockMax = Math.max(stockMin, entero(producto.stockMax));
    const usaMinMax = stockMin > 0;

    // Modo EXCLUSIVO del botón COMPRAS de LA BASE: SOLO entra quien tiene
    // MIN cargado. Sin determinante, el producto NO aparece acá. Las otras
    // reglas (etiqueta, código, bienes de empresa, Stock Ideal, ventas)
    // siguen vigentes en el Departamento de Compra completo.
    if (soloMinMax) {
      if (!usaMinMax) continue;
      minMaxConfigurados += 1;
    } else {
      // Pedido del dueño: los BIENES DE USO DE LA EMPRESA (proveedor
      // AUTOMOTOR S.A.: vehículos) NO se consideran para compra. No son
      // mercadería de venta.
      if (esBienDeEmpresa(producto.proveedor)) {
        bienesEmpresa += 1;
        continue;
      }
      // Regla del dueño (Task 168): el Departamento de Compra analiza
      //   · SELECCIONADO   (etiqueta verde)
      //   · PARA PEDIDO    (etiqueta azul)
      //   · SIN ETIQUETA   (en blanco, todavía sin categoría)
      // Si un producto en blanco recibe CUALQUIER otra etiqueta
      // (DESCONTINUADO, QUEMA STOCK, VIZA LÍQUIDA, etc.) queda FUERA.
      const etiqueta = String(producto.etiqueta || "").toLowerCase();
      const comprable =
        etiqueta === "" || etiqueta === "verde" || etiqueta === "azul";
      if (!comprable && !usaMinMax) {
        noSeleccionados += 1;
        continue;
      }
      // Regla del dueño: descartar códigos menores a 100.000.
      if (!codigoCompraValido(producto.sku)) {
        codigosIgnorados += 1;
        continue;
      }
      if (usaMinMax) minMaxConfigurados += 1;
    }

    productosAnalizados += 1;

    const proveedor =
      String(producto.proveedor || "").trim().toUpperCase() || "SIN PROVEEDOR";
    const colores = Array.isArray(producto.colores) ? producto.colores : [];
    const colorTexto = colores.length > 0 ? colores.join(" / ") : null;

    const { objetivos: objetivosBase, conIdeal: tieneIdeal } =
      objetivoSucursales(producto, sucursales);
    const regla: ReglaCompra = usaMinMax
      ? "MINMAX"
      : tieneIdeal
        ? "IDEAL"
        : "VENTAS";
    if (!usaMinMax) {
      if (tieneIdeal) conIdeal += 1;
      else sinIdeal += 1;
    }

    const stockSucursales = sucursales.reduce(
      (acc, s) => acc + entero(producto.saldos[s]),
      0
    );
    // CENTRAL solo cuenta como STOCK disponible (ya comprado / en tránsito).
    // Nunca se calcula necesidad de compra para CENTRAL.
    const central = nodosDeposito.reduce(
      (acc, n) => acc + entero(producto.saldos[n]),
      0
    );
    const stockRed = stockSucursales + central; // = STOCK TOTAL de LA BASE
    const objetivoBaseRed = objetivosBase.reduce((a, b) => a + b, 0);
    const objetivoRed = usaMinMax ? stockMax : objetivoBaseRed;
    // Detalle por sucursal: con MIN/MAX se reparte el MAX solo a los efectos
    // de mostrar; la decisión de comprar usa el STOCK TOTAL, no este detalle.
    const objetivos = usaMinMax
      ? repartirObjetivo(stockMax, sucursales.length)
      : objetivosBase;
    const vendidoRed = sucursales.reduce(
      (acc, s) => acc + entero(producto.vendido[s]),
      0
    );

    // El botón COMPRAS no muestra ventas: su único criterio es MIN / MAX.
    if (!soloMinMax) {
      unidadesVendidas += vendidoRed;
      unidadesEnCentral += central;
      if (vendidoRed > 0) productosConVenta += 1;

      // Bajas de stock por sucursal: se muestran SIEMPRE, aunque la red ya
      // tenga stock suficiente o el producto haya quedado en 0 en todas.
      for (const s of sucursales) {
        const vendidoSucursal = entero(producto.vendido[s]);
        if (vendidoSucursal <= 0) continue;
        const actual = entero(producto.saldos[s]);
        ventas.push({
          sku: producto.sku,
          producto: producto.nombre,
          tipo: producto.tipo,
          color: colorTexto,
          proveedor,
          sucursal: s,
          anterior: actual + vendidoSucursal,
          actual,
          vendido: vendidoSucursal,
        });
      }
    }

    // REGLA DEL BOTÓN COMPRAS: STOCK TOTAL < MIN → comprar hasta el MAX.
    // Con MIN configurado y stock por encima del mismo, NO hay compra, aunque
    // el cálculo viejo de ideal/ventas pidiera algo: el dueño pidió que MIN
    // sea el disparador y MAX el techo.
    const faltaRed = usaMinMax
      ? stockRed < stockMin
        ? Math.max(0, stockMax - stockRed)
        : 0
      : Math.max(0, objetivoBaseRed - stockRed);
    if (faltaRed <= 0) continue;

    modos.add(regla);

    if (proveedor === "SIN PROVEEDOR") sinProveedor += 1;

    const detalle: DetalleSucursalCompra[] = sucursales.map((s, i) => {
      const saldo = entero(producto.saldos[s]);
      return {
        sucursal: s,
        saldo,
        objetivo: objetivos[i],
        falta: Math.max(0, objetivos[i] - saldo),
        vendido: entero(producto.vendido[s]),
      };
    });

    const prioridad: PrioridadCompra = usaMinMax
      ? "ALTA"
      : prioridadDe(stockSucursales, objetivoRed, vendidoRed, detalle);

    const saldos: Record<string, number> = {};
    for (const s of sucursales) saldos[s] = entero(producto.saldos[s]);

    filas.push({
      sku: producto.sku,
      producto: producto.nombre,
      tipo: producto.tipo,
      color: colorTexto,
      colores,
      marca: producto.marca,
      proveedor,
      categoria: producto.categoria,
      saldos,
      central,
      stockSucursales,
      stockRed,
      objetivoRed,
      faltaRed,
      compra: faltaRed,
      vendidoRed,
      prioridad,
      regla,
      stockMin: usaMinMax ? stockMin : null,
      stockMax: usaMinMax ? stockMax : null,
      detalle,
    });
  }

  // ── Orden: prioridad > proveedor > tipo > color > código ──
  filas.sort((a, b) => {
    const p = PRIORIDAD_ORDEN[a.prioridad] - PRIORIDAD_ORDEN[b.prioridad];
    if (p !== 0) return p;
    const prov = a.proveedor.localeCompare(b.proveedor, "es");
    if (prov !== 0) return prov;
    const tipo = String(a.tipo ?? "").localeCompare(String(b.tipo ?? ""), "es");
    if (tipo !== 0) return tipo;
    const color = String(a.color ?? "").localeCompare(String(b.color ?? ""), "es");
    if (color !== 0) return color;
    return compararCodigo(a.sku, b.sku);
  });

  // ── Ventas: mayor baja primero, después por código y sucursal ──
  ventas.sort(
    (a, b) =>
      b.vendido - a.vendido ||
      compararCodigo(a.sku, b.sku) ||
      a.sucursal.localeCompare(b.sucursal, "es")
  );

  // ── Agrupado por proveedor ──
  const mapaProv = new Map<string, ProveedorCompra>();
  for (const f of filas) {
    let p = mapaProv.get(f.proveedor);
    if (!p) {
      p = { proveedor: f.proveedor, productos: 0, unidades: 0, prioritarios: 0 };
      mapaProv.set(f.proveedor, p);
    }
    p.productos += 1;
    p.unidades += f.compra;
    if (f.prioridad === "ALTA") p.prioritarios += 1;
  }
  const proveedores = Array.from(mapaProv.values()).sort(
    (a, b) => b.unidades - a.unidades || a.proveedor.localeCompare(b.proveedor, "es")
  );

  const prioridadAlta = filas.filter((f) => f.prioridad === "ALTA").length;
  const prioridadMedia = filas.filter((f) => f.prioridad === "MEDIA").length;
  const prioridadBaja = filas.filter((f) => f.prioridad === "BAJA").length;
  const porMinMax = filas.filter((f) => f.regla === "MINMAX").length;

  if (soloMinMax) {
    // Botón COMPRAS: avisos SOLO de MIN / MAX. Nada de etiquetas, códigos,
    // ventas, ideales ni CENTRAL para no mezclar otros determinantes.
    if (minMaxConfigurados === 0) {
      alertas.add(
        "Cargá MIN y MAX en LA BASE: sin ese determinante este informe queda vacío."
      );
    } else if (porMinMax === 0) {
      alertas.add(
        `${minMaxConfigurados} producto(s) con MIN/MAX cargado: ningún STOCK TOTAL bajó del MIN.`
      );
    } else {
      alertas.add(
        `${porMinMax} código(s) con STOCK TOTAL por debajo del MIN: comprar hasta completar el MAX.`
      );
    }
    if (sinProveedor > 0) {
      alertas.add(
        `${sinProveedor} código(s) con necesidad de compra no tienen PROVEEDOR (columna FABRICANTE) en la Base. Completalo para poder agrupar el pedido.`
      );
    }
  } else {
    if (sinProveedor > 0) {
      alertas.add(
        `${sinProveedor} código(s) con necesidad de compra no tienen PROVEEDOR (columna FABRICANTE) en la Base. Completalo para poder agrupar el pedido.`
      );
    }
    if (noSeleccionados > 0) {
      alertas.add(
        `${noSeleccionados} producto(s) tienen otra etiqueta en la Base (por ejemplo DESCONTINUADO o QUEMA STOCK): quedaron fuera del análisis de compra, salvo los que tienen MIN configurado. El Encargado analiza SELECCIONADO, PARA PEDIDO y los que están SIN etiqueta.`
      );
    }
    if (porMinMax > 0) {
      alertas.add(
        `${porMinMax} código(s) tienen STOCK TOTAL por debajo del MIN cargado en LA BASE: se compra hasta completar el MAX. Esa regla tiene prioridad sobre el cálculo por Stock Ideal o ventas.`
      );
    }
    if (bienesEmpresa > 0) {
      alertas.add(
        `${bienesEmpresa} código(s) son BIENES DE USO DE LA EMPRESA (proveedor AUTOMOTOR S.A.: vehículos) y NO se incluyen en la compra. Se ven aparte en STOCK GENERAL.`
      );
    }
    if (codigosIgnorados > 0) {
      alertas.add(
        `${codigosIgnorados} código(s) menores a ${CODIGO_MINIMO_COMPRA.toLocaleString("es-PY")} fueron descartados: el Departamento de Compra solo trabaja desde ese código en adelante.`
      );
    }
    if (prioridadAlta > 0) {
      alertas.add(
        `${prioridadAlta} código(s) están en QUIEBRE (0 en las sucursales) o con menos de la mitad de su objetivo. Son los primeros a comprar.`
      );
    }
    if (productosConVenta === 0) {
      alertas.add(
        "Todavía no hay ventas detectadas entre análisis. La primera pasada guarda la foto del stock; desde la siguiente, cada bajada se cuenta como venta y aparece acá."
      );
    }
    if (unidadesEnCentral > 0) {
      alertas.add(
        `CENTRAL tiene ${unidadesEnCentral.toLocaleString("es-PY")} unidad(es) ya compradas / en tránsito. Cuentan como STOCK disponible para reponer las 4 sucursales con el DEPARTAMENTO DISTRIBUCIÓN/LOGÍSTICA: NO se compra para CENTRAL.`
      );
    }
    alertas.add(
      "El DEPARTAMENTO DE COMPRA solo recomienda: el sistema NO genera órdenes de compra ni compra a proveedores."
    );
  }

  const modosActivos = Array.from(modos);
  const modo: PlanCompra["modo"] = soloMinMax
    ? "MINMAX"
    : modosActivos.length === 0
      ? conIdeal === 0
        ? "VENTAS"
        : sinIdeal === 0
          ? "IDEAL"
          : "MIXTO"
      : modosActivos.length === 1
        ? modosActivos[0]
        : "MIXTO";

  return {
    generadoEn,
    modo,
    soloMinMax,
    sucursales,
    nodos,
    filas,
    proveedores,
    ventas,
    resumen: {
      productos: filas.length,
      unidades: filas.reduce((acc, f) => acc + f.compra, 0),
      proveedores: proveedores.length,
      prioridadAlta,
      prioridadMedia,
      prioridadBaja,
      productosAnalizados,
      productosConVenta,
      unidadesVendidas,
      unidadesEnCentral,
      noSeleccionados,
      codigosIgnorados,
      porMinMax,
      minMaxConfigurados,
    },
    alertas: Array.from(alertas),
  };
}
