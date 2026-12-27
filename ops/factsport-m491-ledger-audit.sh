#!/usr/bin/env bash
set -euo pipefail
umask 077

root="$RUNNER_TEMP/m491-ledger-audit"
marker="$root/worker-name"
if [[ "${1:-}" == --cleanup && ! -f "$marker" ]]; then exit 0; fi
[[ "${CLOUDFLARE_ACCOUNT_ID:-}" =~ ^[a-f0-9]{32}$ && -n "${CLOUDFLARE_API_TOKEN:-}" ]]
[[ "$GITHUB_RUN_ID" =~ ^[0-9]+$ && "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
mkdir -p "$root"
account="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
admin_hd=08cee41a81be4c3980450be9563af5e2
worker_prefix="factsport-m491-ledger-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
cf() {
  printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN" |
    curl -q -sS --max-time 20 --proto '=https' -H @- "$@"
}
missing() {
  local status
  status="$(cf -o "$root/settings.json" -w '%{http_code}' "$1/settings")" || return 1
  [[ "$status" == 404 ]] && jq -e '.success==false and any(.errors[]; .code==10007)' "$root/settings.json" >/dev/null
}
cleanup() {
  [[ -f "$marker" ]] || return 0
  local name api
  name="$(cat "$marker")"
  [[ "$name" =~ ^$worker_prefix-[a-f0-9]{12}$ ]] || return 1
  api="$account/workers/scripts/$name"
  for _ in 1 2 3; do
    if missing "$api"; then
      rm -f "$marker"
      echo 'Temporary ledger Worker absence confirmed.'
      return 0
    fi
    cf -X DELETE "$api" > "$root/delete.json" || true
    sleep 2
  done
  if missing "$api"; then
    rm -f "$marker"
    echo 'Temporary ledger Worker absence confirmed.'
    return 0
  fi
  echo "::error::Could not verify cleanup of this run's temporary Worker: $name"
  return 1
}

if [[ "${1:-}" == --cleanup ]]; then cleanup; exit; fi
[[ $# == 0 && ! -e "$marker" ]]
finish() {
  local rc=$?
  trap - EXIT
  cleanup || rc=1
  rm -f "$root/wrangler.json" "$root/ready.json" "$root/settings.json" "$root/delete.json"
  exit "$rc"
}
trap finish EXIT
trap 'exit 143' TERM
cv() { node ops/factsport-m491-production-preflight.mjs m491-candidate --cloudflare-only; }
check_admin_hyperdrive() {
  cf --fail "$account/hyperdrive/configs/$admin_hd" |
    jq -e --arg id "$admin_hd" '.success==true and .result.id==$id and .result.name=="factsport-v2-postgres" and
      .result.origin.host=="mketypostgres.postgres.database.azure.com" and .result.origin.port==5432 and
      .result.origin.database=="factsport_v2" and .result.origin.user=="mketydbadmin" and .result.mtls.sslmode=="require"' >/dev/null
}
cv > "$root/before.json"
check_admin_hyperdrive
cf --fail "$account/workers/subdomain" | jq -e '.success==true and .result.subdomain=="dry-glitter-7e16"' >/dev/null

name="$worker_prefix-$(openssl rand -hex 6)"
api="$account/workers/scripts/$name"
missing "$api" || { echo 'Could not prove the run-scoped Worker name is unused.'; exit 1; }
token="$(openssl rand -hex 32)"
echo "::add-mask::$token"
challenge="$(openssl rand -hex 32)"
token_sha="$(printf '%s' "$token" | sha256sum | cut -d ' ' -f 1)"
expires_ms="$(( ($(date +%s) + 300) * 1000 ))"
jq -n --arg name "$name" --arg main "$GITHUB_WORKSPACE/m491-candidate/workers/factsport-m491-ledger-audit-worker.mjs" \
  --arg hd "$admin_hd" --arg digest "$token_sha" --arg expiry "$expires_ms" \
  '{name:$name,main:$main,compatibility_date:"2026-11-18",compatibility_flags:["nodejs_compat"],
    workers_dev:true,preview_urls:false,observability:{enabled:false},
    vars:{AUDIT_TOKEN_SHA256:$digest,AUDIT_EXPIRES_MS:$expiry},
    hyperdrive:[{binding:"PRODUCTION_LEDGER",id:$hd}]}' > "$root/wrangler.json"
printf '%s\n' "$name" > "$marker"
echo "Temporary ledger Worker: $name"
timeout 120 "$RUNNER_TEMP/m491-wrangler/node_modules/.bin/wrangler" deploy --config "$root/wrangler.json"
cf --fail "$api/subdomain" | jq -e '.success==true and .result.enabled==true and .result.previews_enabled==false' >/dev/null

url="https://$name.dry-glitter-7e16.workers.dev"
probe() {
  printf 'Authorization: Bearer %s\n' "$token" | curl -q -fsS --max-time 25 --proto '=https' \
    -H @- -H "X-Factsport-Audit-Challenge: $challenge" -X POST "$url/$1"
}
ready=0
for _ in 1 2 3 4 5 6; do
  if probe ready > "$root/ready.json" && jq -e '.ready==true and .databaseConnected==false' "$root/ready.json" >/dev/null; then
    ready=1; break
  fi
  sleep 3
done
[[ "$ready" == 1 ]] || { echo 'Temporary ledger Worker did not confirm authenticated readiness.'; exit 1; }
probe ledger > "$root/ledger.json" || { echo 'Read-only ledger request failed; no release receipt.'; exit 1; }
expected="$(jq -er '.expectedLedgerSha256' "$root/before.json")"
jq -e --arg expected "$expected" --arg challenge "$challenge" '.ok==true and .readOnly==true and .count==80 and
  .challenge==$challenge and .ledgerSha256==$expected' "$root/ledger.json" >/dev/null || {
  echo 'Live ledger did not match the exact 80-entry candidate prefix through 0079.'; exit 1;
}
cleanup
check_admin_hyperdrive
cv > "$root/after.json"
cmp -s "$root/before.json" "$root/after.json" || { echo 'Production deployment or binding metadata changed during the audit.'; exit 1; }
{
  echo '### M491 production ledger preflight - read only'
  jq -r '"- Candidate: `\(.candidate)`\n- Active and rollback version: `\(.baseline)`\n- Deployment: `\(.deploymentId)`\n- Active binding fingerprint: `\(.bindingsSha256)`\n- Verified live 80-entry ledger fingerprint: `\(.expectedLedgerSha256)`\n- Only pending migration: `\(.migration)` (SHA-256 `\(.migrationHash)`)' "$root/after.json"
  echo '- Temporary audit Worker cleanup verified. No migration, activation, generation or sends.'
  echo '- Recheck live identity and ledger immediately before any write.'
} >> "$GITHUB_STEP_SUMMARY"
