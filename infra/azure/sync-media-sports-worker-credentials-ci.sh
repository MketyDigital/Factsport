#!/usr/bin/env bash
# GitHub Actions only: no Azure authentication, application deploy or Cron modification.
set -euo pipefail
set +x
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == refs/heads/refactor/factsport-v2 && "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ]] || { echo 'Refusing non-dispatch or non-V2 execution'; exit 1; }
[[ "${RECOVERY_ID:-}" =~ ^[A-F0-9]{24}$ && "${RECOVERY_MODE:-}" =~ ^(preflight|rotate)$ ]] || { echo 'Invalid recovery mode or identifier'; exit 1; }
[[ "${CLOUDFLARE_ACCOUNT_ID:-}" =~ ^[a-fA-F0-9]{32}$ && -n "${CLOUDFLARE_API_TOKEN:-}" ]] || { echo 'Existing Cloudflare repository credentials unavailable'; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail() { echo "ERROR: $*" >&2; exit 1; }
printf 'header = "Authorization: Bearer %s"\n' "$CLOUDFLARE_API_TOKEN" > "$TMP/cf.curl"
unset CLOUDFLARE_API_TOKEN
CF="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
cf_get() {
  curl -fsS --max-time 30 --config "$TMP/cf.curl" "$CF/$1" > "$TMP/cf.json" || fail "Cloudflare read failed: $1"
  jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Cloudflare rejected read: $1"
}
cf_get workers/subdomain
[[ "$(jq -r '.result.subdomain // empty' "$TMP/cf.json")" == dry-glitter-7e16 ]] || fail 'Unexpected Workers subdomain'
workers=(factsport-v2-schedule-sync factsport-v2-espn-live-sync factsport-v2-espn-cup-fixture-sync factsport-v2-competition-sync)
for worker in "${workers[@]}"; do
  cf_get "workers/scripts/$worker/schedules"
  jq -e '.result | if type == "array" then length == 0 else (.schedules | type == "array" and length == 0) end' "$TMP/cf.json" >/dev/null || fail "Unexpected Cron on $worker"
  cf_get "workers/scripts/$worker/secrets"
  echo "Verified existing staging Worker and empty Cron: $worker"
done
[[ "$RECOVERY_MODE" == rotate ]] || { echo 'Cloudflare credential preflight passed; no writes'; exit 0; }
printf '%s' "${RECOVERY_JSON:-}" > "$TMP/handoff.json"
unset RECOVERY_JSON
jq -e 'type == "object" and (keys | sort) == (["scheduleToken","espnSyncToken","footballDataResultToken","espnCupSyncToken","competitionSyncToken"] | sort) and all(.[]; type == "string" and test("^[a-f0-9]{64}$")) and ([.[]] | unique | length == 5)' "$TMP/handoff.json" >/dev/null || fail 'Invalid or missing temporary recovery secret'
while IFS= read -r token; do echo "::add-mask::$token"; done < <(jq -r '.[]' "$TMP/handoff.json")
put_secret() {
  local worker="$1" key="$2" binding="$3"
  jq -c --arg k "$key" --arg name "$binding" '{name:$name,type:"secret_text",text:.[$k]}' "$TMP/handoff.json" > "$TMP/payload.json"
  curl -fsS --max-time 60 --config "$TMP/cf.curl" -X PUT -H 'Content-Type: application/json' --data-binary "@$TMP/payload.json" "$CF/workers/scripts/$worker/secrets" > "$TMP/cf.json" || fail "Secret update failed: $worker/$binding"
  jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Secret update rejected: $worker/$binding"
  echo "Updated $worker/$binding"
}
put_secret factsport-v2-schedule-sync scheduleToken FACTSPORT_SYNC_TOKEN
put_secret factsport-v2-espn-live-sync espnSyncToken FACTSPORT_ESPN_SYNC_TOKEN
put_secret factsport-v2-espn-live-sync footballDataResultToken FACTSPORT_ESPN_RESULT_SYNC_TOKEN
put_secret factsport-v2-espn-cup-fixture-sync espnCupSyncToken FACTSPORT_ESPN_CUP_SYNC_TOKEN
put_secret factsport-v2-competition-sync competitionSyncToken FACTSPORT_COMPETITION_SYNC_TOKEN
echo 'Cloudflare recovery complete; Azure helper must verify and enable the scheduler.'
