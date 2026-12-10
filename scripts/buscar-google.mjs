// Busca misceláneas y tiendas de abarrotes en Google Maps (Places API New, Text Search)
// dentro de Parras y la CDMX y guarda SOLO su place_id en public.tiendas_google.
// Contrato: docs/contratos.md § 11. Operación: docs/operacion.md § 10.
//
// Por qué solo el id: los términos de Google Maps Platform no permiten guardar el
// contenido de Places (nombre, dirección, coordenadas...). El place_id sí se puede
// guardar sin límite; el nombre y la dirección se piden en vivo cuando alguien abre
// el mapa o reclama su tienda. Por eso la búsqueda pide solo el campo places.id
// (máscara de campos "IDs Only").
//
// Uso:
//   GOOGLE_MAPS_SERVER_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/buscar-google.mjs --region todas
//   GOOGLE_MAPS_SERVER_KEY=... node scripts/buscar-google.mjs --region parras --dry-run
//
// Flags:
//   --region parras|cdmx|todas   (por omisión: todas)
//   --dry-run                    no escribe; imprime cuántas encontró y cuántas solicitudes hizo
//   --max-solicitudes 3000       tope de llamadas a Google por corrida (protege la factura)
//
// Nunca imprime la llave de Google ni la de servicio.
import { createClient } from "@supabase/supabase-js";

const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
const CONSULTAS = ["miscelánea", "tienda de abarrotes"];
const POR_PAGINA = 20; // Text Search entrega hasta 3 páginas de 20 (60) por consulta
const TOPE_CONSULTA = 60;
const LADO_INICIAL = 0.03; // grados (~3 km): cuadros de búsqueda
const LADO_MINIMO = 0.004; // si un cuadro llena las 60, se parte en 4 hasta este tamaño
const LOTE = 500;
const PAUSA_MS = 120;
const INTENTOS = 4;

// Rectángulos de búsqueda (sur, oeste, norte, este).
const REGIONES = {
  parras: { sur: 25.38, oeste: -102.26, norte: 25.5, este: -102.1 },
  cdmx: { sur: 19.13, oeste: -99.37, norte: 19.59, este: -98.94 },
};

// ---------------------------------------------------------------- argumentos
function leerArgs(argv) {
  const args = { region: "todas", dryRun: false, maxSolicitudes: 3000 };
  for (let i = 0; i < argv.length; i++) {
    const [clave, valorEnLinea] = argv[i].split("=", 2);
    const valor = () => valorEnLinea ?? argv[++i];
    if (clave === "--region") args.region = valor();
    else if (clave === "--dry-run") args.dryRun = true;
    else if (clave === "--max-solicitudes") args.maxSolicitudes = Number(valor());
    else if (clave === "--help" || clave === "-h") args.ayuda = true;
    else throw new Error(`Opción desconocida: ${argv[i]}`);
  }
  if (!["parras", "cdmx", "todas"].includes(args.region)) {
    throw new Error(`--region debe ser parras, cdmx o todas (recibí "${args.region}").`);
  }
  if (!Number.isInteger(args.maxSolicitudes) || args.maxSolicitudes < 1) {
    throw new Error("--max-solicitudes debe ser un entero positivo.");
  }
  return args;
}

let args;
try {
  args = leerArgs(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
if (args.ayuda) {
  console.log("node scripts/buscar-google.mjs [--region parras|cdmx|todas] [--dry-run] [--max-solicitudes 3000]");
  process.exit(0);
}

const llaveGoogle = process.env.GOOGLE_MAPS_SERVER_KEY;
const url = process.env.SUPABASE_URL;
const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!llaveGoogle) {
  console.error("Falta GOOGLE_MAPS_SERVER_KEY (llave de servidor con Places API (New) habilitada).");
  process.exit(1);
}
if (!args.dryRun && (!url || !llave)) {
  console.error("Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o usa --dry-run).");
  process.exit(1);
}

const db = args.dryRun ? null : createClient(url, llave, { auth: { persistSession: false, autoRefreshToken: false } });

// ---------------------------------------------------------------- Google
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let solicitudes = 0;

class TopeAlcanzado extends Error {}

async function pedirPagina(consulta, cuadro, pageToken) {
  if (solicitudes >= args.maxSolicitudes) throw new TopeAlcanzado();
  const cuerpo = {
    textQuery: consulta,
    languageCode: "es",
    regionCode: "MX",
    pageSize: POR_PAGINA,
    locationRestriction: {
      rectangle: {
        low: { latitude: cuadro.sur, longitude: cuadro.oeste },
        high: { latitude: cuadro.norte, longitude: cuadro.este },
      },
    },
  };
  if (pageToken) cuerpo.pageToken = pageToken;

  for (let intento = 1; ; intento++) {
    solicitudes++;
    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": llaveGoogle,
          // Solo ids: es lo único que se puede guardar.
          "X-Goog-FieldMask": "places.id,nextPageToken",
        },
        body: JSON.stringify(cuerpo),
      });
    } catch (e) {
      if (intento >= INTENTOS) throw e;
      await dormir(1000 * 2 ** intento);
      continue;
    }
    if (res.ok) return res.json();
    const texto = await res.text();
    const reintentable = res.status === 429 || res.status >= 500;
    if (!reintentable || intento >= INTENTOS) {
      throw new Error(`Google respondió ${res.status}: ${texto.slice(0, 300)}`);
    }
    await dormir(1000 * 2 ** intento);
  }
}

/** Todas las páginas de una consulta en un cuadro. */
async function buscarCuadro(consulta, cuadro) {
  const ids = [];
  let token;
  do {
    const datos = await pedirPagina(consulta, cuadro, token);
    for (const p of datos.places ?? []) if (p.id) ids.push(p.id);
    token = datos.nextPageToken;
    await dormir(PAUSA_MS);
  } while (token);
  return ids;
}

function partirEnCuadros(r, lado) {
  const cuadros = [];
  for (let sur = r.sur; sur < r.norte; sur += lado) {
    for (let oeste = r.oeste; oeste < r.este; oeste += lado) {
      cuadros.push({ sur, oeste, norte: Math.min(sur + lado, r.norte), este: Math.min(oeste + lado, r.este) });
    }
  }
  return cuadros;
}

/** Busca en el cuadro; si Google llenó el tope de 60, lo parte en 4 para no perder tiendas. */
async function barrer(consulta, cuadro, encontrados) {
  const ids = await buscarCuadro(consulta, cuadro);
  for (const id of ids) encontrados.add(id);
  const lado = cuadro.norte - cuadro.sur;
  if (ids.length >= TOPE_CONSULTA && lado / 2 >= LADO_MINIMO) {
    const mitad = lado / 2;
    for (const sub of partirEnCuadros(cuadro, mitad)) await barrer(consulta, sub, encontrados);
  }
}

// ---------------------------------------------------------------- guardar
async function guardar(region, ids) {
  const ahora = new Date().toISOString();
  const filas = [...ids].map((place_id) => ({ place_id, region, vista_at: ahora }));
  for (let i = 0; i < filas.length; i += LOTE) {
    // Upsert solo con place_id, region y vista_at: no toca tienda_id ni encontrada_at.
    const { error } = await db.from("tiendas_google").upsert(filas.slice(i, i + LOTE), { onConflict: "place_id" });
    if (error) throw new Error(`No se pudo guardar en tiendas_google: ${error.message}`);
  }
}

// ---------------------------------------------------------------- principal
const elegidas = args.region === "todas" ? ["parras", "cdmx"] : [args.region];
let total = 0;
let topado = false;

for (const region of elegidas) {
  const encontrados = new Set();
  const cuadros = partirEnCuadros(REGIONES[region], LADO_INICIAL);
  console.log(`[${region}] ${cuadros.length} cuadros × ${CONSULTAS.length} búsquedas`);
  try {
    for (const consulta of CONSULTAS) {
      for (const cuadro of cuadros) await barrer(consulta, cuadro, encontrados);
    }
  } catch (e) {
    if (!(e instanceof TopeAlcanzado)) throw e;
    topado = true;
    console.warn(`[${region}] se alcanzó --max-solicitudes (${args.maxSolicitudes}); se guarda lo encontrado.`);
  }
  console.log(`[${region}] ${encontrados.size} negocios encontrados`);
  total += encontrados.size;
  if (!args.dryRun && encontrados.size) await guardar(region, encontrados);
  if (topado) break;
}

console.log(`Listo: ${total} negocios, ${solicitudes} solicitudes a Google${args.dryRun ? " (sin escribir)" : ""}.`);
if (topado) process.exitCode = 2;
