// Crea (si no existe) el usuario demo, su tienda es_demo y siembra los datos.
//
// Uso:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/crear-demo.mjs
// Opcional: DEMO_EMAIL, DEMO_PASSWORD (las credenciales que se le dan al jurado).
// Si @supabase/supabase-js no está instalado:
//   npx -y -p @supabase/supabase-js node scripts/crear-demo.mjs
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.DEMO_EMAIL || "demo@vinery.dev";
const password = process.env.DEMO_PASSWORD || "demo-cartoncito-2026";

if (!url || !llave) {
  console.error("Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const db = createClient(url, llave, { auth: { persistSession: false, autoRefreshToken: false } });

async function buscarUsuario() {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

let usuario = await buscarUsuario();
if (!usuario) {
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  usuario = data.user;
  console.log("Usuario demo creado:", email);
} else {
  const { error } = await db.auth.admin.updateUserById(usuario.id, { password, email_confirm: true });
  if (error) throw error;
  console.log("Usuario demo ya existía:", email);
}

const { data: tienda, error: eTienda } = await db
  .from("tiendas").select("id, es_demo").eq("user_id", usuario.id).maybeSingle();
if (eTienda) throw eTienda;

if (!tienda) {
  const { error } = await db.from("tiendas")
    .insert({ user_id: usuario.id, nombre: "Abarrotes La Esquina", origen: "manual", es_demo: true });
  if (error) throw error;
  console.log("Tienda demo creada.");
} else if (!tienda.es_demo) {
  const { error } = await db.from("tiendas").update({ es_demo: true }).eq("id", tienda.id);
  if (error) throw error;
  console.log("Tienda marcada como demo.");
}

// La contraseña queda en Vault para que reset_demo_interno() la restablezca cada hora.
{
  const { error } = await db.rpc("configurar_demo", { p_password: password });
  if (error) throw error;
}

const { error: eReset } = await db.rpc("reset_demo_interno");
if (eReset) throw eReset;
console.log("Datos demo sembrados. Listo.");
