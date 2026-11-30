// ============================================================================
//  EXPORTACION DEL CTRCREDITO (ScriptCase)
// ----------------------------------------------------------------------------
//  Flujo real, descubierto con el explorador:
//    1. Login
//    2. Aceptar el formulario inicial (sub_form_b)
//    3. Abrir la grilla (Inventario de Stock o Entidad/Clientes)
//    4. En la grilla, apretar "Busqueda" (sc_b_pesq_bot)
//    5. Apretar "Exportar" (sc_btgp_btn_group_1_top) y luego "Excel" (xls_top)
//    6. En el modal de config, apretar "Aceptar" (bok)
//    7. Polling del archivo de progreso hasta que complete:true
//    8. Descargar el archivo desde el link que devuelve el progreso
//
//  La misma maquinaria sirve para las dos planillas:
//    - exportarCtrCredito()          -> inventario de stock (menu_item_88)
//    - exportarEntidadesCtrCredito() -> ENTIDAD / clientes (menu "Entidad")
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.mjs";
import { log } from "./logger.mjs";

function esperar(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ScriptCase genera los mismos botones arriba o abajo segun la grilla
// (top/bot). Se usa primero el id conocido del stock y despues la variante.
const SEL_BUSQUEDA = ["#sc_b_pesq_bot", "#sc_b_pesq_top", "[id^='sc_b_pesq']"];
const SEL_EXCEL = ["#xls_top", "#xls_bot", "[id^='xls']"];
const SEL_EXPORTAR = ["#sc_btgp_btn_group_1_top", "#sc_btgp_btn_group_1_bot"];

async function contar(frame, selectores) {
  for (const selector of selectores) {
    const n = await frame.locator(selector).count();
    if (n > 0) return n;
  }
  return 0;
}

async function primerLocator(frame, selectores) {
  for (const selector of selectores) {
    const loc = frame.locator(selector).first();
    if (await loc.count()) return loc;
  }
  return frame.locator(selectores[0]).first();
}

async function lanzarNavegador() {
  const { chromium } = await import("playwright");
  const canal = process.env.ERP_NAVEGADOR_CANAL || "msedge";
  try {
    return await chromium.launch({ headless: !config.erpMostrarNavegador, channel: canal });
  } catch {
    log.aviso(`No se pudo abrir ${canal}; usando Chromium de Playwright.`);
    return await chromium.launch({ headless: !config.erpMostrarNavegador });
  }
}

// ----------------------------------------------------------------------------
//  Login + aceptar el formulario inicial. Devuelve la pagina lista.
// ----------------------------------------------------------------------------
async function iniciarSesion(pagina) {
  const usuario = process.env.ERP_USUARIO || "";
  const clave = process.env.ERP_CLAVE || "";
  if (!usuario || !clave) {
    throw new Error("Falta ERP_USUARIO o ERP_CLAVE en agente/.env");
  }

  log.info("Entrando al CtrCredito...");
  await pagina.goto(process.env.ERP_URL_LOGIN || "http://170.233.219.8:8080/", {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  await pagina.locator("input[name=login]").first().fill(usuario);
  await pagina.locator("input[name=pswd]").first().fill(clave);
  await pagina.locator("input.btn-signin").first().click();
  await esperar(7000);

  // Aceptar el formulario inicial (sub_form_b).
  const urlSesion = pagina
    .frames()
    .map((f) => f.url())
    .find((u) => u.includes("app_logged") && u.includes("script_case_session"));
  if (!urlSesion) {
    throw new Error("No se pudo iniciar sesion en el CtrCredito (revisa usuario/clave)");
  }
  await pagina.goto(urlSesion, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await esperar(4000);
  const btnAceptar = pagina.locator("#sub_form_b").first();
  if (await btnAceptar.count()) {
    await btnAceptar.click();
    await esperar(5000);
  }
}

// ----------------------------------------------------------------------------
//  Abre un item del menu ScriptCase (ej: menu_item_88) en el frame que tenga
//  la funcion global openMenuItem.
// ----------------------------------------------------------------------------
async function abrirItemMenu(pagina, item) {
  const frames = [pagina.mainFrame(), ...pagina.frames()];
  const vistos = new Set();
  for (const frame of frames) {
    if (vistos.has(frame)) continue;
    vistos.add(frame);
    try {
      const ok = await frame.evaluate((id) => {
        if (typeof window.openMenuItem === "function") {
          window.openMenuItem(id);
          return true;
        }
        return false;
      }, item);
      if (ok) {
        await esperar(5000);
        return true;
      }
    } catch {
      // frame cross-origin o ya cerrado: se prueba el siguiente
    }
  }
  return false;
}

// ----------------------------------------------------------------------------
//  Busca en el DOM el id menu_item_XXX asociado al texto "Entidad".
//  Asi no hace falta clavar un id que cambia entre instalaciones del CTR.
// ----------------------------------------------------------------------------
async function descubrirMenuItem(pagina, nombre) {
  for (const frame of pagina.frames()) {
    try {
      const id = await frame.evaluate((nombre) => {
        const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
        const objetivo = norm(nombre);
        const textoDe = (el) => norm(el.innerText || el.textContent);
        const elementos = [...document.querySelectorAll("a,button,li,span,td,div")]
          .filter((el) => {
            const t = textoDe(el);
            return t === objetivo || t.startsWith(objetivo + " ");
          })
          .sort((a, b) => textoDe(a).length - textoDe(b).length);

        for (const el of elementos) {
          let actual = el;
          for (let i = 0; i < 4 && actual; i++, actual = actual.parentElement) {
            const attrs = [
              actual.getAttribute("onclick"),
              actual.getAttribute("href"),
              actual.getAttribute("data-url"),
              actual.getAttribute("data-target"),
              actual.getAttribute("data-menu"),
            ]
              .filter(Boolean)
              .join(" ");
            const m = attrs.match(/menu_item_[A-Za-z0-9_]+/);
            if (m) return m[0];
          }
        }

        // Respaldo: buscar el texto en el HTML y mirar los menu_item_ cercanos.
        const html = document.documentElement.innerHTML;
        const matches = [...html.matchAll(/menu_item_[A-Za-z0-9_]+/g)];
        for (const m of matches) {
          const alrededor = html.slice(
            Math.max(0, (m.index || 0) - 800),
            (m.index || 0) + 800
          );
          if (alrededor.toLowerCase().includes(objetivo)) return m[0];
        }
        return null;
      }, nombre);
      if (id) return id;
    } catch {
      // frame cross-origin o ya cerrado: se prueba el siguiente
    }
  }
  return null;
}

// ----------------------------------------------------------------------------
//  Click por texto visible en cualquier frame (respaldo cuando no hay id).
// ----------------------------------------------------------------------------
async function clickTexto(pagina, texto) {
  for (const frame of pagina.frames()) {
    try {
      const ok = await frame.evaluate((texto) => {
        const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
        const objetivo = norm(texto);
        const textoDe = (el) => norm(el.innerText || el.textContent);
        const elementos = [...document.querySelectorAll("a,button,li,span,td,div")]
          .filter((el) => {
            const t = textoDe(el);
            return t === objetivo || t.startsWith(objetivo + " ");
          })
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          })
          .sort((a, b) => textoDe(a).length - textoDe(b).length);

        for (const el of elementos) {
          el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
          el.click();
          return true;
        }
        return false;
      }, texto);
      if (ok) return true;
    } catch {
      // frame cross-origin o ya cerrado: se prueba el siguiente
    }
  }
  return false;
}

// ----------------------------------------------------------------------------
//  Abre la grilla de ENTIDAD / clientes.
//  Estrategias, en orden:
//    1. ERP_ENTIDAD_MENU_ITEM (si el duenio lo configuro)
//    2. descubrir el menu_item_XXX por el texto "Entidad"
//    3. click visual en "Catastros" y despues en "Entidad"
// ----------------------------------------------------------------------------
async function abrirEntidad(pagina) {
  const nombre = process.env.ERP_ENTIDAD_MENU || "Entidad";
  const itemEnv = (process.env.ERP_ENTIDAD_MENU_ITEM || "").trim();

  if (itemEnv) {
    log.info(`Abriendo ${nombre} (${itemEnv})...`);
    if (await abrirItemMenu(pagina, itemEnv)) return;
    log.aviso(`No se pudo usar ${itemEnv}; se busca el menu automaticamente.`);
  }

  const item = await descubrirMenuItem(pagina, nombre);
  if (item) {
    log.info(`Abriendo ${nombre} (${item})...`);
    if (await abrirItemMenu(pagina, item)) return;
  }

  log.info(`No se encontro el id del menu; buscando "${nombre}" en pantalla...`);
  for (const padre of ["Catastros", "Catastro", "Clientes"]) {
    if (await clickTexto(pagina, padre)) {
      await esperar(1200);
      break;
    }
  }
  if (await clickTexto(pagina, nombre)) return;

  throw new Error(
    `No se pudo abrir "${nombre}" en el CtrCredito. ` +
      `Configura ERP_ENTIDAD_MENU_ITEM en agente/.env con el id del menu ` +
      `(ej: menu_item_123). Para ver el id, abri el CTR con ERP_MOSTRAR_NAVEGADOR=true.`
  );
}

// ----------------------------------------------------------------------------
//  Espera la grilla de ENTIDAD. Se puntuan los frames para no confundirla
//  con la grilla de inventario si las dos estan abiertas.
// ----------------------------------------------------------------------------
async function esperarGrillaEntidad(pagina, timeoutMs = 90_000) {
  const inicio = Date.now();
  let ultimoAviso = 0;
  while (Date.now() - inicio < timeoutMs) {
    let mejor = null;
    let mejorPuntaje = 0;

    for (const frame of pagina.frames()) {
      try {
        const tieneBusqueda = (await contar(frame, SEL_BUSQUEDA)) > 0;
        const tieneExcel = (await contar(frame, SEL_EXCEL)) > 0;
        if (!tieneBusqueda || !tieneExcel) continue;

        const url = frame.url().toLowerCase();
        let texto = "";
        try {
          texto = (await frame.locator("body").innerText({ timeout: 3000 })).toLowerCase();
        } catch {
          texto = "";
        }

        let puntaje = 50;
        if (url.includes("entidad")) puntaje += 100;
        if (url.includes("inventario")) puntaje -= 100;
        if (texto.includes("inventario de stock")) puntaje -= 100;
        if (texto.includes("entidad")) puntaje += 30;
        if (texto.includes("documento")) puntaje += 15;
        if (texto.includes("codigo") || texto.includes("código")) puntaje += 15;

        if (puntaje > mejorPuntaje) {
          mejorPuntaje = puntaje;
          mejor = frame;
        }
      } catch {
        // frame ocupado o cerrado: se ignora en esta vuelta
      }
    }

    if (mejor && mejorPuntaje >= 50) return mejor;

    if (Date.now() - ultimoAviso > 15_000) {
      const urls = pagina.frames().map((f) => f.url()).filter(Boolean);
      log.info(`Esperando la grilla de Entidad... frames: ${urls.join(" | ")}`);
      ultimoAviso = Date.now();
    }
    await esperar(1500);
  }
  return null;
}

// ----------------------------------------------------------------------------
//  Exporta la grilla que ya esta abierta: Busqueda -> Exportar -> Excel ->
//  Aceptar -> esperar progreso -> descargar. Devuelve la ruta del archivo.
// ----------------------------------------------------------------------------
async function exportarGrilla(pagina, frameInicial, { etiqueta, esEntidad }) {
  const descargas = path.join(config.dirDatos, "descargas");
  fs.mkdirSync(descargas, { recursive: true });

  let frame = frameInicial;
  const reencontrar = async () => {
    if (esEntidad) {
      const f = await esperarGrillaEntidad(pagina, 5000);
      if (f) frame = f;
    } else {
      const f = pagina.frames().find((x) => x.url().includes("grid_inventario_stock_new"));
      if (f) frame = f;
    }
    return frame;
  };

  // 4. Boton Busqueda
  let btnBusq = await primerLocator(frame, SEL_BUSQUEDA);
  for (let i = 0; i < 15 && !(await btnBusq.count()); i++) {
    await esperar(2000);
    frame = await reencontrar();
    btnBusq = await primerLocator(frame, SEL_BUSQUEDA);
  }
  if (!(await btnBusq.count())) {
    throw new Error(`No aparecio el boton Busqueda en la grilla (${etiqueta})`);
  }
  await btnBusq.click();
  await esperar(12000);

  frame = await reencontrar();
  log.info(`xls count (${etiqueta}): ${await contar(frame, SEL_EXCEL)}`);

  // 5. Exportar -> Excel
  // El link Excel existe en el DOM pero esta oculto hasta que se despliega
  // el grupo "Exportar". Primero se prueba el boton conocido del stock y, si
  // esta grilla usa otro id, se busca por el texto visible.
  let abiertoExportar = false;
  const btnExportar = await primerLocator(frame, SEL_EXPORTAR);
  if (await btnExportar.count()) {
    await btnExportar.click();
    abiertoExportar = true;
  }
  if (!abiertoExportar) {
    const porTexto = frame.getByText("Exportar", { exact: false });
    const cantidad = await porTexto.count();
    for (let i = 0; i < cantidad; i++) {
      const el = porTexto.nth(i);
      if (await el.isVisible().catch(() => false)) {
        await el.click();
        abiertoExportar = true;
        break;
      }
    }
  }
  if (!abiertoExportar) {
    throw new Error(`No aparecio el boton Exportar en la grilla (${etiqueta})`);
  }
  await esperar(2000);

  const linkExcel = await primerLocator(frame, SEL_EXCEL);
  if (!(await linkExcel.count())) {
    throw new Error(`No aparecio el boton Excel en la grilla (${etiqueta})`);
  }
  await linkExcel.click({ force: true });
  await esperar(6000);

  // 6. Modal de configuracion de la exportacion -> Aceptar
  let frameModal = null;
  for (let i = 0; i < 10; i++) {
    frameModal = pagina.frames().find((f) => f.url().includes("config_xls"));
    if (frameModal) break;
    await esperar(1500);
  }
  if (!frameModal) throw new Error(`No aparecio el modal de exportacion (${etiqueta})`);
  const botonAceptarModal = frameModal.locator("#bok").first();
  if (!(await botonAceptarModal.count())) {
    throw new Error(`No aparecio el boton Aceptar en el modal (${etiqueta})`);
  }
  await botonAceptarModal.click();
  await esperar(8000);

  // 7. Frame de export_ctrl + hash del archivo de progreso
  let exportFrame = null;
  for (let i = 0; i < 10; i++) {
    exportFrame = pagina.frames().find((f) => f.url().includes("export_ctrl"));
    if (exportFrame) break;
    await esperar(2000);
  }
  if (!exportFrame) throw new Error(`No aparecio la pagina de exportacion (${etiqueta})`);

  const html = await exportFrame.content();
  const matchHash = html.match(/sc_pb_([A-Za-z0-9]+)\.txt/);
  if (!matchHash) throw new Error(`No se encontro el hash del archivo de progreso (${etiqueta})`);
  const hash = matchHash[1];
  let urlBase;
  try {
    urlBase = new URL(exportFrame.url()).origin;
  } catch {
    urlBase = new URL(pagina.url()).origin;
  }

  // 8. Polling del progreso
  log.info(`Esperando que la planilla de ${etiqueta} este lista...`);
  let progreso = null;
  const inicio = Date.now();
  const TIMEOUT = 300_000;
  while (Date.now() - inicio < TIMEOUT) {
    try {
      const resp = await pagina.request.get(`${urlBase}/_lib/tmp/sc_pb_${hash}.txt`);
      progreso = await resp.json();
    } catch {
      progreso = null;
    }
    if (progreso) {
      const perc =
        progreso.count && progreso.steps
          ? Math.round((progreso.count / progreso.steps) * 100)
          : 0;
      log.info(`Exportando ${etiqueta}... ${perc}% ${progreso.message || ""}`.trim());
      if (progreso.complete) break;
    }
    await esperar(5000);
  }
  if (!progreso || !progreso.complete) {
    throw new Error(`La planilla de ${etiqueta} no termino de generarse (timeout)`);
  }

  // 9. Descargar el archivo desde el link que devuelve el progreso
  const linkRelativo = progreso.link;
  if (!linkRelativo) throw new Error(`El CtrCredito no devolvio el link de ${etiqueta}`);
  const urlArchivo = new URL(linkRelativo, urlBase).href;
  log.info(`Descargando la planilla de ${etiqueta}...`);
  const respArchivo = await pagina.request.get(urlArchivo);
  if (!respArchivo.ok()) {
    throw new Error(`Descarga de ${etiqueta} fallo (HTTP ${respArchivo.status()})`);
  }
  const buffer = await respArchivo.body();
  const nombreBase = path.basename(new URL(urlArchivo).pathname) || `ctrcredito-${Date.now()}.xlsx`;
  const prefijo = etiqueta === "clientes" ? "clientes" : "inventario";
  const destino = path.join(descargas, `${Date.now()}-${prefijo}-${nombreBase}`);
  fs.writeFileSync(destino, buffer);
  log.ok(
    `Planilla de ${etiqueta} descargada del CtrCredito: ${destino} (${Math.round(
      buffer.length / 1024
    )} KB)`
  );
  return destino;
}

// ----------------------------------------------------------------------------
//  API publica: inventario de stock (la que ya usaba el agente).
// ----------------------------------------------------------------------------
export async function exportarCtrCredito() {
  const navegador = await lanzarNavegador();
  try {
    const pagina = await navegador.newPage();
    pagina.setDefaultTimeout(30_000);
    await iniciarSesion(pagina);

    log.info("Abriendo Informe de Inventario de Stock...");
    const abierto = await abrirItemMenu(pagina, "menu_item_88");
    if (!abierto) throw new Error("No se pudo abrir el Informe de Inventario de Stock");

    let frame = null;
    for (let i = 0; i < 15; i++) {
      await esperar(2000);
      frame = pagina.frames().find((f) => f.url().includes("grid_inventario_stock_new"));
      if (frame) break;
    }
    if (!frame) throw new Error("No aparecio la grilla de inventario");
    log.info(`grid frame url: ${frame.url()}`);

    return await exportarGrilla(pagina, frame, {
      etiqueta: "inventario",
      esEntidad: false,
    });
  } finally {
    await navegador.close().catch(() => {});
  }
}

// ----------------------------------------------------------------------------
//  API publica: ENTIDAD / clientes (boton ACTUALIZAR CLIENTES).
// ----------------------------------------------------------------------------
export async function exportarEntidadesCtrCredito() {
  const navegador = await lanzarNavegador();
  try {
    const pagina = await navegador.newPage();
    pagina.setDefaultTimeout(30_000);
    await iniciarSesion(pagina);

    await abrirEntidad(pagina);
    const frame = await esperarGrillaEntidad(pagina, 90_000);
    if (!frame) {
      throw new Error(
        "No aparecio la grilla de Entidad (clientes). Revisa el menu del CTR o configura ERP_ENTIDAD_MENU_ITEM."
      );
    }
    log.info(`grid entidad frame url: ${frame.url()}`);

    return await exportarGrilla(pagina, frame, {
      etiqueta: "clientes",
      esEntidad: true,
    });
  } finally {
    await navegador.close().catch(() => {});
  }
}
