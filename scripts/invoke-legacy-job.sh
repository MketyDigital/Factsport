#!/usr/bin/env bash
# Legacy Prediction dependencies must keep running when public Media moves.
# Only reviewed Factsport-owned origins are allowed. No redirects with CRON_KEY.
set -euo pipefail
umask 077
case "${1:-}" in
  matchmaker) path=/api/matchmaker ;;
  monthly-audit) path=/api/admin/run-audit ;;
  *) echo 'Unknown legacy task.' >&2; exit 1 ;;
esac
origin=https://factsport.com
if [[ "${FACTSPORT_LEGACY_PUBLIC_MEDIA_PAUSED:-}" == true ]]; then
  case "${FACTSPORT_LEGACY_API_ORIGIN:-}" in
    https://predict.factsport.com|https://factsport.pages.dev) origin="$FACTSPORT_LEGACY_API_ORIGIN" ;;
    *) echo 'STOP: configure the verified alternate legacy origin before Media handover.' >&2; exit 1 ;;
  esac
fi
test -n "${CRON_KEY:-}" || { echo 'STOP: legacy cron credential missing.' >&2; exit 1; }
body="$(mktemp)"
trap 'rm -f "$body"' EXIT
# Never send the secret until the alternate host proves its legacy auth boundary.
if [[ "$origin" != https://factsport.com ]]; then
  code="$(curl -sS --max-time 20 --proto '=https' -o "$body" -w '%{http_code}' "$origin$path")"
  [[ "$code" == 401 ]] && jq -e '.error=="Unauthorized"' "$body" >/dev/null || {
    echo 'STOP: alternate legacy endpoint not verified; no credential sent.' >&2; exit 1;
  }
fi
code="$(curl -sS --max-time 240 --proto '=https' --get --data-urlencode "key=$CRON_KEY" --data-urlencode "t=$(date +%s)" -o "$body" -w '%{http_code}' "$origin$path")"
[[ "$code" == 200 ]] && jq -e '.success==true' "$body" >/dev/null || {
  echo "STOP: legacy task did not return success (HTTP $code); response withheld." >&2; exit 1;
}
echo "Legacy $1 completed on $origin."
