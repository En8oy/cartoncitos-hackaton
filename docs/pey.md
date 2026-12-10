# Pey: lo aprendido de la API

Fuentes: https://docs.pey.mx (OpenAPI versión 2026-10-20, `https://docs.pey.mx/openapi.json`), https://hackatonmexico.com/reglas y https://pey.build. Leído el 6 de diciembre de 2026.

## Respuestas a las incógnitas

| Pregunta | Respuesta | Fuente |
| --- | --- | --- |
| ¿Entorno de pruebas para simular un pago? | **No.** Pruebas "Próximamente". Se prueba **en producción con montos pequeños** ($0.01 MXN). No hay endpoint de simulación. | docs.pey.mx (home) |
| ¿Cómo se crea un cobro? | `POST https://api.pey.mx/codi/qr` con `amount` (MXN, requerido), `concept` (≤40), `expiration` (s; 0 = sin expiración; si se pone, mínimo 360), `numRef` (1–7 dígitos), `generateImage`, `bankAccountId`, `metadata`. Responde **201** `{ id (IDC Banxico), qrString, qrImage? }`. | /docs/api/create-qr |
| ¿Cobro a distancia por teléfono? | **Sí.** `POST https://api.pey.mx/codi/pn` con `amount` (>0, ≤1,000,000), `phoneNumber` (10 dígitos), `concept`, `expiration` (≥360, default 360), `numRef`, `metadata`. Responde **200** `{ transactionId (ULID), codiId }`. | /docs/api/create-push-notification |
| ¿Webhook? ¿Firma? | **Sí.** Uno por API key, se registra en el portal. Firma **Standard Webhooks** (headers `webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<firma>`; HMAC-SHA256 sobre `id.timestamp.body`; secreto `whsec_…`). Eventos: `codi.qr.payment_received`, `codi.pn.payment_received`, `payment_link.status_updated`, `bank.account.updated`. | /docs/webhooks/* |
| ¿Consulta de estado? | `GET /transaction/codi/qr/{id}` lista los pagos de un QR (status `PENDING`/`PAID`). `GET /transaction/{id}` para una transacción (push). | OpenAPI |
| ¿Los cobros expiran? | QR: por defecto **no**; si se define, mínimo 6 min. Push: 6 min por defecto. **Un QR se puede pagar más de una vez mientras no expire.** | /docs/api/create-qr |
| ¿Se puede cancelar un cobro? | **No hay endpoint de cancelación.** | OpenAPI |
| ¿Montos mínimos y máximos? | QR: `amount ≥ 0` (0 = el pagador escribe el monto). Push: hasta $1,000,000. | OpenAPI |
| ¿A qué cuenta llega el dinero? | A la cuenta CoDi ligada a la API key, o a `bankAccountId` (cuentas registradas por API, `POST /bank-account`). Permite **varias cuentas, una por tienda**. Registrar una CLABE con Banxico tarda **5 días hábiles**. Hay una CLABE de pruebas activa de inmediato: `012180015826225713` (el dinero enviado no se devuelve). | /docs/tutorials, OpenAPI |
| ¿Límites de uso? | No hay cifras; un `429 CALL_LIMIT_REACHED` al pasarse. | OpenAPI |
| ¿Comisión? | "Por el momento, la API no tiene costo." CoDi: 0 % de comisión por transacción. | docs.pey.mx, hackatonmexico.com |
| ¿Qué piden las bases? | Reglas en hackatonmexico.com/reglas. | /reglas |

Autenticación: `Authorization: Bearer <api-key>`. Las llaves se crean en https://portal.pey.mx/developers ligadas a una cuenta de pago CoDi.

## Reglas del hackatón que afectan el código

- **6.2:** hay que generar al menos un Mensaje de Cobro CoDi (QR, push o link) y **reaccionar a su resultado**. "Una integración decorativa, simulada o solo prometida no cumple."
- **6.3:** debe funcionar en el **ambiente productivo**. Cobrar dinero real exige persona moral o física con actividad empresarial y CLABE propia (8.2).
- **7:** giros prohibidos incluyen "préstamos no autorizados". Cartoncito es **venta de mercancía a crédito de la tienda**, no préstamo de dinero: así se describe siempre.

## Qué cambia en Cartoncito

| Decisión del spec | Ahora |
| --- | --- |
| "Simular pago" en sandbox | No existe sandbox. En producción **se oculta**; el demo usa pagos reales de centavos. El modo `simulado` queda solo para desarrollo local. |
| Cancelar cobro en Pey | No se puede: se marca `expirado` en Cartoncito y el QR se crea con `expiration` de 600 s para que muera solo. |
| Un QR = un pago | Un QR puede recibir varios pagos: cada `transactionId` se registra como su propio abono (idempotencia por `transactionId`, no por cobro). |
| Cobro a distancia | Se usa `POST /codi/pn` al teléfono del cliente desde su página. |
| Una cuenta receptora | Se puede tener una `bankAccountId` por tienda. Para el demo, una sola cuenta. |
