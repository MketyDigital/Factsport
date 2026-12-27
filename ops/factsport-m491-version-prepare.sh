#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ "$CLOUDFLARE_ACCOUNT_ID" =~ ^[a-f0-9]{32}$ && -n "$CLOUDFLARE_API_TOKEN" && -n "$PROCESS_TOKEN" && -n "$DISPATCH_TOKEN" && -n "$EDITORIAL_TOKEN" ]]
tmp="$(mktemp -d)"
cd "$GITHUB_WORKSPACE/m491-candidate"
uploader="$PWD/.factsport-m491-version-upload.mjs"
trap 'rm -rf "$tmp"; rm -f "$uploader"' EXIT
cp "$GITHUB_WORKSPACE/ops/factsport-m491-version-upload.mjs" "$uploader"
api="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts/$WORKER"
get() {
  printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN" | curl -q -fsS --max-time 40 --proto '=https' -H @- "$api/$1" > "$2" || return 1
  jq -e '.success==true' "$2" >/dev/null
}
metadata() {
  node "$GITHUB_WORKSPACE/ops/factsport-m491-production-preflight.mjs" "$PWD" --cloudflare-only
}
require_no_previews() {
  if ! get subdomain "$tmp/subdomain.json" || ! jq -e '.result.previews_enabled==false' "$tmp/subdomain.json" >/dev/null; then
    echo 'Cannot confirm version preview URLs are disabled; stop for reconciliation.' >&2
    return 1
  fi
}
active() {
  get deployments "$tmp/deployments.json" || return 1
  jq -er '.result.deployments[0].versions | select(length==1 and .[0].percentage==100) | .[0].version_id' "$tmp/deployments.json"
}
latest() {
  get 'versions?per_page=10' "$tmp/versions.json" || return 1
  jq -er '.result.items | max_by(.number) | .id' "$tmp/versions.json"
}
probe() {
  local route="$1" token="$2" gate="$3" body="$4"
  local attempt http
  for attempt in 1 2 3; do
    http="$(printf 'Authorization: Bearer %s\n' "$token" | curl -q -sS --max-time 40 --proto '=https' -H @- -H 'Content-Type: application/json' --data "$body" -o "$tmp/probe.json" -w '%{http_code}' "https://factsport-v2-staging.dry-glitter-7e16.workers.dev/$route")" || http=000
    echo "Read-only baseline probe $route attempt $attempt: HTTP $http"
    if [[ "$http" == 200 ]]; then
      if [[ "$gate" == schedulerExecutionEnabled ]]; then
        if jq -e '.ok and .receiptOnly and .schedulerCredential and .schedulerExecutionEnabled' "$tmp/probe.json" >/dev/null; then return 0; fi
        jq -c '{ok,receiptOnly,schedulerCredential,schedulerExecutionEnabled}' "$tmp/probe.json" || true
      else
        if jq -e --arg gate "$gate" '.status=="probe" and .identityOk and .runtimeEnabled and .[$gate]==true' "$tmp/probe.json" >/dev/null; then return 0; fi
        jq -c --arg gate "$gate" '{status,identityOk,runtimeEnabled,gate:.[$gate]}' "$tmp/probe.json" || true
      fi
    fi
    sleep 5
  done
  echo "::error::Read-only baseline gate failed: $route ($gate)"
  return 1
}
verify_live() {
  probe api/internal/social/events/process "$PROCESS_TOKEN" captureEnabled '{"probe":true}' || return 1
  probe api/internal/social/events/dispatch "$DISPATCH_TOKEN" dispatchEnabled '{"probe":true}' || return 1
  probe api/internal/editorial-ai/generate "$EDITORIAL_TOKEN" schedulerExecutionEnabled '{"task":"editorial-preview","dryRun":true,"receiptOnly":true}' || return 1
}
metadata > "$tmp/before.json"
require_no_previews
old="$(active)" || { echo "::error::Unable to read active production version."; exit 1; }
echo "Active version: $old"
initial_latest="$(latest)"
echo "Latest uploaded version: $initial_latest"
[[ "$old" == b4ef325c-47b5-4e61-b9ac-e133c0ae64fe ]] || { echo "::error::The last confirmed Media production version is not active; stop for reconciliation."; exit 1; }
# Stop on an unrecognized inactive upload; never activate or delete it.
[[ "$initial_latest" == b4ef325c-47b5-4e61-b9ac-e133c0ae64fe ]] || { echo "::error::Unrecognized inactive version; stop for reconciliation."; exit 1; }
printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN" | curl -q -fsS --max-time 40 --proto '=https' -H @- "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/workers/$WORKER/versions/$initial_latest" | jq -e --arg id "$initial_latest" '.success and .result.id==$id and .result.annotations["workers/tag"]=="media-495a562f590f284410bf06e56d399fee821c4219"' >/dev/null
get "versions/$old" "$tmp/old.json"
jq -e '.result.resources.bindings | type=="array" and length>0' "$tmp/old.json" >/dev/null
# Never print binding values or secret material. The active version is
# the authority for the dynamic Azure and Hyperdrive configuration.
binding() { jq -r --arg n "$1" '.result.resources.bindings[] | select(.name==$n) | '"$2" "$tmp/old.json"; }
for name in FACTSPORT_SOCIAL_DISPATCHER_HYPERDRIVE FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE FACTSPORT_COMMUNITY_HYPERDRIVE; do
  id="$(binding "$name" '.id // empty')"
  if [[ -n "$id" ]]; then
    [[ "$id" =~ ^[a-f0-9]{32}$ ]]
    export "${name}_ID=$id"
  elif [[ "$name" != FACTSPORT_COMMUNITY_HYPERDRIVE ]]; then
    echo "::error::Required active Hyperdrive binding missing: $name"; exit 1
  fi
done
FACTSPORT_LIVE_AZURE_PRIMARY="$(binding FACTSPORT_LIVE_AZURE_PRIMARY '.text // empty')"
FACTSPORT_LIVE_POLL_ROOM_URL="$(binding FACTSPORT_LIVE_POLL_ROOM_URL '.text // empty')"
export FACTSPORT_LIVE_AZURE_PRIMARY FACTSPORT_LIVE_POLL_ROOM_URL
[[ "$FACTSPORT_LIVE_AZURE_PRIMARY" == true || "$FACTSPORT_LIVE_AZURE_PRIMARY" == false ]] || { echo "::error::Active Azure primary binding is not a readable boolean."; exit 1; }
[[ "$FACTSPORT_LIVE_POLL_ROOM_URL" =~ ^https://factsportv2stg[a-z0-9]+\.azurewebsites\.net/api/media/live-room$ ]] || { echo "::error::Active live room URL did not match the expected Azure route."; exit 1; }
for name in ENTRA_EXTERNAL_REDIRECT_URI FACTSPORT_INDEXING_ENABLED FACTSPORT_SITEMAP_BACKEND FACTSPORT_LIVE_SYNC_TOKEN FACTSPORT_EDITORIAL_SCHEDULER_TOKEN FACTSPORT_MEDIA_AUTOMATION_TOKEN FACTSPORT_SOCIAL_DISPATCH_TOKEN; do
  jq -e --arg n "$name" 'any(.result.resources.bindings[];.name==$n and .type=="secret_text")' "$tmp/old.json" >/dev/null || { echo "::error::Required active secret binding missing: $name"; exit 1; }
done
verify_live || { echo "::error::Existing production baseline failed. No upload requested."; exit 1; }
[[ "$(active)" == "$old" && "$(latest)" == "$initial_latest" ]] || { echo "::error::Production version changed during preflight."; exit 1; }
echo "Active rollback version: $old" >> "$GITHUB_STEP_SUMMARY"
# Upload only the exact tested source and inherit every non-asset
# binding explicitly from the reviewed active version.
# Match the successful credential-free packaging diagnostic, but
# retain the real, read-only active configuration for this build.
# Do not pass production auth tokens to the framework subprocess.
if ! env -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_API_KEY -u CLOUDFLARE_EMAIL -u PROCESS_TOKEN -u DISPATCH_TOKEN -u EDITORIAL_TOKEN -u GH_TOKEN npx --no-install cf build --mode production > "$tmp/build.log" 2>&1; then
  echo "::error::Separate Cloudflare package build failed with active configuration; no version upload attempted."
  exit 1
fi
echo "Separate Cloudflare package build passed."
[[ "$(git rev-parse HEAD)" == "$EXPECTED_SHA" && "$(active)" == "$old" && "$(latest)" == "$initial_latest" ]]
# cf beta.32 aborts on remote-origin conflicts, even for an inactive
# version. Use the official version API with explicit active binding
# inheritance and exact live configuration; never a force deploy.
node --check "$uploader"
# Fetch only active configuration, not secret values or content modules.
# Rehearse exact package with a mocked transport before any write call.
printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN" | curl -q -fsS --max-time 40 --proto '=https' -H @- "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/workers/$WORKER/versions/$old" > "$tmp/active-v2.json"
jq -e --arg old "$old" '.success==true and .result.id==$old' "$tmp/active-v2.json" >/dev/null
jq --slurpfile v2 "$tmp/active-v2.json" '.result.rehearsalLive=$v2[0].result' "$tmp/old.json" > "$tmp/rehearsal.json"
FACTSPORT_UPLOAD_REHEARSAL=1 CLOUDFLARE_API_TOKEN=rehearsal-only node "$uploader" "$tmp/rehearsal.json" "$tmp/rehearsal-receipt.json" > "$tmp/rehearsal.log" 2>&1 || { sed -n '/^{"source":/p; /^Error: /p' "$tmp/rehearsal.log"; echo "::error::Actual package rehearsal failed; no Cloudflare write attempted."; exit 1; }
grep -F 'Full package transport rehearsal passed; zero external writes.' "$tmp/rehearsal.log"
metadata > "$tmp/before-upload.json"
cmp -s "$tmp/before.json" "$tmp/before-upload.json" || { echo 'Production metadata changed before upload.'; exit 1; }
require_no_previews
[[ "$(active)" == "$old" && "$(latest)" == "$initial_latest" ]]
set +e
FACTSPORT_UPLOAD_REHEARSAL=0 node "$uploader" "$tmp/old.json" "$tmp/direct-version.json" > "$tmp/upload.log" 2>&1
upload_rc=$?
set -e
# The uploader emits only counts, safe codes and bounded gate labels.
sed -n '/^{"source":/p; /^{"operation":/p; /^Inactive version API receipt:/p; /^Version API binding,/p; /^Error: /p' "$tmp/upload.log" | sed -E 's/[A-Za-z0-9_+=\/-]{40,}/[redacted]/g'
[[ "$upload_rc" == 0 ]] || { echo "::error::Version API preparation failed; no activation requested."; exit 1; }
jq -e --arg sha "$EXPECTED_SHA" --arg old "$old" '.sha==$sha and .previous==$old and (.id|test("^[a-f0-9-]{36}$"))' "$tmp/direct-version.json" >/dev/null
new="$(jq -er .id "$tmp/direct-version.json")"
[[ "$new" =~ ^[0-9a-f-]{36}$ && "$new" != "$old" ]]
for attempt in 1 2 3 4 5; do
  [[ "$(active)" == "$old" ]] || { echo "::error::Active deployment changed unexpectedly."; exit 1; }
  observed="$(latest)"
  [[ "$observed" == "$new" ]] && break
  [[ "$observed" == "$old" ]] || { echo "::error::Unrecognized version appeared during preparation."; exit 1; }
  sleep 3
done
[[ "$(latest)" == "$new" ]] || { echo "::error::Could not tie latest version to the API receipt."; exit 1; }
[[ "$(active)" == "$old" ]] || { echo "::error::Active deployment changed unexpectedly; inspect Cloudflare immediately."; exit 1; }
get "versions/$new" "$tmp/new.json"
echo "Inactive source upload: $new"
for version in old new; do
  jq -Sce --arg id "$([[ "$version" == old ]] && printf '%s' "$old" || printf '%s' "$new")" '
    select(.result.id==$id) | .result.resources.bindings |
    select(type=="array" and length>0 and (map(.name)|unique|length)==length) |
    map(if .type=="secret_text" or .type=="assets" then {name,type} else . end) | sort_by(.name)
  ' "$tmp/$version.json" > "$tmp/$version-bindings.json"
done
cmp -s "$tmp/old-bindings.json" "$tmp/new-bindings.json" || { echo 'Candidate binding parity failed.'; exit 1; }
echo 'Legacy version API binding parity verified.'
verify_live || { echo "::error::Production baseline failed after inactive upload. No activation requested."; exit 1; }
metadata > "$tmp/after.json"
cmp -s "$tmp/before.json" "$tmp/after.json" || { echo 'Production metadata changed after upload.'; exit 1; }
require_no_previews
[[ "$(active)" == "$old" && "$(latest)" == "$new" ]]
printf '\nCandidate commit: %s\n\nInactive version: %s\n\nActive rollback version: %s\n\nProduction traffic unchanged. No provider messages, drafts, DNS changes, or database writes requested.\n' "$EXPECTED_SHA" "$new" "$old" >> "$GITHUB_STEP_SUMMARY"
mkdir -p "$RUNNER_TEMP/m491-version-receipt"
jq -n --slurpfile metadata "$tmp/after.json" --arg sha "$EXPECTED_SHA" --arg previous "$old" --arg candidate "$new" '{sha:$sha,previousVersion:$previous,candidateVersion:$candidate,bindingsVerified:true,trafficUnchanged:true,auditRun:52112215345,baselineMetadata:$metadata[0]}' > "$RUNNER_TEMP/m491-version-receipt/receipt.json"
