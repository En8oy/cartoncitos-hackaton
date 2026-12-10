# Contratos

Interfaz fija entre `supabase/` (subagente Supabase) y `src/` (subagente Frontend). Nadie la cambia por su cuenta: se propone al agente principal.

Convenciones:

- Montos siempre en **centavos enteros** (`int`). El front formatea a pesos.
- Fechas de calendario (`date`) en hora de America/Mexico_City. "Hoy" = `(now() at time zone 'America/Mexico_City')::date`, expuesto como función SQL `hoy_mx()`.
- Timestamps en `timestamptz` (ISO 8601 en JSON).
- Mensajes de error en español, cortos, listos para mostrarse al usuario.

## 1. Esquema (Postgres, schema `public`)

```
tiendas      id uuid pk default gen_random_uuid()
             user_id uuid not null unique references auth.users on delete cascade
             nombre text not null, telefono text, direccion text
             place_id text unique, origen text not null default 'manual' check (origen in ('maps','manual'))
             es_demo boolean not null default false
             created_at timestamptz not null default now()

niveles      id uuid pk, tienda_id uuid not null references tiendas on delete cascade
             nombre text not null, limite_centavos int not null check (limite_centavos > 0)
             orden int not null, unique (tienda_id, orden)
             -- trigger after insert on tiendas siembra:
             -- (1 Principiante 50000) (2 Intermedio 100000) (3 Grande 200000) (4 Cliente fiel 400000)
             -- delete bloqueado si tiene clientes (FK restrict)

clientes     id uuid pk, tienda_id uuid not null references tiendas on delete cascade
             nivel_id uuid not null references niveles on delete restrict
             nombre text not null, telefono text not null check (telefono ~ '^\+[1-9][0-9]{7,14}$')
             token_publico text not null unique default <128 bits aleatorios en base64url, sin '='>
             frecuencia_pago text not null default 'quincenal' check (in ('semanal','quincenal','mensual'))
             proxima_fecha_pago date not null   -- la llena el trigger de alta: hoy_mx() + periodo
             activo boolean not null default true
             wallet_object_id text, created_at timestamptz not null default now()
             unique (tienda_id, telefono)

periodos     id uuid pk, cliente_id uuid not null references clientes on delete cascade
             inicio date not null, fecha_limite date not null
             monto_esperado_centavos int not null default 0 check (>= 0)
             pagado_at timestamptz, created_at timestamptz not null default now()
             -- a lo más un periodo "abierto" por cliente: el de fecha_limite >= hoy_mx() más reciente

movimientos  id uuid pk, cliente_id uuid not null references clientes on delete cascade
             tipo text not null check (tipo in ('fiado','abono','ajuste'))
             monto_centavos int not null check (monto_centavos > 0)
             nota text, nota_visible boolean not null default false
             cobro_id uuid unique references cobros
             created_at timestamptz not null default now()
             check ((tipo = 'abono') = (cobro_id is not null))
             check (tipo <> 'ajuste' or length(trim(nota)) > 0)

cobros       id uuid pk, tienda_id uuid not null references tiendas on delete cascade
             cliente_id uuid not null references clientes on delete cascade
             monto_centavos int not null check (> 0), monto_pagado_centavos int
             estado text not null default 'pendiente' check (in ('pendiente','pagado','expirado'))
             pey_id text unique, qr_contenido text, qr_imagen_url text, link text
             origen text not null check (origen in ('tienda','cliente'))
             created_at timestamptz not null default now(), expira_at timestamptz, pagado_at timestamptz

eventos_pey  id uuid pk, pey_id text, tipo text, payload jsonb not null
             recibido_at timestamptz not null default now(), procesado boolean not null default false
```

Saldo de un cliente = Σ fiado − Σ abono − Σ ajuste. Puede ser negativo (saldo a favor).

### Vista `saldos_clientes` (`security_invoker = true`, así respeta RLS)

Una fila por cliente **activo**:

| columna | tipo | nota |
| --- | --- | --- |
| `cliente_id`, `tienda_id`, `nombre`, `telefono`, `token_publico` | | |
| `nivel_id`, `nivel_nombre`, `nivel_orden`, `limite_centavos` | | |
| `frecuencia_pago`, `proxima_fecha_pago` | | |
| `saldo_centavos` | int | negativo = saldo a favor |
| `disponible_centavos` | int | `greatest(limite - saldo, 0)` |
| `dias_atraso` | int | `hoy_mx() - min(fecha_limite)` de periodos con `fecha_limite < hoy_mx()`, `monto_esperado > 0` y `pagado_at is null`; 0 si no hay |
| `vencido` | bool | `dias_atraso > 0` |
| `toca_hoy` | bool | tiene un periodo con `fecha_limite = hoy_mx()` sin cubrir y saldo > 0. Alimenta la lista "Cobrar hoy" |
| `sugerir_subir_nivel` | bool | últimos 3 periodos cerrados con `monto_esperado > 0` cubiertos a tiempo (`pagado_at::date <= fecha_limite`) y existe un nivel de mayor `orden` |
| `ultimo_movimiento_at` | timestamptz | |

### Triggers y reglas en la base

- `before insert on movimientos` cuando `tipo = 'fiado'`: `select ... for update` sobre el cliente, calcula saldo; si `saldo + monto > limite` hace
  `raise exception using errcode = 'P0001', message = 'Pasa el límite. Le quedan $X disponibles.', detail = '{"codigo":"LIMITE_EXCEDIDO","disponible_centavos":N}'`.
  También rechaza fiados a clientes archivados (`'Este cliente está archivado.'`).
- Borrar un `fiado` solo si `created_at > now() - interval '10 minutes'` (por RLS + trigger). Abonos y ajustes: nunca update ni delete.
- `after insert on clientes`: fija `proxima_fecha_pago` y abre su primer periodo (`inicio = hoy`, `fecha_limite = hoy + periodo`, `monto_esperado = 0`).
- Mensual: `fecha + interval '1 month'` (Postgres ya ajusta 31 → último día del mes).
- Tras cada abono o ajuste se llama `recalcular_periodos(cliente_id)`: marca `pagado_at = now()` en cada periodo sin pagar cuyos abonos+ajustes desde su `inicio` sumen ≥ `monto_esperado`; si el saldo queda ≤ 0, marca todos los pendientes.

### RLS

- `tiendas`: select/update donde `user_id = auth.uid()`; insert con `user_id = auth.uid()`.
- `niveles`, `clientes`, `cobros`: todo por `tienda_id in (select id from tiendas where user_id = auth.uid())`. En `cobros` el tendero **solo lee** (escriben las Edge Functions).
- `movimientos`, `periodos`: por `cliente_id` → cliente de su tienda. En `movimientos` el tendero inserta solo `fiado` y `ajuste`, borra solo `fiado` de < 10 min. `periodos` solo lectura.
- `eventos_pey`: sin políticas (solo service role).
- `clientes` delete: solo si saldo = 0 (si no, archivar con `activo = false`).

## 2. Funciones SQL expuestas al front (RPC, `supabase.rpc(...)`)

Todas `security definer` con `set search_path = public`, validan que el cliente/tienda pertenezca a `auth.uid()`.

| RPC | Parámetros | Devuelve | Errores |
| --- | --- | --- | --- |
| `regenerar_token(p_cliente_id uuid)` | | `text` nuevo token | `No encontrado` |
| `simular_dia_de_pago()` | | `jsonb` `{cerrados, vencidos, cobrar_hoy:[{cliente_id,nombre,telefono,token_publico,saldo_centavos}]}` | |
| `reset_demo()` | | `void` | `Solo la tienda demo se puede restablecer.` si `tiendas.es_demo` es false |

`simular_dia_de_pago()`: para la tienda del usuario, a cada cliente activo con saldo > 0 le pone su periodo abierto con `fecha_limite = hoy_mx()` y `proxima_fecha_pago = hoy_mx()`, y corre la misma lógica que `recordatorios_diarios()` para hoy. Después de llamarla, `saldos_clientes.toca_hoy` es true para esos clientes.

Funciones internas (no expuestas a `anon`/`authenticated`): `hoy_mx()`, `recalcular_periodos(uuid)`, `recordatorios_diarios()`, `registrar_pago(...)`, `cartoncito_publico(text)`, `guardar_frecuencia(text, text)`, `reset_demo_interno()`.

`recordatorios_diarios()` (pg_cron `5 6 * * *` UTC = 00:05 CDMX): para cada cliente activo con periodo cuya `fecha_limite = hoy_mx()`: cierra el periodo (si no está cubierto queda pendiente y desde mañana cuenta como atraso), abre el siguiente con `inicio = hoy`, `fecha_limite = hoy + periodo`, `monto_esperado = greatest(saldo, 0)` (0 → `pagado_at = now()`), y recorre `proxima_fecha_pago`. No envía nada: "Cobrar hoy" es la vista.

`registrar_pago(p_pey_id text, p_monto_pagado int, p_payload jsonb)` → `jsonb {estado:'aplicado'|'repetido'|'desconocido', cliente_id, token_publico}`. Una sola transacción: inserta en `eventos_pey`; si el cobro no existe → `desconocido`; si ya tiene abono → `repetido`; si no, `estado = 'pagado'` (aunque estuviera expirado), `monto_pagado_centavos`, `pagado_at`, inserta el abono (`on conflict (cobro_id) do nothing`) y `recalcular_periodos`.

pg_cron adicional: `reset_demo_interno()` cada hora (`0 * * * *`).

### Demo

- Usuario demo: `demo@vinery.dev`. Se entra con correo y contraseña como cualquier tienda (no hay botón de demo; las credenciales se le dan al jurado). Se crea una vez con `scripts/crear-demo.mjs` (usa service role por la API admin, no entra al front).
- `reset_demo_interno()` busca la tienda `es_demo = true`, borra sus clientes y los vuelve a sembrar: **8 clientes** en los 4 niveles, con fiados y abonos (abonos con cobros `pagado` y `pey_id` tipo `demo-...`), **al menos 2 vencidos** (periodos con `fecha_limite` 3 y 9 días atrás sin cubrir), 1 con `toca_hoy`, 1 con `sugerir_subir_nivel`, 1 cerca de su límite (para el paso 4 del guion). Restablece la contraseña del usuario demo con `crypt()` y su nombre de tienda.

## 3. Edge Functions

Base: `${VITE_SUPABASE_URL}/functions/v1/<nombre>`. El front las llama con `supabase.functions.invoke(nombre, { body })`, que manda el JWT del tendero si hay sesión o la llave publishable si no.

Respuesta OK: `200` con el JSON descrito. Error: status 4xx/5xx con `{ "error": "mensaje en español", "codigo": "CODIGO" }`. Códigos comunes: `ENTRADA_INVALIDA`, `NO_AUTORIZADO`, `NO_ENCONTRADO`, `MONTO_INVALIDO`, `SIN_SALDO`, `TOPE_CODI`, `COBRO_EN_CURSO`, `DEMASIADOS_COBROS`, `PEY_NO_RESPONDE`, `PEY_PENDIENTE`.

CORS abierto (`*`) con `authorization, x-client-info, apikey, content-type`. `verify_jwt = false` en `webhook-pey`, `cartoncito`, `preferencias-cliente` y `crear-cobro` (este valida JWT a mano cuando no viene token).

### `crear-cobro` POST

Entrada: `{ cliente_id, monto_centavos }` (tendero con sesión) **o** `{ token, monto_centavos }` (cliente).

Reglas: `1 <= monto <= saldo` (desde un centavo) (`MONTO_INVALIDO` / `SIN_SALDO`); `monto <= PEY_TOPE_CENTAVOS` si está definido (`TOPE_CODI`). Con token: máximo 5 cobros/hora por cliente (`DEMASIADOS_COBROS`) y si hay un cobro `pendiente` de origen `tienda` con < 10 min → `409 COBRO_EN_CURSO`. Cancela en Pey los `pendiente` anteriores del cliente y los marca `expirado`.

Salida:
```json
{ "cobro": { "id": "uuid", "monto_centavos": 10000, "estado": "pendiente", "origen": "tienda",
  "qr_contenido": "string|null", "qr_imagen_url": "string|null", "link": "string|null",
  "expira_at": "iso|null", "created_at": "iso" },
  "puede_simular": true }
```
El front pinta `qr_imagen_url` si viene; si no, genera el QR con `qr_contenido`; si solo hay `link`, muestra botón.

### `cancelar-cobro` POST (tendero)

Entrada `{ cobro_id }`. Salida `{ "cobro": {...mismo objeto} }`. Si ya está pagado → `409` `{codigo:'YA_PAGADO'}`.

`consultar-cobro` y `cancelar-cobro` también devuelven `puede_simular` junto a `cobro`, para que la pantalla del tendero lo sepa tras recargar.

### `simular-pago` POST (tendero, o cliente con token)

Entrada `{ cobro_id }` + opcional `{ token }`. Solo funciona si `PEY_MODO` es `simulado` o `sandbox` (si no → `403 NO_DISPONIBLE`). En `simulado` llama directo a `registrar_pago`; en `sandbox` pide a Pey que simule y el pago entra por `webhook-pey`. Salida `{ "ok": true }`.

### `webhook-pey` POST (Pey)

Verifica firma (pendiente Fase 0), normaliza con el adaptador y llama `registrar_pago`. Si quedó `aplicado`, emite broadcast `{ event: 'actualizado', payload: { cobro_id } }` al canal `cliente:<token_publico>`. Responde `200 {ok:true}` siempre que la firma sea válida; `401` si no.

### `consultar-cobro` POST (respaldo si Pey no tiene webhook)

Entrada `{ cobro_id }` (+ `token` si es público). Consulta a Pey y, si está pagado, aplica `registrar_pago`. Salida `{ "cobro": {...}, "puede_simular": bool }`. En modo `simulado` solo lee la fila.

### `cartoncito` POST (público)

Entrada `{ token, cobro_id? }`. Si viene `cobro_id` (de ese mismo cliente), la respuesta agrega `"cobro": {...mismo objeto que crear-cobro}` con QR, `estado` y `expira_at`; si no es de ese cliente → `404 NO_ENCONTRADO`. Token inexistente o cliente archivado → `404 NO_ENCONTRADO` ("Este link ya no es válido."). Salida:
```json
{ "tienda": { "nombre": "...", "telefono": "+52..." },
  "cliente": { "nombre": "...", "nivel": "Intermedio", "frecuencia_pago": "quincenal",
               "proxima_fecha_pago": "2026-12-20", "dias_atraso": 0 },
  "saldo_centavos": 23500, "limite_centavos": 100000,
  "cobro_en_curso": { "id": "...", "origen": "tienda", "monto_centavos": 10000, "created_at": "iso" } | null,
  "movimientos": [ { "id": "...", "tipo": "fiado", "monto_centavos": 8500, "nota": "texto|null", "created_at": "iso" } ],
  "puede_simular": true }
```
`nota` es `null` salvo que `nota_visible`. Máximo 50 movimientos, más recientes primero.

### `preferencias-cliente` POST (público)

Entrada `{ token, frecuencia_pago }`. Recalcula `proxima_fecha_pago = hoy_mx() + periodo` y ajusta la `fecha_limite` del periodo abierto a esa fecha. Salida `{ "frecuencia_pago": "...", "proxima_fecha_pago": "YYYY-MM-DD" }`.

### `recordatorios-diarios` POST

Envoltura de `recordatorios_diarios()` para pruebas manuales con service role. El botón "simular día de pago" del front usa la RPC `simular_dia_de_pago()`, no esta función.

## 4. Adaptador de Pey (`supabase/functions/_shared/pey.ts`)

La API real de Pey todavía no se conoce (ver `docs/pey.md`). Todo acceso a Pey pasa por esta interfaz y nada más la importa:

```ts
crearCobro({ monto_centavos, referencia, concepto }) => { pey_id, qr_contenido?, qr_imagen_url?, link?, expira_at? }
cancelarCobro(pey_id) => { cancelado: boolean }
consultarCobro(pey_id) => { estado: 'pendiente'|'pagado'|'expirado', monto_pagado_centavos? }
verificarWebhook(req: Request) => { pey_id, monto_pagado_centavos, tipo, payload } | null   // null = firma inválida
simularPago(pey_id) => void
puedeSimular: boolean
```

`PEY_MODO` (secreto): `simulado` (por omisión en local: genera `pey_id = 'sim_' + uuid`, `qr_contenido = 'SIMULADO|<pey_id>|<monto>'`, `expira_at = now + 15 min`, cancelar siempre `true`) · `sandbox` · `produccion`. Los modos `sandbox` y `produccion` lanzan `PEY_PENDIENTE` hasta que la Fase 0 los complete. **Prohibido inventar endpoints o campos de Pey.**

## 5. Tiempo real

- Tendero: `postgres_changes` en `movimientos` (INSERT/DELETE, filtro `cliente_id=eq.<id>`) y `cobros` (UPDATE, filtro `id=eq.<id>`). Las tablas `movimientos` y `cobros` están en la publicación `supabase_realtime`. Al recibir evento, recargar la fila de `saldos_clientes`.
- Público: `supabase.channel('cliente:' + token).on('broadcast', { event: 'actualizado' }, recargar)`. Respaldo: mientras haya un cobro pendiente en pantalla, volver a pedir `cartoncito` cada 5 s.

## 6. Variables de entorno

Front (`.env`, prefijo `VITE_`, públicas): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_URL` (para armar links `/c/:token`).

Edge Functions (`supabase secrets`): `PEY_MODO`, `PEY_API_KEY`, `PEY_WEBHOOK_SECRET`, `PEY_TOPE_CENTAVOS` (opcional). `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase.

## 7. Marca

Nombre, eslogan, colores y textos de marca viven solo en `src/config/marca.ts`. Las Edge Functions no dependen de la marca: los textos de WhatsApp los arma el front.

## 8. Ajustes tras construir el backend (6-dic)

- La CLI 3.5 genera `supabase/config.jsonc` (no `config.toml`). `verify_jwt = false` también en `consultar-cobro` y `simular-pago`.
- El ajuste exige nota con `length(trim(coalesce(nota,''))) > 0`.
- Webhook en modo simulado: header `x-webhook-secret: <PEY_WEBHOOK_SECRET>`, cuerpo `{pey_id, monto_pagado_centavos, tipo}`. Sin secreto configurado rechaza todo. El formato real de Pey se define en la Fase 0.
- Protecciones por trigger: el front no puede marcar `es_demo`, cambiar `user_id`, fijar `token_publico` ni mover un cliente de tienda; el nivel debe ser de la misma tienda.
- Quincenal = 15 días. `PEY_PENDIENTE` responde 501 y `PEY_NO_RESPONDE` 502. El tope de 5 cobros por hora cuenta solo los de origen `cliente`.
- La contraseña del demo se guarda en Vault (`configurar_demo`), con `demo-cartoncito-2026` por omisión.

## 9. API real de Pey (7-dic)

- `PEY_MODO`: `simulado` (desarrollo) o `produccion` (API real `https://api.pey.mx`, `PEY_API_KEY`). Pey no tiene sandbox; `puede_simular` solo es true en `simulado`.
- `crear-cobro` acepta `canal`: `"qr"` (por omisión, `POST /codi/qr`, expira en 600 s) o `"celular"` (`POST /codi/pn` al teléfono del cliente; el cobro no trae QR). Con `canal: "celular"` el front muestra "Solicitud enviada a su celular".
- Un QR puede pagarse varias veces: `registrar_pago(pey_id, monto, payload, transaccion)` registra un abono por `transactionId` (`movimientos.pey_transaccion_id` único). El cobro suma lo pagado.
- `webhook-pey` verifica la firma Standard Webhooks con `PEY_WEBHOOK_SECRET` (`whsec_…`) y procesa `codi.qr.payment_received` (por `codiQrId`) y `codi.pn.payment_received` (por `transactionId`); otros eventos responden 200 y se ignoran.
- `cancelar-cobro`: Pey no permite cancelar; solo se marca `expirado`.
- `consultar-cobro` en producción pregunta a Pey los pagos del cobro (`GET /transaction/codi/qr/{id}` o `GET /transaction/{id}`) y registra los que falten.

## 10. Mapa de tiendas y directorio DENUE

**Principio:** el directorio (INEGI DENUE) son *misceláneas identificadas*, no tiendas registradas. Nunca se cuentan ni se pintan como usuarias de Cartoncito. No se crean cuentas de Auth para ellas.

### Esquema (migración `20261207000015_mapa_directorio.sql`)

`tiendas` agrega: `lat double precision`, `lng double precision`, `mostrar_en_mapa boolean not null default false`. (`direccion`, `place_id` y `origen 'maps'|'manual'` ya existen; `origen='maps'` cuando la dirección salió del autocompletado de Google.)

`directorio_tiendas` (solo `service_role`; RLS activo sin políticas):

| columna | tipo | nota |
|---|---|---|
| id | uuid pk | |
| fuente | text | `'denue'` |
| denue_id | text unique | `Id` del DENUE |
| clee | text | |
| nombre | text not null | `Nombre` |
| razon_social | text | |
| clase_actividad | text | texto SCIAN |
| clase_id | text | `CLASE_ACTIVIDAD_ID` (461110) |
| estrato | text | personal ocupado |
| direccion | text | armada: vialidad + calle + núm, colonia, CP |
| colonia, cp, ubicacion | text | `Ubicacion` = localidad, municipio, entidad |
| entidad | text | `'05'` Coahuila, `'09'` CDMX |
| municipio | text | 3 dígitos |
| region | text | `'parras'` \| `'cdmx'` |
| telefono, correo, sitio | text | **privados**, nunca salen por RPC pública |
| lat, lng | double precision not null | |
| fecha_alta_denue | text | |
| tienda_id | uuid null → tiendas | se llena cuando la tienda activa su cuenta |
| importado_at, actualizado_at | timestamptz | |

Índice en `(lat, lng)` y en `region`.

### RPC públicas (`anon` y `authenticated`, `security definer`, `search_path = public`)

- `mapa_resumen()` → `json`:
  `{ "registradas": int, "en_mapa": int, "directorio": [{ "region": "parras"|"cdmx", "total": int, "vinculadas": int }], "fuente": "INEGI, DENUE" }`
  `registradas` = tiendas no demo; `en_mapa` = de ellas con `mostrar_en_mapa` y coordenadas.
- `mapa_puntos(p_min_lat, p_min_lng, p_max_lat, p_max_lng, p_limite int default 800)` → `setof` filas:
  `tipo text ('cartoncito'|'directorio'), id uuid, nombre text, lat double, lng double, direccion text`
  Cartoncito: solo `mostrar_en_mapa` y no demo (dirección incluida). Directorio: los no vinculados dentro del rectángulo, hasta `p_limite` (sin teléfono/correo). Cartoncito siempre primero.
- `directorio_ficha(p_id uuid)` → `json | null`: `{ id, nombre, direccion, lat, lng, region, vinculada boolean }` para precargar el registro desde una invitación.

### RPC autenticada

- `vincular_directorio(p_id uuid)` → `void`: liga la miscelánea a la tienda del usuario (`tienda_id`), copia `lat/lng` y `direccion` a la tienda si estaban vacías. Error `P0001` si ya está vinculada a otra tienda.

### Importación (job)

`scripts/importar-denue.mjs` con `DENUE_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` en el entorno. Usa `BuscarAreaAct/{entidad}/{municipio}/0/0/0/0/0/0/461110/0/{ini}/{fin}/0/{token}` paginando de 1000 en 1000; upsert por `denue_id`. Regiones: Parras (`05`, municipio de Parras, verificado con `Ubicacion`) y CDMX (`09`, todos los municipios). Programado mensual en `.github/workflows/importar-denue.yml` (también `workflow_dispatch`).

### Front

- `VITE_GOOGLE_MAPS_KEY` (llave de navegador restringida por dominio) y `VITE_GOOGLE_MAPS_MAP_ID` (opcional; por defecto `DEMO_MAP_ID`). Sin llave, los componentes muestran el campo de dirección normal y el mapa se oculta: nada se rompe.
- Dirección con autocompletado de Google + pin arrastrable (Registro y Ajustes) y casilla "Mostrar mi tienda en el mapa".
- Página pública `/mapa`: contadores con etiquetas separadas ("usan Cartoncito" vs "misceláneas identificadas · fuente INEGI DENUE"), pines terracota para Cartoncito, puntos pequeños para el directorio, ficha con "¿Es tu tienda? Actívala en Cartoncito" → `/registro?directorio=<id>`.

## 11. Tiendas de Google Maps: buscar y reclamar (7-dic)

- **Qué se guarda:** solo `place_id` en `public.tiendas_google` (con región, fechas y la tienda que lo reclamó). Los términos de Google Maps Platform no permiten guardar nombre, dirección ni coordenadas de Places; esos se piden en vivo.
- **Job** `scripts/buscar-google.mjs` (`npm run buscar:google`, workflow mensual `buscar-google.yml`): Text Search (New) con máscara `places.id,nextPageToken`, consultas "miscelánea" y "tienda de abarrotes", barrido en cuadros de 0.03° sobre Parras y CDMX; si un cuadro llena el tope de 60 se parte en 4. `--dry-run`, `--max-solicitudes` (3000 por omisión). Secreto: `GOOGLE_MAPS_SERVER_KEY`.
- **/mapa:** al abrir y al pulsar "Buscar tiendas en esta zona" corre `Place.searchByText` en la zona visible (hasta 20 por consulta) o con el nombre que escriba el dueño. Los resultados se muestran sobre el mapa de Google con "Datos de Google Maps". `google_reclamadas(text[])` (anon) marca cuáles ya usan Cartoncito.
- **Reclamar:** "Es mi tienda: reclamarla" → `/registro?google=<place_id>`, que precarga nombre y dirección con `Place.fetchFields` y, ya creada la tienda, llama `reclamar_google(p_place_id, p_region)` (authenticated). Un negocio solo lo reclama una tienda (P0001 "Esta tienda ya fue reclamada en Cartoncito."); reclamar otro suelta el anterior.
- **Contadores:** `mapa_resumen().google = [{region,total,reclamadas}]`. Se rotulan "tiendas encontradas en Google Maps", nunca "registradas".

## 12. Cuenta de cobro de la tienda

`cuenta-cobro` (tendero con sesión):

| Entrada | Respuesta |
| --- | --- |
| `{ accion: "ver" }` | `{ es_demo, activa, en_tramite, con_error }`; pregunta a Pey por la que esté en trámite |
| `{ accion: "registrar", clabe, titular, entidad: "PERSON"\|"BUSINESS", rfc? }` | Lo mismo, con la nueva en trámite |

Cada cuenta: `{ titular, banco, ultimos4, estado, error, created_at }` o `null`. La CLABE completa nunca regresa ni se guarda. Errores: `CLABE_INVALIDA` (400), `EN_TRAMITE` (409), `NO_DISPONIBLE` (403, demo), `DEMASIADOS_INTENTOS` (429, 3 al día).

Tabla `cuentas_cobro`: el tendero solo lee las suyas (RLS); escribe el servidor. Una en trámite a la vez. Se cobra en la activa más reciente: mientras la nueva se activa, sigue la anterior. Sin ninguna activa, `crear-cobro` responde `CUENTA_INACTIVA` (409) y `cartoncito` trae `pagos_activos: false`. La tienda demo siempre puede cobrar, en la cuenta de pruebas.
