#!/usr/bin/env bash
# Conecta Cartoncitos con OpenWA: elige la sesión, registra el webhook y guarda los secretos
# en Supabase. La API key se escribe oculta y no queda en el historial ni en un archivo.
# Uso: bash scripts/configurar-openwa.sh https://wa.ejemplo.com
set -euo pipefail
cd "$(dirname "$0")/.."
trap 'echo "Se detuvo en la línea $LINENO: no terminó de configurarse." >&2' ERR
URL="${1:?Uso: bash scripts/configurar-openwa.sh https://wa.ejemplo.com}"; URL="${URL%/}"
WEBHOOK="https://snbtonlzqopxhnxijrda.supabase.co/functions/v1/webhook-openwa"

read -rsp "API key de OpenWA (rol operator): " KEY; echo
api() { curl -fsS -m 20 -H @<(printf 'X-API-Key: %s\n' "$KEY") -H 'Content-Type: application/json' "$@"; }

echo "Sesiones:"
api "$URL/api/sessions" | node -e '
  const l = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (!l.length) { console.error("  Esa key no ve ninguna sesión."); process.exit(1) }
  for (const s of l) console.log(`  ${s.id}  ${s.name}  ${s.status}`)'
read -rp "Id de la sesión (el UUID): " SESION
[[ "$SESION" =~ ^[A-Za-z0-9-]+$ ]] || { echo "Id inválido."; exit 1; }

echo "Números que pueden recibir mensajes, con +52 y separados por comas (p. ej. +525512345678)."
read -rp "Números (vacío = no cambiar la lista): " NUMEROS
NUMEROS="${NUMEROS// /}"
if [[ -n "$NUMEROS" && ! "$NUMEROS" =~ ^\+[1-9][0-9]{7,14}(,\+[1-9][0-9]{7,14})*$ ]]; then
  echo "Formato inválido: usa +52 y 10 dígitos, sin espacios."; exit 1
fi

if api "$URL/api/sessions/$SESION/webhooks" | grep -qF "$WEBHOOK"; then
  echo "Ya hay un webhook hacia Cartoncitos. Bórralo en el panel de OpenWA y vuelve a correr esto."; exit 1
fi

SECRETO="$(openssl rand -hex 32)"
TMP="$(mktemp)"; chmod 600 "$TMP"; trap 'rm -f "$TMP"' EXIT
printf 'OPENWA_URL=%s\nOPENWA_SESSION=%s\nOPENWA_API_KEY=%s\nOPENWA_WEBHOOK_SECRET=%s\n' "$URL" "$SESION" "$KEY" "$SECRETO" > "$TMP"
[[ -z "$NUMEROS" ]] || printf 'HTTPSMS_PERMITIDOS=%s\n' "$NUMEROS" >> "$TMP"
echo "Guardando secretos en Supabase…"
if ! SALIDA="$(npx supabase@latest secrets set --env-file "$TMP" 2>&1)"; then
  echo "$SALIDA"; echo "No se guardaron los secretos. Si pide sesión: npx supabase@latest login"; exit 1
fi
LISTA="$(npx supabase@latest secrets list 2>&1 || true)"
for s in OPENWA_URL OPENWA_SESSION OPENWA_API_KEY OPENWA_WEBHOOK_SECRET; do
  [[ "$LISTA" == *"$s"* ]] || { echo "$SALIDA"; echo "Supabase no muestra $s: no se guardó."; exit 1; }
done
echo "Secretos guardados en Supabase."

printf '{"url":"%s","events":["message.ack","message.failed","message.received"],"secret":"%s"}' "$WEBHOOK" "$SECRETO" \
  | api -X POST --data-binary @- "$URL/api/sessions/$SESION/webhooks" >/dev/null
echo "Webhook registrado. Listo."
