# Agente de Stock y Clientes VIZA HOME

Programa que corre en la PC de la empresa y hace solo lo que antes se hacía a mano:

1. Entra al sistema VIZA.
2. Le avisa al panel que está encendido (heartbeat).
3. Pide el turno (si hay dos PCs, solo una toca el CtrCredito).
4. Obtiene la planilla del inventario del CtrCredito y la importa en **STOCK GENERAL**.
5. Cuando alguien aprieta **ACTUALIZAR CLIENTES** en el cotizador, exporta la
   planilla de **ENTIDAD** del CtrCredito y actualiza la base de clientes.
6. Informa cuántos productos/clientes se crearon y cuántos se actualizaron.

Con esto el chip del panel deja de decir `PC: sin señal` y pasa a `PC: en línea`.

---

## 1. Requisitos

- Windows 10/11.
- Node.js 20 o superior (`node -v`).
- Estar en la red donde vive el CtrCredito (`170.233.219.8`).
- Un usuario del sistema VIZA con rol **supremo_admin** (la importación lo exige).

## 2. Instalación

```bat
cd agente
npm install
```

Si vas a usar el modo `navegador` (Playwright):

```bat
npx playwright install chromium
```

## 3. Configuración

```bat
copy .env.example .env
```

Completar en `agente\.env`:

| Variable | Qué es |
| --- | --- |
| `VIZA_URL` | `https://sistema.viza.com.py` |
| `VIZA_EMAIL` | usuario del robot (supremo_admin) |
| `VIZA_PASSWORD` | su contraseña |
| `ERP_MODO` | `carpeta`, `http` o `navegador` |
| `ERP_CARPETA` | solo modo `carpeta`: dónde aparece el Excel |
| `ERP_URL` | solo modo `http`: URL que devuelve el Excel |
| `ERP_RECETA` | solo modo `navegador`: JSON con los pasos |
| `ERP_ENTIDAD_MENU` | texto del menú de clientes en el CTR (por defecto `Entidad`) |
| `ERP_ENTIDAD_MENU_ITEM` | opcional: id fijo del menú (ej. `menu_item_123`) si la búsqueda automática falla |

## 4. Cómo obtiene la planilla del CtrCredito

El agente ya conoce el flujo de este CtrCredito (ScriptCase) y lo hace solo:

1. Entra con el usuario/clave del ERP.
2. Abre **Informe de Inventario de Stock**.
3. **Quita el filtro predeterminado `Saldo: Mayor que '0'`** de la barra de
   filtros (si no se quita, el ERP exporta solo los productos con saldo y
   faltan códigos en la base).
4. Pulsa Búsqueda y luego Exportar → Excel → Aceptar.
5. Espera a que el servidor termine de generar el archivo (barra de progreso).
6. Descarga el `.xlsx` y lo importa en STOCK GENERAL.

El descarte final lo hace el sistema al importar:

- **código < 100.000** → se conserva solo si el saldo es **mayor a 0**.
- **código >= 100.000** → se conserva siempre, aunque el saldo sea 0 (así no
  se pierde la correlatividad de seguimiento de códigos y productos).

No hay que tocar ninguna receta JSON.

### Planilla de clientes (ENTIDAD)

El botón **ACTUALIZAR CLIENTES** del cotizador deja un pedido en VIZA. En la
siguiente vuelta (≤ 1 minuto) el agente (tiene que estar corriendo con esta
versión; reinicialo después de actualizar el código):

1. Entra al CtrCredito.
2. Abre el menú **Entidad** (el agente busca el `menu_item_XXX` solo).
3. Pulsa Búsqueda y luego Exportar → Excel → Aceptar.
4. Espera el archivo y lo descarga.
5. Lo sube a `/api/clientes/import`, que hace UPSERT por código.
6. Informa cuántos clientes entraron/actualizaron; el botón lo muestra.

Si el menú de tu CTR no se llama `Entidad`, cambiá `ERP_ENTIDAD_MENU`. Si el
agente no encuentra el ítem, fijalo a mano con `ERP_ENTIDAD_MENU_ITEM`
(ej. `menu_item_123`). Para descubrirlo, ejecutá con el navegador visible:

```bat
set ERP_MOSTRAR_NAVEGADOR=true
npm run exportar-clientes
```

El modo `carpeta`/`http` sigue siendo solo para el stock; los clientes usan el
flujo integrado del navegador.

### Modo `carpeta` (alternativa)

Si preferís, el ERP (o una persona) deja el Excel en `ERP_CARPETA`. El agente toma el archivo más nuevo que todavía no procesó, lo importa y lo mueve a `procesados\`.

No procesa dos veces el mismo archivo: guarda la fecha de modificación en `agente\datos\estado.json`.

### Modo `http`

El ERP entrega el Excel por una URL directa. El agente la descarga y la importa.

Si el ERP pide sesión, se pueden mandar cabeceras con `ERP_HEADERS` (JSON), por ejemplo una cookie.

## 5. Probarlo

Primero un diagnóstico (lee la planilla y muestra qué haría, **sin tocar el stock**):

```bat
npm run diagnostico
```

Una sola vuelta completa, sin esperar horario:

```bat
node src\index.mjs --una-vez --forzar
```

Probar SOLO la exportación de clientes (no toca la base):

```bat
npm run exportar-clientes
```

Probar el flujo completo de clientes (exporta, importa y avisa el resultado):

```bat
npm run clientes
```

Bucle normal:

```bat
arrancar.bat
```

## 6. Que arranque solo con Windows

```powershell
powershell -ExecutionPolicy Bypass -File agente\instalar-tarea.ps1
```

Crea la tarea `VizaAgenteStock`, que arranca al iniciar sesión y se reinicia si se cae.

## 7. Dónde mirar si algo falla

- `agente\datos\agente.log` — todo lo que hizo el agente.
- Panel → chip `PC:` — dice si está en línea y hace cuánto.
- Panel → botón `ACTUALIZAR` — muestra `EXPORTANDO...`, `LEYENDO...`, `IMPORTANDO...` mientras trabaja.
- Cotizador → **Actualizar clientes** — muestra `Exportando del CTR…`,
  `Importando…` y el resultado final. Al lado dice si el robot está
  `en línea` o `sin señal`.

## 8. Horario

- El stock corre solo dentro de la ventana `VENTANA_DESDE`–`VENTANA_HASTA` (7 a 18 por defecto).
- Una corrida automática de stock cada `CORRIDA_CADA_MIN` minutos (60 por defecto).
- Los clientes NO corren solos: solo cuando alguien aprieta **ACTUALIZAR CLIENTES**
  (el pedido vence a los 30 minutos si la PC está apagada).
