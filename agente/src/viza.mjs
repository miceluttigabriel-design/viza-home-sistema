// ============================================================================
//  CLIENTE DEL SISTEMA VIZA
// ----------------------------------------------------------------------------
//  Entra con NextAuth (credenciales), mantiene la cookie de sesion y expone
//  las llamadas que usa el robot: heartbeat, turno, preview, apply, resultado.
//  Si la sesion vence (401), vuelve a entrar sola una vez.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import XLSX from "xlsx";
import { config } from "./config.mjs";
import { crearClienteHttp, CookieJar } from "./http.mjs";
import { log } from "./logger.mjs";

export class VizaClient {
  constructor() {
    this.base = config.vizaUrl;
    this.http = crearClienteHttp(new CookieJar());
    this.entrando = null;
  }

  async login() {
    if (this.entrando) return this.entrando;
    this.entrando = (async () => {
      log.info("Entrando al sistema VIZA...");
      const csrf = await this.http.json(`${this.base}/api/auth/csrf`);
      const token = csrf.datos?.csrfToken;
      if (!token) throw new Error("No se pudo obtener el token de login (csrf)");

      const cuerpo = new URLSearchParams({
        csrfToken: token,
        email: config.email,
        password: config.password,
        callbackUrl: `${this.base}/`,
        json: "true",
      });

      const res = await this.http.pedir(`${this.base}/api/auth/callback/credentials`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: cuerpo.toString(),
      });

      const texto = await res.text();
      let datos = null;
      try {
        datos = texto ? JSON.parse(texto) : null;
      } catch {
        datos = null;
      }

      const url = String(datos?.url || "");
      if (url.includes("error=")) {
        throw new Error(
          "Login rechazado. Revisa VIZA_EMAIL / VIZA_PASSWORD (el usuario tiene que ser supremo_admin)."
        );
      }
      if (res.status >= 400) {
        throw new Error(`Login fallo (HTTP ${res.status})`);
      }

      // Verificacion real: pedir el estado del stock automatico.
      const prueba = await this.http.json(`${this.base}/api/stock-auto`);
      if (prueba.res.status === 401 || !prueba.datos) {
        throw new Error("El login respondio pero la sesion no quedo activa");
      }
      if (prueba.res.status === 403) {
        throw new Error("El usuario del robot no tiene permiso (tiene que ser admin/supremo)");
      }
      if (!prueba.res.ok) {
        throw new Error(`No se pudo leer el estado (HTTP ${prueba.res.status})`);
      }

      log.ok(`Sesion iniciada como ${config.email}`);
      return true;
    })();

    try {
      return await this.entrando;
    } finally {
      this.entrando = null;
    }
  }

  // Envuelve una llamada: si vuelve 401, re-loguea y reintenta una vez.
  async conSesion(fn) {
    if (!this.http.jar.cabecera()) await this.login();
    let resultado = await fn();
    if (resultado?.res?.status === 401) {
      log.aviso("La sesion vencio. Volviendo a entrar...");
      this.http.jar.vaciar();
      await this.login();
      resultado = await fn();
    }
    return resultado;
  }

  async heartbeat() {
    const r = await this.conSesion(() =>
      this.http.json(`${this.base}/api/stock-auto/agente`, { method: "POST" })
    );
    if (!r.res.ok || !r.datos) {
      throw new Error(`Heartbeat fallo (HTTP ${r.res.status})`);
    }
    return r.datos;
  }

  // Latido + estado del robot de CLIENTES (pedido manual pendiente).
  async heartbeatClientes() {
    const r = await this.conSesion(() =>
      this.http.json(`${this.base}/api/clientes/auto/agente`, { method: "POST" })
    );
    if (!r.res.ok || !r.datos) {
      throw new Error(`Heartbeat de clientes fallo (HTTP ${r.res.status})`);
    }
    return r.datos;
  }

  async avisarEtapaClientes(etapa, mensaje = "") {
    try {
      await this.conSesion(() =>
        this.http.json(`${this.base}/api/clientes/auto/etapa`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ etapa, mensaje }),
        })
      );
    } catch {
      // La etapa es informativa: si falla, la corrida sigue igual.
    }
  }

  async pedirTurno() {
    const r = await this.conSesion(() =>
      this.http.json(`${this.base}/api/stock-auto/turno`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pc: config.pcNombre }),
      })
    );
    if (!r.res.ok || !r.datos) {
      throw new Error(`Turno fallo (HTTP ${r.res.status})`);
    }
    return r.datos;
  }

  async avisarEtapa(etapa, mensaje = "") {
    try {
      await this.conSesion(() =>
        this.http.json(`${this.base}/api/stock-auto/etapa`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ etapa, mensaje }),
        })
      );
    } catch {
      // La etapa es informativa: si falla, la corrida sigue igual.
    }
  }

  async preview(archivo) {
    const r = await this.conSesion(() =>
      this.http.subirArchivo(`${this.base}/api/products/import-stock/preview`, archivo)
    );
    if (!r.res.ok || !r.datos) {
      throw new Error(
        `Preview fallo (HTTP ${r.res.status}): ${r.datos?.error || r.texto?.slice(0, 200) || "sin detalle"}`
      );
    }
    return r.datos;
  }

  async aplicar(preview) {
    // El inventario completo trae ~22.000 codigos < 100.000 con saldo <= 0
    // que el backend descarta igual. Mandarlos infla el JSON y supera el
    // limite de Vercel (HTTP 413 Request Entity Too Large), asi que se
    // filtran aca. La regla vive tambien en el backend (regla-codigo-saldo).
    const codigoBajoSinSaldo = (sku, stock) => {
      const codigo = Number(sku);
      if (!Number.isFinite(codigo) || codigo >= 100000) return false;
      const saldo = Number(stock);
      if (!Number.isFinite(saldo)) return true;
      return saldo <= 0;
    };
    const omitidos = new Set(
      (preview.nuevos || [])
        .filter((n) => codigoBajoSinSaldo(n.sku, n.stock))
        .map((n) => String(n.sku))
    );
    const nuevos = (preview.nuevos || []).filter(
      (n) => !omitidos.has(String(n.sku))
    );
    const stockPorSucursal = {};
    for (const [sku, mapa] of Object.entries(preview.stockPorSucursal || {})) {
      if (!omitidos.has(String(sku))) stockPorSucursal[sku] = mapa;
    }
    if (omitidos.size) {
      log.info(
        `Apply: ${omitidos.size} codigos < 100.000 con saldo <= 0 no se envian (se descartan).`
      );
    }
    const cuerpo = {
      nuevos,
      actualizados: preview.actualizados || [],
      stockPorSucursal,
    };
    const r = await this.conSesion(() =>
      this.http.json(`${this.base}/api/products/import-stock/apply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cuerpo),
      })
    );
    if (!r.res.ok || !r.datos?.ok) {
      throw new Error(
        `Apply fallo (HTTP ${r.res.status}): ${r.datos?.error || r.texto?.slice(0, 300) || "sin detalle"}`
      );
    }
    return r.datos;
  }

  async resultado(datos) {
    const r = await this.conSesion(() =>
      this.http.json(`${this.base}/api/stock-auto/resultado`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(datos),
      })
    );
    if (!r.res.ok) {
      throw new Error(`No se pudo guardar el resultado (HTTP ${r.res.status})`);
    }
  }

  // Importa la planilla de ENTIDAD (clientes) exportada del CtrCredito.
  // El endpoint hace UPSERT por codigo y devuelve leidos/nuevos/actualizados.
  //
  // Vercel corta cualquier request > 4.5 MB (FUNCTION_PAYLOAD_TOO_LARGE). La
  // planilla de ENTIDAD ronda los 4-6 MB (100.000+ filas), asi que se parte el
  // Excel en tandas de FILAS_POR_TANDA y se sube cada una al mismo endpoint.
  // El import es UPSERT por codigo, asi que subir en pedazos da el mismo
  // resultado que uno solo. Se suman los totales de todas las tandas.
  async importarClientes(archivo) {
    // Vercel corta a 4.5 MB por request. Con estas columnas, 8.000 filas
    // pesan ~1.8 MB en xlsx (medido), comodo por debajo del limite.
    const FILAS_POR_TANDA = 8000;
    const wb = XLSX.readFile(archivo, { cellDates: true });
    const hoja = wb.SheetNames.find((n) => /entidad|cliente/i.test(n)) || wb.SheetNames[0];
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[hoja], {
      header: 1,
      raw: false,
      defval: "",
      blankrows: false,
    });
    if (!filas.length) throw new Error("La planilla de clientes vino vacia");

    const cabecera = filas[0];
    const datos = filas.slice(1);
    if (!datos.length) throw new Error("La planilla de clientes no tiene filas de datos");

    const total = {
      leidos: 0,
      nuevos: 0,
      actualizados: 0,
      omitidos: 0,
      ok: true,
      errores: [],
      tandas: 0,
    };
    const tmpDir = path.join(config.dirDatos, "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });

    for (let i = 0; i < datos.length; i += FILAS_POR_TANDA) {
      const tanda = datos.slice(i, i + FILAS_POR_TANDA);
      const wbT = XLSX.utils.book_new();
      const wsT = XLSX.utils.aoa_to_sheet([cabecera, ...tanda]);
      XLSX.utils.book_append_sheet(wbT, wsT, hoja.slice(0, 31));
      const rutaT = path.join(tmpDir, `clientes-tanda-${total.tandas + 1}.xlsx`);
      XLSX.writeFile(wbT, rutaT);

      const nro = total.tandas + 1;
      const totalTandas = Math.ceil(datos.length / FILAS_POR_TANDA);
      log.info(
        `Subiendo clientes tanda ${nro}/${totalTandas} (${tanda.length} filas)...`
      );

      let r;
      try {
        r = await this.conSesion(() =>
          this.http.subirArchivo(`${this.base}/api/clientes/import`, rutaT, "file", {
            timeoutMs: 300_000,
          })
        );
      } finally {
        try {
          fs.unlinkSync(rutaT);
        } catch {}
      }

      if (!r.res.ok || !r.datos) {
        throw new Error(
          `Importacion de clientes fallo (HTTP ${r.res.status}) en tanda ${nro}: ${
            r.datos?.error || r.texto?.slice(0, 300) || "sin detalle"
          }`
        );
      }

      total.leidos += Number(r.datos.leidos) || 0;
      total.nuevos += Number(r.datos.nuevos) || 0;
      total.actualizados += Number(r.datos.actualizados) || 0;
      total.omitidos += Number(r.datos.omitidos) || 0;
      total.tandas = nro;
      if (Array.isArray(r.datos.errores)) total.errores.push(...r.datos.errores);
      if (r.datos.ok === false) total.ok = false;
    }

    log.ok(
      `Clientes importados en ${total.tandas} tanda(s): ${total.leidos} leidos · ` +
        `${total.nuevos} nuevos · ${total.actualizados} actualizados · ${total.omitidos} omitidos`
    );
    return total;
  }

  async resultadoClientes(datos) {
    const r = await this.conSesion(() =>
      this.http.json(`${this.base}/api/clientes/auto/resultado`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(datos),
      })
    );
    if (!r.res.ok) {
      throw new Error(`No se pudo guardar el resultado de clientes (HTTP ${r.res.status})`);
    }
  }
}
