#!/usr/bin/env bash
# Existing isolated staging Flex app only. No provisioning, token rotation, ZIP deploy,
# room activation, feature flag changes or Logic App/Front Door changes.
set -euo pipefail
umask 077
RG=rg-factsport-v2-live-staging
APP=factsportv2stg693b87c2
HTTP="${FACTSPORT_LIVE_HTTP_ALWAYS_READY:-1}"
POLL="${FACTSPORT_LIVE_POLL_ALWAYS_READY:-1}"
MEM="${FACTSPORT_LIVE_INSTANCE_MEMORY_MB:-4096}"
MODE="${1:-inspect}"
fail(){ echo "ERROR: $*" >&2; exit 1; }
[[ "$MODE" == inspect || "$MODE" == apply ]] || fail "Usage: $0 [inspect|apply]"
[[ "$HTTP" =~ ^[0-2]$ && "$POLL" =~ ^[0-2]$ ]] || fail "Counts must each be 0, 1 or 2."
[[ "$MEM" == 512 || "$MEM" == 2048 || "$MEM" == 4096 ]] || fail "Instance memory must be 512, 2048 or 4096 MB."
for cmd in az jq; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
az functionapp show -g "$RG" -n "$APP" -o json > "$TMP/app.json"
jq -e '.name=="factsportv2stg693b87c2" and (.location|ascii_downcase|gsub(" ";""))=="westus" and .httpsOnly==true and .functionAppConfig.runtime.name=="node" and .functionAppConfig.runtime.version=="24" and .functionAppConfig.scaleAndConcurrency.maximumInstanceCount==10' "$TMP/app.json" >/dev/null || fail "Unexpected live-poller identity or runtime/scale configuration."
PLAN="$(jq -r .serverFarmId "$TMP/app.json")"
[[ "$PLAN" == /subscriptions/*/resourceGroups/*/providers/Microsoft.Web/serverfarms/* || "$PLAN" == /subscriptions/*/resourcegroups/*/providers/Microsoft.Web/serverfarms/* ]] || fail "Unexpected plan ID."
az resource show --ids "$PLAN" -o json > "$TMP/plan.json"
jq -e '.sku.name=="FC1"' "$TMP/plan.json" >/dev/null || fail "Target is not Flex Consumption."
if jq -e '.properties.zoneRedundant==true' "$TMP/plan.json" >/dev/null; then
  [[ "$HTTP" != 1 && "$POLL" != 1 ]] || fail "Zone redundancy requires at least two instances per enabled group. No change applied."
fi
az functionapp function list -g "$RG" -n "$APP" --query '[].name' -o json > "$TMP/functions.json"
for function in liveRoomActivity pollActiveLiveRoom recoverStalledLiveRoomPolls; do
  jq -e --arg name "$function" 'any(.[];split("/")[-1]==$name)' "$TMP/functions.json" >/dev/null || fail "Missing deployed function: $function"
done
az functionapp scale config show -g "$RG" -n "$APP" -o json > "$TMP/before.json"
jq -e 'all((.alwaysReady // [])[]; .name=="http" or .name=="function:pollActiveLiveRoom")' "$TMP/before.json" >/dev/null || fail "Unexpected warm group exists; review before changing capacity."
echo "Current scale configuration:"
jq '{instanceMemoryMB,maximumInstanceCount,alwaysReady,triggers}' "$TMP/before.json"
echo "Requested: HTTP=$HTTP pollActiveLiveRoom=$POLL memory=$MEM MB per instance. Recovery timer stays on demand."
[[ "$MODE" == apply ]] || exit 0
[[ "${FACTSPORT_CONFIRM_ALWAYS_READY:-}" == APPLY-STAGING-WARM-CAPACITY ]] || fail "Set FACTSPORT_CONFIRM_ALWAYS_READY=APPLY-STAGING-WARM-CAPACITY to approve recurring warm capacity."
if [[ "$(jq -r .instanceMemoryMB "$TMP/before.json")" != "$MEM" ]]; then
  az functionapp scale config set -g "$RG" -n "$APP" --instance-memory "$MEM" -o none
fi
settings=()
remove=()
if [[ "$HTTP" == 0 ]]; then
  if jq -e 'any((.alwaysReady // [])[];.name=="http")' "$TMP/before.json" >/dev/null; then remove+=(http); fi
else settings+=("http=$HTTP"); fi
if [[ "$POLL" == 0 ]]; then
  if jq -e 'any((.alwaysReady // [])[];.name=="function:pollActiveLiveRoom")' "$TMP/before.json" >/dev/null; then remove+=(function:pollActiveLiveRoom); fi
else settings+=("function:pollActiveLiveRoom=$POLL"); fi
if (( ${#remove[@]} )); then az functionapp scale config always-ready delete -g "$RG" -n "$APP" --setting-names "${remove[@]}" -o none; fi
if (( ${#settings[@]} )); then az functionapp scale config always-ready set -g "$RG" -n "$APP" --settings "${settings[@]}" -o none; fi
for attempt in 1 2 3 4 5 6; do
  az functionapp scale config show -g "$RG" -n "$APP" -o json > "$TMP/after.json"
  if jq -e --argjson http "$HTTP" --argjson poll "$POLL" --argjson mem "$MEM" '
    .instanceMemoryMB==$mem and .maximumInstanceCount==10 and
    ([ (.alwaysReady // [])[] | select(.name=="http") | .instanceCount ] | add // 0)==$http and
    ([ (.alwaysReady // [])[] | select(.name=="function:pollActiveLiveRoom") | .instanceCount ] | add // 0)==$poll and
    all((.alwaysReady // [])[]; .name=="http" or .name=="function:pollActiveLiveRoom")
  ' "$TMP/after.json" >/dev/null; then
    echo 'Always Ready configuration verified (control-plane receipt, not live latency acceptance):'
    jq '{instanceMemoryMB,maximumInstanceCount,alwaysReady,triggers}' "$TMP/after.json"
    exit 0
  fi
  sleep 5
done
fail "Requested capacity not yet verified; inspect before retrying."
