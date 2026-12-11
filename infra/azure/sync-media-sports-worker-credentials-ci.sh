#!/usr/bin/env bash
# GitHub Actions only: no Azure authentication, application deploy or Cron modification.
set -euo pipefail
set +x
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == refs/heads/refactor/factsport-v2 ]] || { echo 'Refusing non-V2 execution'; exit 1; }
if [[ "${RECOVERY_MODE:-}" == repair ]]; then
  [[ "${GITHUB_EVENT_NAME:-}" == push ]] || { echo 'Repair requires explicit V2 push gate'; exit 1; }
else
  [[ "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ]] || { echo 'Recovery requires manual dispatch'; exit 1; }
fi
[[ "${RECOVERY_MODE:-}" == repair || ( "${RECOVERY_ID:-}" =~ ^[A-F0-9]{24}$ && "${RECOVERY_MODE:-}" =~ ^(preflight|rotate)$ ) ]] || { echo 'Invalid recovery mode or identifier'; exit 1; }
[[ "${CLOUDFLARE_ACCOUNT_ID:-}" =~ ^[a-fA-F0-9]{32}$ && -n "${CLOUDFLARE_API_TOKEN:-}" ]] || { echo 'Existing Cloudflare repository credentials unavailable'; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail() { echo "ERROR: $*" >&2; exit 1; }
printf 'header = "Authorization: Bearer %s"\n' "$CLOUDFLARE_API_TOKEN" > "$TMP/cf.curl"
# Wrangler needs the existing masked credential only if the cup Worker must be restored.
CF="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
cf_get() {
  curl -fsS --max-time 30 --config "$TMP/cf.curl" "$CF/$1" > "$TMP/cf.json" || fail "Cloudflare read failed: $1"
  jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Cloudflare rejected read: $1"
}
cf_get workers/subdomain
[[ "$(jq -r '.result.subdomain // empty' "$TMP/cf.json")" == dry-glitter-7e16 ]] || fail 'Unexpected Workers subdomain'
workers=(factsport-v2-schedule-sync factsport-v2-espn-live-sync factsport-v2-espn-cup-fixture-sync factsport-v2-competition-sync)
CUP_MISSING=0
for worker in "${workers[@]}"; do
  status="$(curl -sS --max-time 30 --config "$TMP/cf.curl" -o "$TMP/cf.json" -w '%{http_code}' "$CF/workers/scripts/$worker/settings")" || fail "Worker lookup failed: $worker"
  if [[ "$status" == 404 && "$worker" == factsport-v2-espn-cup-fixture-sync ]]; then
    CUP_MISSING=1
    echo "Persistent cup Worker absent; restore only during coordinated rotation after Azure is paused."
    continue
  fi
  [[ "$status" == 200 ]] && jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Unexpected Worker lookup HTTP $status: $worker"
  cf_get "workers/scripts/$worker/schedules"
  jq -e '.result | if type == "array" then length == 0 else (.schedules | type == "array" and length == 0) end' "$TMP/cf.json" >/dev/null || fail "Unexpected Cron on $worker"
  cf_get "workers/scripts/$worker/secrets"
  echo "Verified existing staging Worker and empty Cron: $worker"
done
# Verify the exact existing least-privilege Hyperdrive before any possible restore.
cf_get hyperdrive/configs/eb634fef8bb443839fd0847c6c370f85
jq -e '.result.name == "factsport-v2-schedule-postgres" and .result.origin.database == "factsport_v2" and .result.origin.user == "factsport_v2_schedule_writer" and .result.mtls.sslmode == "require"' "$TMP/cf.json" >/dev/null || fail "Unexpected schedule Hyperdrive"
# Inspect the exact staging route, not just a successful upload.
cup_route_ready() {
  local status
  status="$(curl -sS --max-time 20 -o "$TMP/cup-route.txt" -w '%{http_code}' -X POST 'https://factsport-v2-espn-cup-fixture-sync.dry-glitter-7e16.workers.dev/__internal/espn-cup-fixtures')" || return 1
  [[ "$status" == 404 ]] && [[ "$(cat "$TMP/cup-route.txt")" == 'Not found' ]]
}
restore_cup() {
  node --check workers/factsport-espn-cup-fixture-sync.mjs
  jq -e '.name == "factsport-v2-espn-cup-fixture-sync" and .main == "workers/factsport-espn-cup-fixture-sync.mjs" and .hyperdrive[0].id == "eb634fef8bb443839fd0847c6c370f85" and .workers_dev == true and (has("triggers") | not)' wrangler.factsport-espn-cup-fixture-sync.jsonc >/dev/null || fail "Unexpected persistent cup config"
  if [[ "$CUP_MISSING" == 1 ]] || ! cup_route_ready; then
    local deployed=0
    for attempt in 1 2 3 4; do
      if npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-espn-cup-fixture-sync.jsonc > "$TMP/deploy.log" 2>&1; then
        echo "Persistent cup deploy succeeded (attempt $attempt)"
        deployed=1
        break
      fi
      if grep -q '10007' "$TMP/deploy.log" && grep -q 'Uploaded factsport-v2-espn-cup-fixture-sync' "$TMP/deploy.log"; then
        echo "Cloudflare first-upload visibility delay (10007); checking again"
        sleep $((attempt * 10))
      else
        fail "Cup deployment failed with a non-retryable error; review Cloudflare status"
      fi
    done
    [[ "$deployed" == 1 ]] || fail "Cup deployment retry budget exhausted"
  fi
  cf_get workers/scripts/factsport-v2-espn-cup-fixture-sync/schedules
  jq -e '.result | if type == "array" then length == 0 else (.schedules | type == "array" and length == 0) end' "$TMP/cf.json" >/dev/null || fail "Unexpected restored cup Cron"
  for attempt in 1 2 3 4 5 6 7 8; do
    if cup_route_ready; then echo 'Persistent staging cup Worker route verified; anonymous request denied'; return; fi
    sleep 5
  done
  fail "Persistent cup endpoint did not become ready"
}
if [[ "$RECOVERY_MODE" == repair ]]; then
  restore_cup
  echo 'Cup repair verified; no scheduler credentials or write gates changed.'
  exit 0
fi
[[ "$RECOVERY_MODE" == rotate ]] || { echo 'Cloudflare credential preflight passed; no writes'; exit 0; }
restore_cup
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
unset CLOUDFLARE_API_TOKEN
put_secret factsport-v2-schedule-sync scheduleToken FACTSPORT_SYNC_TOKEN
put_secret factsport-v2-espn-live-sync espnSyncToken FACTSPORT_ESPN_SYNC_TOKEN
put_secret factsport-v2-espn-live-sync footballDataResultToken FACTSPORT_ESPN_RESULT_SYNC_TOKEN
put_secret factsport-v2-espn-cup-fixture-sync espnCupSyncToken FACTSPORT_ESPN_CUP_SYNC_TOKEN
put_secret factsport-v2-competition-sync competitionSyncToken FACTSPORT_COMPETITION_SYNC_TOKEN
# Keep the existing approved write gate; the scheduler is paused, and explicit dryRun probes still cannot write.
jq -nc '{name:"FACTSPORT_ESPN_CUP_FIXTURES_WRITES_ENABLED",type:"secret_text",text:"1"}' > "$TMP/payload.json"
curl -fsS --max-time 60 --config "$TMP/cf.curl" -X PUT -H 'Content-Type: application/json' --data-binary "@$TMP/payload.json" "$CF/workers/scripts/factsport-v2-espn-cup-fixture-sync/secrets" > "$TMP/cf.json" || fail "Cup write gate update failed"
jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Cup write gate rejected"
echo 'Cloudflare recovery complete; Azure helper must verify and enable the scheduler.'
