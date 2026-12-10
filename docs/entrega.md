# Entrega

## Descripción

**Cartoncitos: el fiado de la tiendita, cobrado con CoDi**

En las tiendas de abarrotes y misceláneas el fiado se apunta en un cuaderno. El cuaderno se pierde, el tendero olvida quién le debe y cobrar da pena. Cartoncitos pasa ese cuaderno al celular y hace que cada abono se pague con CoDi.

**Para el tendero.** Da de alta a su cliente. Al cliente le llega un WhatsApp de bienvenida con un código de 6 dígitos, y cuando se lo dicta al tendero su número queda verificado. Después el tendero anota lo que le fía. La base de datos frena el fiado si el cliente pasa el límite de su nivel. El tablero muestra quién debe, cuánto, a quién le toca pagar hoy y quién va atrasado.

**Para el cliente.** Tiene un link personal, sin app ni contraseña, donde ve su saldo y sus movimientos, elige cada cuándo paga y da o retira su permiso para recibir mensajes. Desde ahí también puede abonar.

**Cómo usamos la API de Pey.** CoDi es el único camino para abonar: en Cartoncitos no existen abonos en efectivo.
- **QR en la tienda:** `POST /codi/qr` genera el Mensaje de Cobro con un concepto legible ("Tienda - Folio 000123"), un `numRef` y una vigencia de 10 minutos.
- **Cobro al celular:** `POST /codi/pn` le manda la solicitud de pago a la app del banco del cliente, sin QR. La usan el tendero, el propio cliente desde su link y el cobro automático.
- **Cobro automático:** el día que le toca pagar, y cada 3 días de atraso, Cartoncitos calcula lo que el cliente debía pagar a la fecha y le manda solo un Mensaje de Cobro CoDi al celular, junto con un WhatsApp que le avisa la hora límite. Solo sale a teléfonos verificados y con permiso del cliente, y la tienda puede apagarlo.
- **Cuenta de cada tienda:** el tendero registra su CLABE (`POST /bank-account`) y, ya activa, el dinero llega directo del banco del cliente al suyo (`bankAccountId`). Cartoncitos nunca lo toca.
- **Reacción al resultado:** el webhook `codi.qr.payment_received` / `codi.pn.payment_received` llega firmado (Standard Webhooks, HMAC verificado). El abono se registra una sola vez por `transactionId`, el saldo baja en vivo en la pantalla de la tienda y en la del cliente (con confeti), y al cliente le llega un recibo por WhatsApp con su nuevo saldo y su próximo pago. Si el webhook tarda, la app consulta el estado con `GET /transaction`.

**Hecho para la vida real.** Postgres con RLS por tienda, límites y periodos de pago calculados en la base, idempotencia en cada pago, 159 pruebas automáticas (pgTAP) y un demo que se restablece solo cada hora. Todo corre en producción, con pagos CoDi reales.

Cartoncitos no presta dinero: registra la venta de mercancía a crédito de la tienda y la cobra con CoDi, sin comisión, desde la app del banco que el cliente ya tiene.

**Pruébalo:** https://cartoncitos.vinery.dev → **Entrar** con `demo@vinery.dev` / `demo-cartoncito-2026`.

## Límites conocidos

- Pey no tiene entorno de pruebas: el demo cobra montos reales pequeños en producción.
- Los mensajes (código, avisos de fiado, recordatorios y recibos) salen por WhatsApp con OpenWA, una pasarela propia y no oficial; si falla, salen por SMS desde un celular Android con httpSMS. Para uso comercial se pasaría a la API oficial de WhatsApp Business. La tienda demo no manda mensajes, para no escribirle a desconocidos.
- El pase de Google Wallet funciona en el modo demo de Google: solo lo pueden guardar las cuentas registradas como de prueba. 
- Cada tienda recibe en su propia cuenta, pero Banxico tarda hasta 5 días hábiles en activarla. Mientras tanto la tienda puede fiar, pero no cobrar. La tienda demo cobra en la cuenta de pruebas de Pey, y ese dinero no se devuelve.
- No se verifica que quien registra una tienda sea su dueño.

## Cómo probarlo

**Instrucciones de prueba: Cartoncitos**

**Link:** https://cartoncitos.vinery.dev
**Acceso:** toca **Entrar** (arriba a la derecha) e inicia sesión con:
- **Correo:** `demo@vinery.dev`
- **Contraseña:** `demo-cartoncito-2026`

Entras a la tienda de prueba **Abarrotes La Esquina**, con 8 clientes en distintas situaciones. Se restablece sola cada hora, así que lo que cambies se borra.

**Importante: los cobros son reales.** Pey no tiene entorno de pruebas, así que todo corre en producción y cada pago CoDi mueve dinero de verdad. En el demo, ese dinero llega a la cuenta de pruebas de Pey y no se devuelve: usa montos de $1 a $5. Para pagar necesitas la app de un banco con CoDi activado.

**1. Recorre el tablero (1 min).** En el inicio verás cuánto te deben en total, a quién le toca pagar hoy (Pedro Ramírez) y quién va atrasado (Juan Pérez, 9 días; Rosa Hernández, 3 días). Toca a un cliente para abrir su ficha: saldo, nivel, límite, próximo pago y movimientos.

**2. Fía y choca con el límite (1 min).** Abre a **María López**: debe $350 de un límite de $500. Toca **Anotar fiado** y anota $85: el saldo sube. Intenta fiarle $100 más: la app no lo deja porque pasaría su límite. La regla vive en la base de datos, no solo en la pantalla.

**3. Cobra con QR de CoDi (2 min).** En la ficha de cualquier cliente con saldo, toca **Cobrar con CoDi**, escribe un monto chico ($1) y toca **Mostrar QR**. La app pide el cobro a Pey (`POST /codi/qr`) y muestra el código. Escanéalo desde la app de tu banco (opción CoDi o "Cobrar/Pagar con QR") y paga. Sin recargar, en unos segundos el cobro pasa a **Pagado**, sale confeti y el saldo baja. Eso lo dispara el webhook firmado de Pey.

**4. Cobra al celular (2 min).** Los clientes del demo tienen números ficticios, así que para recibir la solicitud en tu teléfono crea uno: **Nuevo cliente**, con tu nombre y tu número a 10 dígitos (debe estar registrado en CoDi en tu banco), y acepta el aviso de mensajes. Anótale un fiado de $2. Luego **Cobrar con CoDi → Enviar a su celular**. La app llama a `POST /codi/pn` y te llega una notificación de cobro en la app de tu banco, sin QR. Apruébala: el saldo baja solo, igual que en el paso 3.

**5. Mira la cuenta como la ve el cliente (1 min).** En la ficha del cliente, en **Su cartoncito**, toca **Copiar link** y ábrelo en otra ventana o en tu celular. Es la página del cliente, sin contraseña: saldo, movimientos, la frecuencia con la que quiere pagar y su permiso para recibir mensajes. Desde ahí también puede **abonar**, con QR o al celular. Si la dejas abierta junto a la tienda mientras pagas, verás que el saldo baja en las dos pantallas a la vez.

**6. Recordatorios y cobro automático (1 min).** En **Ajustes** está la sección de recordatorios. **"Simular día de pago"** hace que hoy le toque pagar a todos los que deben, y **"Enviar los de hoy ahora"** corre lo que normalmente pasa cada mañana. A los clientes con teléfono verificado les manda un WhatsApp y un Mensaje de Cobro CoDi a su celular por lo que debían pagar a hoy. El historial muestra qué salió y en qué estado quedó. La tienda demo no manda mensajes ni cobros automáticos, para no escribirle a desconocidos. Para recibir los WhatsApp, toca **Registrar mi tienda** y date de alta como cliente con tu número. Una tienda nueva puede fiar desde el primer minuto, pero cobra hasta que Banxico activa su cuenta (hasta 5 días hábiles): por eso los cobros se prueban en el demo, y el video los muestra completos.

**7. Google Wallet.** Google solo deja guardar el pase a cuentas de prueba mientras aprueba la nuestra. Los datos de la cuenta para el jurado van en el portal de la entrega; en el video se ve completo.

**8. Otras cosas que puedes ver.** **Mapa** (desde la página principal): tiendas de abarrotes cercanas con Google Maps y el directorio DENUE del INEGI. **/privacidad**: el aviso de privacidad. **Registro**: puedes crear tu propia tienda con correo y contraseña, y empezar desde cero.

**Qué revisar del uso de Pey.** Cada cobro lleva un concepto legible ("Abarrotes La Esquina - Folio 000123") que aparece en tu app bancaria. Si un QR o una solicitud vence (10 minutos) sin pagarse, queda como **expirado**. El cliente solo tiene un cobro pendiente a la vez: al crear otro, el anterior se marca expirado. Un mismo pago nunca se registra dos veces.

## Componentes de terceros

Todo el código de Cartoncitos se escribió durante el hackatón (primer commit: 6 de diciembre de 2026). No reutilizamos código propio previo. Usamos estos servicios y bibliotecas de terceros:

| Componente | Para qué | Licencia o tipo |
| --- | --- | --- |
| **API de Pey** (api.pey.mx) | Mensajes de Cobro CoDi (QR y al celular), webhooks y consulta de transacciones | Servicio del organizador |
| **Supabase** | Postgres, Auth, Realtime, Edge Functions (Deno), pg_cron, pg_net y Vault | Servicio (plan gratuito) |
| **Vercel** | Hosting del front | Servicio |
| **OpenWA** (rmyndharis/OpenWA) | Pasarela de WhatsApp en servidor propio (código, avisos de fiado, recordatorios, recibos). No es la API oficial de Meta | Código abierto (MIT) |
| **HyperFrames** (HeyGen) | Edición del video | Código abierto |
| **«Del Rio Bravo»**, Kevin MacLeod (incompetech.com) | Música del video | CC BY 4.0 |
| Efectos de sonido de Pixabay | Video | Pixabay Content License |
| **httpSMS** | SMS de respaldo desde un celular Android | Código abierto (AGPL-3.0), servicio |
| **Google Maps Platform** (Maps JavaScript, Places) | Mapa de tiendas y autocompletar direcciones | Servicio |
| **Google Wallet API** | Pase del cliente con su saldo, que se actualiza en cada fiado y en cada pago | Servicio |
| **INEGI, DENUE** | Directorio de tiendas de abarrotes para el mapa | Datos abiertos |
| Vue 3, Vue Router, Pinia, Vite | Front | MIT |
| Tailwind CSS 4, daisyUI 5 | Estilos | MIT |
| @supabase/supabase-js | Cliente de Supabase | MIT |
| qrcode.vue | Dibujar el QR de CoDi | MIT |
| canvas-confetti | Confeti al confirmarse un pago | ISC |
| @googlemaps/js-api-loader, @googlemaps/markerclusterer | Cargar el mapa y agrupar puntos | Apache-2.0 |
| Archivo (Google Fonts) | Tipografía | SIL OFL 1.1 |
| pgTAP | Pruebas de la base de datos | Licencia tipo PostgreSQL |

El desarrollo se hizo con ayuda de un asistente de programación con IA (Claude Code, de Anthropic).
