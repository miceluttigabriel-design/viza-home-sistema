// ============================================================================
//  PRUEBA DE EXPORTACION DE CLIENTES (ENTIDAD)
// ----------------------------------------------------------------------------
//  Corre solo la exportacion de la planilla de Entidad del CtrCredito,
//  SIN tocar la base de clientes de VIZA. Sirve para verificar que el agente
//  encuentra el menu "Entidad" y descarga el Excel correcto.
//
//  Uso:  npm run exportar-clientes
//
//  Si no encuentra el menu, ejecutar con el navegador visible:
//      set ERP_MOSTRAR_NAVEGADOR=true
//      npm run exportar-clientes
//  y configurar ERP_ENTIDAD_MENU_ITEM con el id que aparece en el menu.
// ============================================================================
import { log } from "./logger.mjs";
import { exportarEntidadesCtrCredito } from "./ctrcredito.mjs";

exportarEntidadesCtrCredito()
  .then((archivo) => {
    log.ok(`Listo. Planilla de clientes en: ${archivo}`);
  })
  .catch((error) => {
    log.error(error?.message || String(error));
    process.exit(1);
  });
