// Importa misceláneas (SCIAN 461110, "Comercio al por menor en tiendas de abarrotes,
// ultramarinos y misceláneas") del DENUE de INEGI a public.directorio_tiendas.
// Contrato: docs/contratos.md § 10. Operación: docs/operacion.md.
//
// Uso:
//   DENUE_TOKEN=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/importar-denue.mjs --region todas
//   DENUE_TOKEN=... node scripts/importar-denue.mjs --region parras --dry-run
//
// Flags:
//   --region parras|cdmx|todas   (por omisión: todas)
//   --dry-run                    no escribe; imprime el conteo y 3 ejemplos (sin teléfono ni correo)
//   --municipio-parras 024       código INEGI de 3 dígitos de Parras, Coahuila (por omisión 024)
//
// Nunca imprime el token del DENUE ni la llave de servicio.
import { createClient } from "@supabase/supabase-js";

const BASE = "https://www.inegi.org.mx/app/api/denue/v1/consulta/";
const CLASE = "461110";
const POR_PAGINA = 1000;
const LOTE = 500;
const PAUSA_MS = 400;
const INTENTOS = 4;
const MAX_PAGINAS = 500; // tope de seguridad: 500 000 registros

// ---------------------------------------------------------------- argumentos
function leerArgs(argv) {
  const args = { region: "todas", dryRun: false, municipioParras: "024" };
  for (let i = 0; i < argv.length; i++) {
    const [clave, valorEnLinea] = argv[i].split("=", 2);
    const valor = () => valorEnLinea ?? argv[++i];
    if (clave === "--region") args.region = valor();
    else if (clave === "--dry-run") args.dryRun = true;
    else if (clave === "--municipio-parras") args.municipioParras = valor();
    else if (clave === "--help" || clave === "-h") args.ayuda = true;
    else throw new Error(`Opción desconocida: ${argv[i]}`);
  }
  if (!["parras", "cdmx", "todas"].includes(args.region)) {
    throw new Error(`--region debe ser parras, cdmx o todas (recibí "${args.region}").`);
  }
  if (!/^\d{3}$/.test(args.municipioParras ?? "")) {
    throw new Error("--municipio-parras debe ser un código de 3 dígitos, por ejemplo 024.");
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
  console.log("node scripts/importar-denue.mjs [--region parras|cdmx|todas] [--dry-run] [--municipio-parras 024]");
  process.exit(0);
}

const token = process.env.DENUE_TOKEN;
const url = process.env.SUPABASE_URL;
const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!token) {
  console.error("Falta DENUE_TOKEN (se obtiene gratis en https://www.inegi.org.mx/servicios/api_denue.html).");
  process.exit(1);
}
if (!args.dryRun && (!url || !llave)) {
  console.error("Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o usa --dry-run).");
  process.exit(1);
}

const db = args.dryRun ? null : createClient(url, llave, { auth: { persistSession: false, autoRefreshToken: false } });

const REGIONES = {
  parras: { region: "parras", entidad: "05", municipio: args.municipioParras, validar: "PARRAS" },
  cdmx: { region: "cdmx", entidad: "09", municipio: "0", validar: null },
};

// ---------------------------------------------------------------- utilidades
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Quita el token de cualquier texto antes de imprimirlo.
function seguro(texto) {
  return String(texto).split(token).join("***");
}

function normalizar(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();
}

function limpio(v) {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
}

async function conReintentos(nombre, fn) {
  let ultimo;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      if (intento < INTENTOS) {
        const espera = 1000 * 2 ** (intento - 1);
        console.warn(`  ${nombre}: falló el intento ${intento} (${seguro(e.message)}); reintento en ${espera / 1000} s`);
        await dormir(espera);
      }
    }
  }
  throw new Error(`${nombre}: ${seguro(ultimo?.message ?? ultimo)}`);
}

// ---------------------------------------------------------------- DENUE
async function pagina(entidad, municipio, ini, fin) {
  const ruta = [
    "BuscarAreaAct", entidad, municipio,
    "0", "0", "0", // localidad, ageb, manzana
    "0", "0", "0", // sector, subsector, rama
    CLASE, "0", // clase, nombre
    String(ini), String(fin), "0", token,
  ].join("/");
  return conReintentos(`DENUE ${entidad}/${municipio} ${ini}-${fin}`, async () => {
    const r = await fetch(BASE + ruta, { signal: AbortSignal.timeout(90_000), headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const texto = await r.text();
    if (texto.trim() === "") return [];
    let json;
    try {
      json = JSON.parse(texto);
    } catch {
      throw new Error("respuesta que no es JSON");
    }
    // Sin resultados, el DENUE responde un arreglo vacío o un mensaje de texto.
    return Array.isArray(json) ? json : [];
  });
}

function armarDireccion(d) {
  const numExt = limpio(d.Num_Exterior);
  const numInt = limpio(d.Num_Interior);
  const calle = [limpio(d.Tipo_vialidad), limpio(d.Calle), numExt && numExt !== "0" ? numExt : null]
    .filter(Boolean)
    .join(" ");
  const interior = numInt && numInt !== "0" ? `int. ${numInt}` : null;
  const cp = limpio(d.CP);
  return [calle || null, interior, limpio(d.Colonia), cp ? `C.P. ${cp}` : null].filter(Boolean).join(", ") || null;
}

function aFila(d, reg) {
  const lat = Number.parseFloat(d.Latitud);
  const lng = Number.parseFloat(d.Longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const id = limpio(d.Id);
  const nombre = limpio(d.Nombre) ?? limpio(d.Razon_social);
  if (!id || !nombre) return null;
  const clee = limpio(d.CLEE);
  // La CLEE empieza con entidad (2) + municipio (3).
  const municipio = clee && /^\d{5}/.test(clee) ? clee.slice(2, 5) : reg.municipio;
  return {
    fuente: "denue",
    denue_id: id,
    clee,
    nombre,
    razon_social: limpio(d.Razon_social),
    clase_actividad: limpio(d.Clase_actividad),
    clase_id: limpio(d.CLASE_ACTIVIDAD_ID) ?? CLASE,
    estrato: limpio(d.Estrato),
    direccion: armarDireccion(d),
    colonia: limpio(d.Colonia),
    cp: limpio(d.CP),
    ubicacion: limpio(d.Ubicacion),
    entidad: reg.entidad,
    municipio,
    region: reg.region,
    telefono: limpio(d.Telefono),
    correo: limpio(d.Correo_e),
    sitio: limpio(d.Sitio_internet),
    lat,
    lng,
    fecha_alta_denue: limpio(d.Fecha_Alta),
    actualizado_at: new Date().toISOString(),
  };
}

async function guardar(filas) {
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    await conReintentos(`upsert ${lote.length} filas`, async () => {
      const { error } = await db.from("directorio_tiendas").upsert(lote, { onConflict: "denue_id" });
      if (error) throw new Error(error.message);
    });
  }
}

// ---------------------------------------------------------------- importación
async function importar(reg) {
  console.log(`\n== ${reg.region}: entidad ${reg.entidad}, municipio ${reg.municipio}, clase ${CLASE}`);
  const vistos = new Set();
  const ejemplos = [];
  let leidos = 0;
  let sinCoordenadas = 0;
  let guardados = 0;

  for (let n = 0; n < MAX_PAGINAS; n++) {
    const ini = n * POR_PAGINA + 1;
    const fin = ini + POR_PAGINA - 1;
    const datos = await pagina(reg.entidad, reg.municipio, ini, fin);
    if (datos.length === 0) {
      if (n === 0 && reg.validar) {
        throw new Error(
          `El DENUE no devolvió misceláneas para la entidad ${reg.entidad}, municipio ${reg.municipio}. ` +
            `Revisa el código de Parras en el Marco Geoestadístico de INEGI y córrelo con --municipio-parras <código>.`,
        );
      }
      break;
    }

    // Parras: antes de escribir nada, confirma que el código de municipio sí es Parras.
    if (n === 0 && reg.validar) {
      const ajenas = datos.filter((d) => !normalizar(d.Ubicacion).includes(reg.validar));
      if (ajenas.length > 0) {
        throw new Error(
          `El municipio ${reg.municipio} de la entidad ${reg.entidad} no parece ser Parras ` +
            `(ejemplo de Ubicacion: "${limpio(ajenas[0].Ubicacion)}"). ` +
            `Busca el código de 3 dígitos de Parras en el Marco Geoestadístico de INEGI y córrelo con --municipio-parras <código>.`,
        );
      }
    }

    leidos += datos.length;
    const filas = [];
    for (const d of datos) {
      const fila = aFila(d, reg);
      if (!fila) {
        sinCoordenadas++;
        continue;
      }
      if (vistos.has(fila.denue_id)) continue;
      vistos.add(fila.denue_id);
      filas.push(fila);
      if (ejemplos.length < 3) ejemplos.push(fila);
    }

    if (!args.dryRun && filas.length) {
      await guardar(filas);
      guardados += filas.length;
    }
    console.log(`  registros ${ini}-${fin}: ${datos.length} leídos, ${filas.length} válidos`);
    await dormir(PAUSA_MS);
  }

  console.log(`  total: ${leidos} leídos, ${vistos.size} únicos con coordenadas, ${sinCoordenadas} descartados`);
  if (args.dryRun) {
    console.log("  ejemplos (sin teléfono, correo ni sitio):");
    for (const e of ejemplos) {
      const { telefono, correo, sitio, ...publico } = e;
      console.log("  " + JSON.stringify({
        denue_id: publico.denue_id, nombre: publico.nombre, direccion: publico.direccion,
        ubicacion: publico.ubicacion, municipio: publico.municipio, lat: publico.lat, lng: publico.lng,
      }));
    }
  } else {
    console.log(`  guardados (upsert por denue_id): ${guardados}`);
  }
  return vistos.size;
}

const elegidas = args.region === "todas" ? ["parras", "cdmx"] : [args.region];
try {
  let total = 0;
  for (const r of elegidas) total += await importar(REGIONES[r]);
  console.log(`\nListo${args.dryRun ? " (dry run, no se escribió nada)" : ""}: ${total} misceláneas.`);
} catch (e) {
  console.error(`\nError: ${seguro(e.message)}`);
  process.exit(1);
}
