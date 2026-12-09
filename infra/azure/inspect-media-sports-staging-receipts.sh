#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly RESOURCE_GROUP="rg-factsport-v2-staging"
readonly WORKFLOW_NAME="la-factsport-media-sports-sync-staging"
readonly API_VERSION="2019-05-01"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

for command_name in az jq; do
  command -v "$command_name" >/dev/null 2>&1 || fail "Required command is missing: $command_name"
done

SUBSCRIPTION_ID="$(az account show --query id --output tsv 2>/dev/null || true)"
[[ -n "$SUBSCRIPTION_ID" ]] || fail "Azure CLI is not signed in to the expected subscription."

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

if ! az resource show \
  --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows \
  --name "$WORKFLOW_NAME" \
  --output json > "$TMP_DIR/workflow.json"; then
  fail "The expected staging sports Logic App was not found in $RESOURCE_GROUP."
fi

WORKFLOW_STATE="$(jq -r '.properties.state // "Unknown"' "$TMP_DIR/workflow.json")"
DEFINITION_CHECK="$(jq -c '
  .properties.definition.actions as $actions |
  ($actions.Run_FD_results_due.actions.Verify_Football_data_final_results.runtimeConfiguration.secureData.properties // []) as $secure |
  {
    espnLiveAction: ($actions | has("Run_ESPN_live_sync")),
    footballDataFinalAction: ($actions | has("Run_FD_results_due")),
    scheduleRefresh: ($actions | has("Schedule_refresh_due")),
    competitionSnapshots: ($actions | has("Competition_snapshots_due")),
    finalResultIOProtected: (($secure | index("inputs")) != null and ($secure | index("outputs")) != null)
  }
' "$TMP_DIR/workflow.json")"
printf 'Sports Logic App state: %s\n' "$WORKFLOW_STATE"
printf 'Checked-in actions in active definition: %s\n' "$DEFINITION_CHECK"
if ! jq -e '
  .espnLiveAction and .footballDataFinalAction and .scheduleRefresh and
  .competitionSnapshots and .finalResultIOProtected
' <<<"$DEFINITION_CHECK" >/dev/null; then
  printf 'WARNING: the enabled staging Logic App does not match the current protected sports template.\n' >&2
fi

RUNS_URL="https://management.azure.com/subscriptions/$SUBSCRIPTION_ID/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.Logic/workflows/$WORKFLOW_NAME/runs?api-version=$API_VERSION&%24top=10"
az rest --method get --url "$RUNS_URL" --output json > "$TMP_DIR/runs.json"

printf '\nMost recent workflow runs (metadata only):\n'
jq -r '
  .value[]? |
  [
    .name,
    (.properties.status // "Unknown"),
    (.properties.startTime // ""),
    (.properties.endTime // "")
  ] | @tsv
' "$TMP_DIR/runs.json"

while IFS= read -r RUN_NAME; do
  [[ -n "$RUN_NAME" ]] || continue
  ACTIONS_URL="https://management.azure.com/subscriptions/$SUBSCRIPTION_ID/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.Logic/workflows/$WORKFLOW_NAME/runs/$RUN_NAME/actions?api-version=$API_VERSION"
  if ! az rest --method get --url "$ACTIONS_URL" --output json > "$TMP_DIR/actions.json"; then
    printf '\nRun %s: action receipt lookup failed.\n' "$RUN_NAME"
    continue
  fi
  printf '\nRun %s — action name, status, HTTP/provider code, start, end:\n' "$RUN_NAME"
  jq -r '
    .value[]? |
    [
      .name,
      (.properties.status // "Unknown"),
      (.properties.code // ""),
      (.properties.startTime // ""),
      (.properties.endTime // "")
    ] | @tsv
  ' "$TMP_DIR/actions.json"
done < <(jq -r '.value[:10][]?.name' "$TMP_DIR/runs.json")

printf '\nOnly status, timing and code fields were displayed. Secure action inputs, outputs, errors and tracked properties were not read or printed.\n'
