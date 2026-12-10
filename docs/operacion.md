# Operación

Cómo correr, probar, desplegar y operar Cartoncitos. Las tareas de GitHub Actions que se mencionan viven en el repositorio privado. Los secretos **nunca** van al repo ni al chat: se guardan en el panel de Supabase o con `supabase secrets set`.

## 1. Front local

```bash
npm install
cp .env.example .env.local
npm run dev        # http://localhost:5173
npm run typecheck  # vue-tsc, 0 errores
npm run build      # corre vue-tsc y luego vite build
```

| Variable (`.env.local` / Vercel) | Valor |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | llave publishable del proyecto (pública) |
| `VITE_APP_URL` | URL pública del front (arma los links `/c/:token`) |

Probar otra paleta sin tocar código: `?paleta=lima|cobalto|tomate|azul|noche`; `?paleta=reset` vuelve a la activa.

## 2. Base de datos local y pruebas

El CLI copia del proyecto remoto versiones de imágenes que a veces no existen (PostgREST). Para pruebas de base basta con Postgres:

```bash
npx supabase@latest start -x postgrest,studio,edge-runtime,imgproxy,logflare,vector,supavisor,realtime,storage-api,mailpit,postgres-meta
npx supabase@latest db reset      # aplica todas las migraciones desde cero
npx supabase@latest test db       # 150 pruebas pgTAP
npx supabase@latest stop
```

## 3. Despliegue a Supabase

El repo está ligado al proyecto (`supabase link`). Toda escritura en el proyecto remoto pide confirmación explícita (`--yes`).

```bash
export SUPABASE_DB_PASSWORD=...                       # no se guarda en ningún archivo
npx supabase@latest migration list --remote           # qué falta aplicar
npx supabase@latest db push --remote --yes            # aplica migraciones
npx supabase@latest functions deploy --yes            # todas las funciones
npx supabase@latest logs --remote --search "Pey" --since 30m --output-format text   # registros
```

Las migraciones nuevas se prueban primero en local (§ 2).

## 4. Secretos de las Edge Functions

| Secreto | Para qué |
| --- | --- |
| `PEY_MODO` | `produccion` (API real) o `simulado` (desarrollo; habilita "Simular pago") |
| `PEY_API_KEY` | Llave de portal.pey.mx → Desarrollador |
| `PEY_WEBHOOK_SECRET` | `whsec_…` del webhook de esa llave |
| `PEY_TOPE_CENTAVOS` | Opcional: tope por cobro |
| `APP_URL` | URL pública del front (links del pase de Wallet y `origins`) |
| `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SA_EMAIL`, `GOOGLE_WALLET_SA_KEY` | Pase de Google Wallet (sin ellos el botón no aparece) |
| `WALLET_COLOR`, `WALLET_LOGO_URL`, `WALLET_CLASE` | Opcionales del pase |
| `HTTPSMS_API_KEY` | Llave de la **cuenta** de httpSMS (httpsms.com/settings), no la del teléfono |
| `HTTPSMS_FROM` | Número del Android que envía, en E.164 (`+52…`) |
| `HTTPSMS_WEBHOOK_KEY` | *Signing key* del webhook de httpSMS |
| `HTTPSMS_PERMITIDOS` | Modo prueba, para WhatsApp y SMS: números E.164 separados por comas; si existe, solo ellos reciben. Sin ella, el demo no le manda a nadie y las demás tiendas le mandan a cualquiera |
| `OPENWA_URL` | Pasarela de WhatsApp, con https y sin `/api` |
| `OPENWA_SESSION` | Id (UUID) de la sesión conectada, no su nombre |
| `OPENWA_API_KEY` | Llave con rol operator, limitada a esa sesión |
| `OPENWA_WEBHOOK_SECRET` | Secreto HMAC del webhook, mínimo 16 caracteres |
| `RECORDATORIOS_SECRETO` | Secreto compartido con pg_cron (también en Vault como `recordatorios_secreto`) |

Se ven solo los nombres y una huella: `npx supabase@latest secrets list`. Lo más seguro para escribirlos es el panel: *Edge Functions → Secrets*.

## 5. Pey

1. **portal.pey.mx → Finanzas**: cuenta de pago CoDi en estado **Activa** (CLABE propia: ~5 días hábiles; CLABE de pruebas `012180015826225713`: inmediata, el dinero no se devuelve).
2. **Desarrollador → Crear API Key** vinculada a esa cuenta → `PEY_API_KEY`.
3. **Engrane de la llave → Webhook**: `https://<ref>.supabase.co/functions/v1/webhook-pey` → `PEY_WEBHOOK_SECRET`.
4. `PEY_MODO=produccion`.
5. **Cuenta de cada tienda** (Ajustes → "Dónde recibes tu dinero"): `cuenta-cobro` registra la CLABE en Pey; Banxico tarda hasta 5 días hábiles. Mientras no esté `activa`, `emitirCobro` responde `CUENTA_INACTIVA` (409) y la tienda solo puede fiar. El estado se actualiza solo cada día a las 10:00 (`enviar-recordatorios`), con el evento `bank.account.updated` del webhook, al abrir Ajustes o el tablero y con "Revisar ahora". En la base solo quedan titular, banco y últimos 4 dígitos (`cuentas_cobro`); `cobros.cuenta_cobro_id` dice a qué cuenta llegó cada cobro (null = la de pruebas, ligada a la API key; solo la tienda demo).

**Diagnóstico rápido**

| Síntoma | Causa probable |
| --- | --- |
| "No se pudo generar el cobro" y en logs `Pey POST /codi/qr -> 403 Forbidden` | Llave mal copiada, sin cuenta CoDi vinculada o cuenta no activa |
| `PEY_PENDIENTE` (501) | Falta `PEY_API_KEY` |
| El QR se paga pero el saldo no baja | Webhook no registrado o `PEY_WEBHOOK_SECRET` distinto (la función responde 401); revisar *Webhook Logs* en el portal. `consultar-cobro` registra el pago como respaldo |
| "No te llegó" la solicitud al celular | El número del cliente no está registrado en CoDi en su app bancaria |

## 6. Mensajes al cliente: WhatsApp (OpenWA) y SMS de respaldo (httpSMS)

`_shared/mensajes.ts` manda por WhatsApp si están los secretos `OPENWA_*`; si OpenWA falla o no responde en 12 s, sale por SMS. Donde abajo dice SMS, aplica a los dos. El canal queda en `canal` de `recordatorios`, `recibos` y `verificaciones_telefono`. Para volver solo a SMS: `supabase secrets unset OPENWA_API_KEY`.

Configurar secretos y webhook: `bash scripts/configurar-openwa.sh https://<servidor>`.

Webhook de OpenWA: URL `https://<ref>.supabase.co/functions/v1/webhook-openwa`, secreto = `OPENWA_WEBHOOK_SECRET`, eventos `message.ack`, `message.failed`, `message.received`. Para que BAJA funcione con contactos que llegan como `@lid`, activar `RESOLVE_LID_TO_PHONE=true` en OpenWA. Un fallo que WhatsApp reporta después de aceptar el mensaje queda como `fallido`, sin SMS de respaldo.

1. Cuenta en httpsms.com, app de httpSMS en un Android con SIM, sesión con una *phone API key*.
2. Secretos `HTTPSMS_API_KEY`, `HTTPSMS_FROM` y, mientras se prueba, `HTTPSMS_PERMITIDOS` (el demo tiene teléfonos ficticios: sin esta lista se mandarían SMS a números reales de desconocidos).
3. Webhook en httpsms.com → Settings → Webhooks: URL `https://<ref>.supabase.co/functions/v1/webhook-httpsms`, *signing key* = `HTTPSMS_WEBHOOK_KEY`, eventos `message.phone.sent`, `message.phone.delivered`, `message.send.failed`, `message.send.expired`, `message.phone.received`.
4. Disparo diario: pg_cron `0 16 * * *` UTC (10:00 CDMX) → `disparar_recordatorios()` → pg_net → `enviar-recordatorios`. URL y secreto en Vault vía `select configurar_recordatorios('<url>/functions/v1', '<secreto>')` (solo service_role).
5. Reglas: un día antes (`previo`), el día de pago (`dia`) y cada 3 días de atraso hasta 15 (`atraso`); uno por cliente, tipo y día (tabla `recordatorios`); solo con consentimiento vigente. Responder **BAJA** (o ALTO/STOP/CANCELAR) retira el consentimiento.
6. **Cobro automático CoDi** (Ajustes → "Cobro automático con CoDi", activo por omisión): en `dia` y `atraso`, antes del SMS sale un Mensaje de Cobro al celular (`/codi/pn`) por `monto_vencido()`, vigente 1 h; el SMS le dice que lo apruebe en su banco. Queda ligado en `recordatorios.cobro_id`. Si falla, el SMS sale igual con el link y el error queda en `recordatorios.error`.
7. **Link del cartoncito**: al confirmar el código, al cliente le llega solo el link de su cuenta (no hay botón para mandarlo a mano; en la ficha queda "Copiar link").
   **Verificación del teléfono**: al dar de alta a un cliente se manda solo el SMS de bienvenida con código (`verificar-telefono`); también desde la ficha del cliente ("Sin verificar · confirmar"). Usa la misma lista `HTTPSMS_PERMITIDOS`. El cobro automático exige teléfono verificado.
8. **Recibo de pago**: al aplicarse un abono CoDi (`aplicarPago` → `_shared/recibos.ts`) sale un SMS con monto, folio, saldo y próximo pago. Bitácora en `recibos`; en la ficha del cliente cada abono muestra "Recibo enviado / entregado / no salió".
9. **Aviso de fiado**: al anotar un fiado, la app llama a `avisar-fiado` (→ `_shared/recibos.ts`) y sale un mensaje con monto, nota (solo si se marcó "Mostrarle la nota al cliente"), saldo y link. Solo a teléfonos confirmados con consentimiento; uno por fiado. Misma bitácora `recibos`; en la ficha se ve "Aviso enviado / entregado / no salió". Si el fiado se cancela, no sale corrección.
10. Prueba manual: Ajustes → "Enviar los de hoy ahora".

## 7. Demo

- Usuario y tienda demo: `node scripts/crear-demo.mjs` (con `SUPABASE_URL` y la llave de servicio en variables de entorno).
- Se restablece **cada hora** (`reset_demo_interno`, pg_cron `0 * * * *`) y desde Ajustes → "Restablecer demo".
- Recordatorios diarios: pg_cron `5 6 * * *` UTC (00:05 CDMX). "Simular día de pago" en Ajustes adelanta el periodo de todos.

## 8. Google Wallet

1. Cuenta de emisor en pay.google.com/business/console → `GOOGLE_WALLET_ISSUER_ID`.
2. Cuenta de servicio en Google Cloud con la API de Google Wallet activa, agregada como usuario del emisor → `GOOGLE_WALLET_SA_EMAIL` y `GOOGLE_WALLET_SA_KEY` (la `private_key` del JSON).
3. Mientras Google no apruebe el emisor, solo las **cuentas de prueba** registradas en la consola pueden guardar el pase.

## 9. Directorio DENUE (mapa de tiendas)

El mapa público (`/mapa`) muestra las tiendas de Cartoncito que aceptaron salir en él y, aparte, las misceláneas que INEGI tiene en el **DENUE** (clase SCIAN 461110) para Parras y CDMX. Esas misceláneas viven en `directorio_tiendas`, solo las escribe `service_role` y nunca se cuentan como registradas (contrato § 10, decisión T8).

**Token del DENUE** (gratis):

1. Entrar a https://www.inegi.org.mx/servicios/api_denue.html → *Obtén tu token* (o "Registro"), dar un correo y aceptar los términos.
2. INEGI manda el token por correo. Es personal: no va al repo, al chat ni a `.env.local`.

**Correr la importación a mano** (Node 20+, con las variables solo en la sesión de la terminal):

```bash
export DENUE_TOKEN=...                       # token de INEGI
npm run importar:denue -- --region parras --dry-run   # solo cuenta y muestra 3 ejemplos (sin teléfono ni correo)
export SUPABASE_URL=https://<ref>.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=...         # llave service_role (panel → Project Settings → API)
npm run importar:denue -- --region todas     # parras | cdmx | todas
```

- Pide `BuscarAreaAct` de 1000 en 1000 hasta que el DENUE responde vacío, descarta filas sin coordenadas y hace *upsert* por `denue_id` en lotes de 500 (con reintentos). No toca `tienda_id`: las vinculaciones sobreviven a cada importación.
- **Parras**: entidad `05`, municipio `024` por omisión. Antes de escribir, el script revisa que `Ubicacion` diga "PARRAS"; si no, se detiene y pide el código correcto: `--municipio-parras <3 dígitos>` (consultarlo en el Marco Geoestadístico de INEGI).
- **CDMX**: entidad `09`, todos los municipios (`0`).
- La migración `20261207000015_mapa_directorio.sql` debe estar aplicada antes de la primera importación.

**Programado en GitHub Actions** (`.github/workflows/importar-denue.yml`): el día 3 de cada mes a las 09:00 UTC y a mano desde *Actions → Importar DENUE → Run workflow* (elige región y si es *dry run*). Secrets del repositorio (*Settings → Secrets and variables → Actions*):

| Secret | Valor |
| --- | --- |
| `DENUE_TOKEN` | token de INEGI |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | llave service_role del proyecto |

## 10. Tiendas de Google Maps (buscar y reclamar)

1. En Google Cloud, con facturación activa, habilita **Maps JavaScript API** y **Places API (New)**.
2. Llave del navegador `VITE_GOOGLE_MAPS_KEY` (Vercel y `.env.local`): restringida por sitio a `https://cartoncitos.vinery.dev/*` y `http://localhost:5173/*`, y por API a Maps JavaScript + Places (New).
3. Llave de servidor `GOOGLE_MAPS_SERVER_KEY` (secreto de GitHub y `.env.local`, nunca en el repo): restringida por API solo a Places API (New).
4. Prueba sin escribir: `npm run buscar:google -- --region parras --dry-run`. Imprime cuántos negocios y cuántas solicitudes hizo.
5. Corrida real con `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`. Solo guarda `place_id`.
6. Revisa el costo en la consola de Google (Facturación → Informes) después de la primera corrida de CDMX; `--max-solicitudes` la limita.

## 11. Latido (que Supabase no se pause)

El plan gratuito pausa el proyecto tras ~7 días sin actividad. `.github/workflows/latido.yml` corre diario (15:17 UTC) y llama por REST a `public.latido()` con la llave publicable; la función guarda un registro en `public.latidos` (máximo uno cada 10 min, borra los de más de 90 días).

1. Secretos de GitHub: `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` (los mismos valores públicos que `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`).
2. Probar a mano: Actions → *Latido de Supabase* → *Run workflow*. La respuesta trae `ultimo` y `total`.
3. GitHub desactiva los workflows programados si el repo pasa 60 días sin commits; si eso pasa, reactívalo en Actions.

## 12. Reglas para cambios

- Marca: nada de colores, nombre o fuentes fuera de `src/config/marca.ts` (`grep -rnE "#[0-9a-fA-F]{6}" src` solo debe encontrar ese archivo).
- Esquema y contratos: se proponen y se registran en `docs/contratos.md` y `docs/decisiones.md`.
- Un commit por tarea, mensaje en español.
