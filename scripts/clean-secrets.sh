#!/usr/bin/env bash
# Sucht in den Secrets des Rezept-Dienstes den eigentlichen Wert heraus (ohne Leerzeichen, Zeilenumbrüche,
# Beschriftungen) und gibt ihn maskiert an die folgenden Schritte weiter. Ohne Cloudflare-Token: nichts tun.
set -euo pipefail
out="${GITHUB_ENV:-/dev/stdout}"
words() { printf '%s' "$1" | tr -d '\r' | tr ' \t' '\n\n' | sed '/^$/d'; }
pick() { # rohwert, muster -> genau ein passender Wert, sonst Fehler
  local hits n
  hits=$(words "$1" | grep -E "$2" || true)
  n=$(printf '%s' "$hits" | grep -c . || true)
  [ "$n" = 1 ] || return 1
  printf '%s\n' "$hits"
}
bad() { echo "::error title=Secret $1::$1 sieht nicht richtig aus ($2). Bitte unter Settings → Secrets and variables → Actions neu eintragen: nur den Wert, in einer Zeile."; exit 1; }
if [ -z "${RAW_CF_TOKEN//[[:space:]]/}" ]; then echo "Kein CLOUDFLARE_API_TOKEN, Veröffentlichen wird übersprungen."; exit 0; fi
for v in RAW_CF_ACCOUNT RAW_ANTHROPIC RAW_APP_KEY; do
  if [ -z "${!v//[[:space:]]/}" ]; then echo "::error::Secret ${v#RAW_} fehlt."; exit 1; fi
done
tok=$(pick "$RAW_CF_TOKEN" '^[A-Za-z0-9_-]{30,}$') || bad CLOUDFLARE_API_TOKEN 'erwartet wird der API-Token von Cloudflare'
acc=$(pick "$RAW_CF_ACCOUNT" '^[0-9a-fA-F]{32}$') || bad CLOUDFLARE_ACCOUNT_ID 'erwartet wird die 32-stellige Account-ID'
ant=$(pick "$RAW_ANTHROPIC" '^sk-ant-[A-Za-z0-9_-]+$') || bad ANTHROPIC_API_KEY 'erwartet wird ein Schlüssel, der mit sk-ant- beginnt'
for x in "$tok" "$acc" "$ant"; do echo "::add-mask::$x"; done
app=$(printf '%s' "$RAW_APP_KEY" | tr -d '\r\n' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
echo "::add-mask::$app"
{
  echo "CLOUDFLARE_API_TOKEN=$tok"
  echo "CLOUDFLARE_ACCOUNT_ID=$acc"
  echo "ANTHROPIC_API_KEY=$ant"
  echo "APP_KEY=$app"
} >> "$out"
echo "Secrets geprüft."
