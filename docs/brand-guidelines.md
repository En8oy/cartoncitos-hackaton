# Guía de marca — Cartoncito

> Versión 1.0 · 6 de diciembre de 2026 · Hackatón México 2026 de Pey
> El nombre "Cartoncito" es provisional. En el código, nombre, colores, tipografía y textos de marca viven **solo** en `src/config/marca.ts`; esta guía explica cómo usarlos. Si hay diferencia, manda `marca.ts`.

## Referencia rápida

| Elemento | Valor |
| --- | --- |
| Nombre | **cartoncito.** (minúsculas, punto en terracota) |
| Promesa | El fiado de siempre, cobrado con CoDi. |
| Paleta activa | `noche`: índigo 70 % · hielo 20 % · terracota 10 % |
| Tipografía | Archivo (títulos 800–900, texto 400–700) |
| Voz | Clara, cercana, de barrio, sin tecnicismos |
| Idioma | Español de México |

---

## 1. Qué es y para quién

Cartoncito digitaliza el fiado de las tiendas de abarrotes: el tendero anota lo que fía, el cliente ve su saldo en un link y abona con CoDi desde su banco.

| Público | Qué necesita oír |
| --- | --- |
| **Tendero** (usa la app) | Que sabe quién le debe, cuánto, y que cobra sin perseguir a nadie. |
| **Cliente** (abre su link) | Que su cuenta es clara, que paga desde su banco y que él decide si recibe recordatorios. |

## 2. Mensajes

**Promesa:** El fiado de siempre, cobrado con CoDi.

**Titular de portada:** "Fiado claro, cobro con CoDi."

**Pilares** (en este orden de importancia):

1. **Sabes quién te debe.** Saldos, niveles y días de atraso en una sola pantalla.
2. **Cobras sin efectivo.** Un QR de CoDi y el saldo baja solo, en las dos pantallas.
3. **Tu cliente no instala nada.** Su link personal le muestra saldo y movimientos.
4. **Cuentas claras y con permiso.** El cliente acepta sus recordatorios y puede retirarlos.

**Frase de 10 segundos (pitch):** "Cartoncito es el cuaderno del fiado, pero tu cliente paga con CoDi desde su banco y el saldo baja solo."

## 3. Voz y tono

Somos **la tiendita de la esquina que ya se modernizó**: confiables con el dinero, cercanos con la gente.

| Somos | No somos |
| --- | --- |
| Claros: "Le quedan $135.00" | Técnicos: "Límite de crédito disponible" |
| Cercanos: "¿A quién le fías?" | Fríos: "Seleccione un cliente" |
| Directos: "Pasa el límite." | Regañones: "Error: operación no permitida" |
| Respetuosos con la deuda: "Debe", "Vas 9 días atrasado" | Cobradores agresivos: "Moroso", "Deudor incumplido" |

**Reglas de escritura**

- Español de México, de tú, frases cortas. Verbos de acción en botones: *Anotar fiado*, *Cobrar con CoDi*, *Mostrar QR*.
- Montos siempre con signo y dos decimales: **$1,250.00**. Por dentro, todo en centavos.
- Palabras de la casa: *fiado*, *abono*, *saldo*, *cobrar hoy*, *vencido*, *cartoncito*. Evitar: *crédito*, *préstamo*, *cuenta por cobrar*, *usuario*.
- Cada error dice qué pasó y qué hacer: "No se pudo generar el cobro, intenta de nuevo."
- Nunca prometer lo que no existe (precios, "gratis", funciones no construidas).

**Tono según el momento**

| Momento | Tono | Ejemplo |
| --- | --- | --- |
| Fiado anotado / pago recibido | Celebra breve | "¡Pago recibido! Ahora debe $750.00" |
| Límite o vencido | Firme y sin culpa | "Pasa el límite. Le quedan $135.00 disponibles." |
| Recordatorio al cliente | Amable | "Hoy toca tu abono; tu saldo es de $680.00." |
| Privacidad y permisos | Transparente | "Tú decides si recibes recordatorios." |

## 4. Color

Proporción **70 / 20 / 10**: el índigo domina la marca (portada, barras, títulos), el hielo es el fondo de las tarjetas y el terracota se reserva para la acción.

| Rol (`marca.ts`) | Nombre | Hex | Uso |
| --- | --- | --- | --- |
| `primario` / `portada` | Índigo | `#121037` | Portada, barra, títulos, saldos, avatares |
| `acento`-hielo (`primarioTexto`, `portadaTexto`, `caja`) | Hielo | `#DAEBF3` | Tarjetas, texto sobre índigo, panel de formularios |
| `secundario` | Terracota | `#D07B47` | Botón principal, contornos, resaltados, barra de foco |
| `acento` | Durazno | `#F6D9C4` | Etiqueta "Paga hoy" y avisos suaves |
| `fondo` | Hielo claro | `#F4F9FC` | Fondo de la app |
| `tarjeta` | Blanco | `#FFFFFF` | Campos y cartoncito del cliente |
| `exito` | Verde | `#2F8F6B` | Abonos, pagos recibidos |
| `error` | Frambuesa | `#C42B4C` | Vencidos y errores (distinto del terracota) |
| `alerta` | Ámbar | `#B7791F` | Advertencias |

**Contraste verificado**

| Combinación | Contraste | Uso permitido |
| --- | --- | --- |
| Hielo sobre índigo | 14.8 : 1 | Todo |
| Terracota sobre índigo | 5.7 : 1 | Texto y bordes |
| Índigo sobre terracota | 5.7 : 1 | Texto de botones terracota |
| Blanco sobre terracota | 3.2 : 1 | ✗ No usar |
| Terracota sobre hielo | 2.6 : 1 | ✗ Nunca como texto; solo relleno o borde |

**Reglas:** diseño plano, sin sombras ni degradados; las cajas se separan con borde fino. El rojo es solo para lo vencido; cobrar nunca es rojo. WhatsApp conserva su verde. Hay otras paletas en `marca.ts` (`lima`, `cobalto`, `tomate`, `azul`) para comparar con `?paleta=nombre`.

## 5. Tipografía

Una sola familia: **Archivo** (Google Fonts).

| Elemento | Peso | Tamaño escritorio / celular | Detalle |
| --- | --- | --- | --- |
| Título cartel (`.titulo-cartel`) | 900 | 96 / 60 px | Interletrado −0.045 em, interlínea 0.95 |
| Montos grandes | 900 | 96 / 60 px | Números tabulares (`.monto`) |
| H2 / títulos de tarjeta | 800 | 30 / 24 px | Interletrado −0.02 em |
| Etiquetas | 800 | 12 px | MAYÚSCULAS, interletrado 0.15 em, cuadrito terracota |
| Texto | 400–600 | 16–18 px | Interlínea 1.5 |

## 6. Forma y componentes

- **Marca escrita:** `cartoncito.` en minúsculas, peso 900, punto terracota. Favicon: cuadro índigo con círculo hielo y punto terracota.
- **Botones:** píldora. Principal = terracota con texto índigo. Secundario = contorno terracota.
- **Campos:** sin caja; etiqueta chica en mayúsculas, texto grande sobre una línea, barra terracota que cruza al enfocar (`CampoMarca`).
- **Tarjetas:** esquinas de 24 px, hielo, borde fino; dashboards en cuadrícula bento de 12 columnas.
- **Pantallas de cuenta:** divididas 70 % índigo con texto · 30 % panel hielo con formulario.
- **Acciones globales:** "Cobrar con CoDi" y "Anotar fiado" abren la misma ventana en toda la tienda.

## 7. Lista de revisión antes de publicar

- [ ] Nombre, colores y fuentes salen de `marca.ts` (cero hex fuera de ese archivo).
- [ ] Botón principal en terracota con texto índigo; nada de texto terracota sobre hielo.
- [ ] Sin sombras ni degradados.
- [ ] Montos con dos decimales y signo de pesos.
- [ ] Textos en español de México, de tú, sin tecnicismos.
- [ ] Rojo solo para vencidos y errores.
- [ ] Ninguna promesa de precio ni de función que no exista.
