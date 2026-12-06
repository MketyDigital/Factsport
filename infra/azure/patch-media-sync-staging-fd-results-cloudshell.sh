#!/usr/bin/env bash
set -euo pipefail
umask 077

# Add the football-data result verifier to the already-enabled staging Logic App.
# This patches only one action; it preserves existing secureString parameters and
# does not change the schedule owner, trigger, existing actions, or production.

RESOURCE_GROUP="rg-factsport-v2-staging"
WORKFLOW_NAME="la-factsport-media-sports-sync-staging"
WORKER_URL="https://factsport-v2-espn-live-sync.dry-glitter-7e16.workers.dev"
API_VERSION="2019-05-01"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

for tool in az jq curl; do
  command -v "$tool" >/dev/null || { echo "Required command is missing: $tool" >&2; exit 1; }
done

SUBSCRIPTION_ID="$(az account show --query id -o tsv 2>/dev/null || true)"
[ -n "$SUBSCRIPTION_ID" ] || { echo "Azure Cloud Shell has no active subscription context." >&2; exit 1; }

STATE="$(az resource show --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$WORKFLOW_NAME" \
  --query properties.state -o tsv)"
[ "$STATE" = "Enabled" ] || {
  echo "Refusing to patch: the staging Logic App is not enabled (state: $STATE)." >&2
  exit 1
}

# Confirm the writer has already been deployed, but do not send a credential.
ANON_STATUS="$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' \
  -X POST "$WORKER_URL/__internal/football-data-result-sync")"
[ "$ANON_STATUS" = "404" ] || {
  echo "The protected result endpoint is not ready or did not fail closed (HTTP $ANON_STATUS). Deploy the staging writer first." >&2
  exit 1
}

RESOURCE_ID="$(az resource show --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$WORKFLOW_NAME" --query id -o tsv)"
[ -n "$RESOURCE_ID" ] || { echo "Unable to resolve the exact staging Logic App resource." >&2; exit 1; }

az resource show --ids "$RESOURCE_ID" --api-version "$API_VERSION" -o json > "$TEMP_DIR/workflow-before.json"
jq -e '.properties.state == "Enabled" and
  (.properties.definition.actions.Schedule_refresh_due.type == "If") and
  (.properties.definition.actions.Competition_snapshots_due.type == "If") and
  (.properties.definition.actions.Run_ESPN_live_sync.type == "Http")' \
  "$TEMP_DIR/workflow-before.json" >/dev/null || {
    echo "The existing schedule or ESPN actions do not match the expected staging workflow; no update was made." >&2
    exit 1
  }

if jq -e '.properties.definition.actions.Run_FD_results_due != null' \
  "$TEMP_DIR/workflow-before.json" >/dev/null; then
  jq -e '.properties.definition.actions.Run_FD_results_due.type == "If" and
    (.properties.definition.actions.Run_FD_results_due.actions.Refresh_FD_live_results.inputs.uri |
      endswith("/__internal/football-data-result-sync"))' \
    "$TEMP_DIR/workflow-before.json" >/dev/null || {
      echo "A different FD-results action already exists; refusing to overwrite it." >&2
      exit 1
    }
  echo "The protected FD-results action is already configured; no change needed."
  exit 0
fi

ACTION="$(jq -cn --arg worker "$WORKER_URL" '{
  type: "If",
  expression: "@equals(mod(int(formatDateTime(utcNow(),\u0027mm\u0027)),5),0)",
  actions: {
    Refresh_FD_live_results: {
      type: "Http",
      inputs: {
        method: "POST",
        uri: ( $worker + "/__internal/football-data-result-sync" ),
        headers: {
          Authorization: "@{concat(\u0027Bearer \u0027, parameters(\u0027espnSyncToken\u0027))}",
          "Content-Type": "application/json"
        },
        body: { dryRun: false, source: "logic-app-media-sports-sync-staging" }
      },
      runtimeConfiguration: { secureData: { properties: ["inputs", "outputs"] } }
    }
  },
  else: { actions: {} },
  runAfter: { Run_ESPN_live_sync: ["Succeeded", "Failed", "TimedOut", "Skipped"] }
}')"

echo "Adding football-data result verification every five minutes after ESPN live sync..."
jq --argjson action "$ACTION" \
  '.properties.definition.actions.Run_FD_results_due = $action |
   {properties: {definition: .properties.definition}}' \
  "$TEMP_DIR/workflow-before.json" > "$TEMP_DIR/workflow-patch.json"
ARM_URL="https://management.azure.com${RESOURCE_ID}?api-version=${API_VERSION}"
az rest --method patch --url "$ARM_URL" \
  --headers 'Content-Type=application/json' \
  --body "@$TEMP_DIR/workflow-patch.json" >/dev/null

az resource show --ids "$RESOURCE_ID" --api-version "$API_VERSION" -o json > "$TEMP_DIR/workflow-after.json"
jq -e --arg worker "$WORKER_URL" '.properties.state == "Enabled" and
  (.properties.definition.actions.Schedule_refresh_due.type == "If") and
  (.properties.definition.actions.Competition_snapshots_due.type == "If") and
  (.properties.definition.actions.Run_ESPN_live_sync.type == "Http") and
  (.properties.definition.actions.Run_FD_results_due.type == "If") and
  (.properties.definition.actions.Run_FD_results_due.actions.Refresh_FD_live_results.inputs.uri ==
    ($worker + "/__internal/football-data-result-sync")) and
  (.properties.definition.actions.Run_FD_results_due.actions.Refresh_FD_live_results.runtimeConfiguration.secureData.properties == ["inputs", "outputs"])' \
  "$TEMP_DIR/workflow-after.json" >/dev/null || {
    echo "Post-update verification failed. Removing only the newly added FD-results action." >&2
    jq '{properties: {definition: .properties.definition}}' \
      "$TEMP_DIR/workflow-before.json" > "$TEMP_DIR/workflow-rollback.json"
    az rest --method patch --url "$ARM_URL" \
      --headers 'Content-Type=application/json' \
      --body "@$TEMP_DIR/workflow-rollback.json" >/dev/null 2>&1 || true
    exit 1
  }

echo "Verified: staging Logic App remains enabled and retains all existing schedule actions."
echo "The football-data results writer will run every five minutes; the ESPN live writer still runs every minute."
echo "No bearer token was rotated or printed. No production resource was changed."
