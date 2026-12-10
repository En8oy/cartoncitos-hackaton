# Registro de decisiones

Decisiones tomadas durante la construcción (diciembre de 2026), con el motivo. La más reciente gana si alguna contradice al spec original.

## Producto y reglas

| # | Decisión | Por qué |
| --- | --- | --- |
| D1 | **El saldo nunca se guarda**: fiados − abonos − ajustes. Puede ser negativo (saldo a favor). | Un pago de un cobro ya expirado igual entra; no se pierde dinero. |
| D2 | **El límite de fiado vive en un trigger** de la base (`select … for update`), no solo en el front. | Evita saltárselo con supabase-js y las carreras de dos fiados simultáneos. |
| D3 | **Periodos de pago en tabla propia** (`periodos`); vencido = periodo con fecha pasada sin cubrir. | El diseño original recorría la fecha y nadie llegaba a estar vencido. |
| D4 | Fiado mal capturado: **cancelar en 10 min**; después, **ajuste con nota**. Abonos nunca se editan. | No existía forma de corregir errores y no se permiten abonos manuales. |
| D5 | Frecuencia por omisión **quincenal (15 días)**. | Un cliente sin frecuencia nunca vencía. |
| D6 | **Recordatorios = lista "Cobrar hoy" + botón wa.me** que toca el tendero. No hay envío automático. | Sin push propio ni SMS; el canal real es el WhatsApp del tendero. |
| D7 | **Consentimiento**: casilla obligatoria en el alta (la base la exige) + confirmación del cliente al abrir su link + "Ya no quiero recordatorios". Si lo retira, se oculta WhatsApp para ese cliente. Aviso de privacidad en `/privacidad`. | Privacidad (datos de deuda) y reglas de WhatsApp; el texto del aviso es base y debe revisarlo alguien que conozca la LFPDPPP. |
| D8 | Cartoncito se describe como **venta de mercancía a crédito de la tienda**, nunca como préstamo. | "Préstamos no autorizados" es giro prohibido en las bases (sec. 7). |
| D9 | **Cobros desde $0.01.** | Pey acepta centavos y sirve para pruebas reales baratas. |
| D10 | Cada cobro tiene **folio consecutivo**: concepto CoDi `Tienda - Folio 000123` (máx. 40, sin acentos) y `numRef` = folio. | Un UUID o el id de Banxico no le dicen nada al cliente en su estado de cuenta. |

## Pagos con Pey

| # | Decisión | Por qué |
| --- | --- | --- |
| P1 | **Producción real** (`PEY_MODO=produccion`). "Simular pago" solo existe en `simulado` (desarrollo). | Pey no tiene sandbox y las bases (6.2/6.3) exigen cobros CoDi reales en ambiente productivo. |
| P2 | QR con `expiration` de **600 s**; "cancelar" solo marca `expirado`. | Pey no tiene endpoint de cancelación. |
| P3 | **Un abono por `transactionId`** (`movimientos.pey_transaccion_id` único); un QR puede recibir varios pagos. | Pey permite pagar un QR varias veces mientras no expire. |
| P4 | Webhook verificado con **Standard Webhooks** (HMAC-SHA256, `whsec_`); eventos `codi.qr.payment_received` y `codi.pn.payment_received`; los demás responden 200 y se ignoran. | Es el estándar que documenta Pey. |
| P5 | **Cobro al celular** (`POST /codi/pn`) además de QR, para la tienda y para el cliente. | Resuelve el cobro a distancia. |
| P6 | `consultar-cobro` pregunta a Pey los pagos como respaldo del webhook. | Si un aviso se pierde, el pago igual se registra. |
| P12 | **Cada tienda recibe en su cuenta** (10 dic): registra su CLABE en Ajustes, `cuenta-cobro` la da de alta en Pey (`POST /bank-account`) y al quedar `ACTIVE` sus cobros llevan `bankAccountId`. No guardamos la CLABE completa. **Sin cuenta activa se puede fiar pero no cobrar**: ni la tienda, ni el cliente desde su link, ni el cobro automático. La cuenta de pruebas queda solo para la tienda demo. El estado se revisa cada día (con los recordatorios), por webhook y a mano. | Las reglas prohíben concentrar pagos de terceros en una cuenta propia (Anexo C.2), y la tienda debe recibir su dinero sin intermediarios. |
| P11 | **Aviso de fiado** (10 dic): al anotar un fiado, al cliente con teléfono confirmado le llega monto, saldo y link; la nota solo si el tendero la marcó visible. Usa la tabla `recibos`. | El cliente se entera al momento y puede reclamar un error. Más mensajes suben el riesgo de bloqueo del número de WhatsApp. |
| P10 | **WhatsApp con OpenWA, SMS de respaldo** (10 dic): código, recordatorios y recibos salen por una pasarela propia de WhatsApp; si falla, por httpSMS. Misma lista `HTTPSMS_PERMITIDOS`. | El cliente lee más WhatsApp que SMS. No es oficial y WhatsApp puede bloquear el número: por eso chip dedicado y SMS de respaldo. La API de Meta exige plantillas aprobadas. |
| P9 | **Recibo por SMS** (9 dic): cuando un abono CoDi queda aplicado (webhook, consulta de respaldo o simular), sale un SMS con monto, folio, saldo y próxima fecha de pago, más el link. Uno por abono (`recibos.movimiento_id` único); httpSMS reporta entregado/fallido en `recibos`. Siempre activo, con consentimiento y `HTTPSMS_PERMITIDOS`. Nunca bloquea el pago. | Prueba compartida de que el pago se registró; es otra reacción al resultado del cobro (regla 6.2). Sin estado de cuenta completo por SMS: no cabe y el link ya lo tiene. |
| P8 | **Teléfono verificado por SMS** (9 dic): al dar de alta a un cliente le llega un SMS de bienvenida con un código de 6 dígitos (10 min, 5 intentos, 1 envío/min y 5/h); se lo dicta al tendero y queda `clientes.telefono_verificado_at`. Solo el servidor lo marca; cambiar el número lo quita. El **cobro automático solo sale a teléfonos verificados**; los SMS de recordatorio no lo exigen. Se guarda solo el hash del código. | Prueba de que el número es del cliente: ahí le llegan recordatorios y cobros CoDi, sin "no me llegó". Evita mandar solicitudes de cobro a un número equivocado. |
| P7 | **Cobro automático** (9 dic): en los recordatorios `dia` y `atraso`, si `tiendas.cobro_automatico` (por omisión sí), antes del SMS se manda un `/codi/pn` por `monto_vencido()` (lo esperado del periodo vencido menos lo abonado, nunca más que el saldo), con vigencia de 1 h (si Pey la rechaza, 10 min). No se encima a un cobro vigente. Mismo consentimiento y misma lista `HTTPSMS_PERMITIDOS` que los SMS. | Convierte el recordatorio en cobro: el cliente paga desde la notificación de su banco sin abrir el link. |

## Técnicas

| # | Decisión | Por qué |
| --- | --- | --- |
| T1 | **Front en JavaScript**, funciones en TypeScript (Deno). | Arranque rápido. Después el front se migró a TypeScript estricto. |
| T2 | **Permisos explícitos sobre tablas** (migración 10). | Los proyectos nuevos de Supabase ya no dan grants por omisión. |
| T3 | Página pública por **Edge Functions** y tiempo real por **broadcast** `cliente:<token>` (+ consulta cada 5 s). | `anon` no lee tablas y Realtime respeta RLS. |
| T4 | Demo con usuario fijo y **reset cada hora**; el front no ofrece cambiar credenciales al demo. | Varias personas comparten la tienda demo. |
| T5 | Contraseña del demo en **Vault** (`configurar_demo`). | No queda en el código. |
| T6 | Google Wallet: pase genérico firmado con cuenta de servicio (`wallet-pase`) y actualizado por REST en cada pago/fiado (`wallet-actualizar`). Sin credenciales, el botón no aparece. | Nunca mostrar un botón roto. |
| T7 | Ventanas únicas **DialogoFiar** y **DialogoCobrar** en el layout; desde la ficha van con el cliente, desde otras pantallas lo buscan. | Una sola forma de fiar y cobrar en toda la tienda. |
| T8 | **Directorio de misceláneas desde el DENUE de INEGI** (API oficial, clase 461110, Parras y CDMX), importado cada mes a `directorio_tiendas`, **separado de `tiendas`**: solo `service_role` lo lee directo, las RPC públicas nunca devuelven su teléfono, correo ni sitio, y no cuentan como tiendas registradas (el mapa las rotula "misceláneas identificadas · fuente INEGI DENUE"). Una tienda que se activa se liga a su ficha con `vincular_directorio`. | Raspar Google Maps viola sus términos: solo se puede guardar el `place_id`, no nombres, coordenadas ni teléfonos. El DENUE es dato público de INEGI con libre uso. Mezclarlo con `tiendas` inflaría las cifras y crearía cuentas que nadie pidió. |

## Diseño

| # | Decisión | Por qué |
| --- | --- | --- |
| UI1 | **Marca centralizada** en `src/config/marca.ts` (cero hex fuera de ese archivo); paletas intercambiables con `?paleta=nombre`. | El nombre y los colores se iban a decidir después. |
| UI2 | Paleta activa **noche**: índigo `#121037` 70 % · hielo `#DAEBF3` 20 % · terracota `#D07B47` 10 %; vencidos en frambuesa `#C42B4C`. | Contraste verificado (texto índigo sobre terracota, nunca terracota sobre hielo). |
| UI3 | **Diseño plano**: sin sombras ni degradados; cajas con borde fino. Tipografía **Archivo**. Sin estética de cuaderno. | Decisión de diseño. |
| UI4 | Landing estilo cartel, toda en índigo; Entrar/Registro en **pantalla dividida 70/30**; dashboard y ficha del cliente en **cuadrícula bento**. | Más información visible, menos scroll. |
| UI5 | Campos **estilo cartel** (`CampoMarca`): etiqueta chica, texto grande sobre línea, barra terracota al enfocar. Niveles como opciones visibles, no select. | Decisión de diseño. |
| UI6 | **Confeti + sonidos** (Web Audio, sin archivos) al cobrar, pagar, fiar y dar de alta; respetan "reducir movimiento". | Decisión de diseño. |
| UI8 | **Transiciones de Vue**: `pagina` entre pantallas (en la tienda solo el contenido), `lista` en `TransitionGroup` para deudores, cobrar hoy, vencidos y movimientos, y entrada escalonada de las tarjetas bento. Apagadas con "reducir movimiento". | Dan continuidad sin distraer. |
| UI9 | La pantalla principal se llama **Inicio** (no "Deudores" ni "Dashboard"). Sus tres acciones principales van juntas junto al total: **Cobrar con CoDi** (terracota, la más grande), **Anotar fiado** (índigo) y **Dar de alta** (hielo con borde terracota). "Salir" vive en el header. | "Inicio" evita tecnicismos (guía de marca). |
| UI7 | Todo en **español de México**. | Usuarios mexicanos; CoDi es mexicano. Solo README y descripción podrían traducirse si las bases lo piden. |
