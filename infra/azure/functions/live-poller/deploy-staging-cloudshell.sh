#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly REPO="MketyDigital/Factsport"
readonly BRANCH="refactor/factsport-v2"
readonly RESOURCE_GROUP="rg-factsport-v2-live-staging"
readonly STAGING_INGEST_URL="https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/live-ingest"
readonly FUNCTION_DIR="infra/azure/functions/live-poller"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

[[ "${FACTSPORT_MEDIA_CONSOLIDATED_STAGING:-}" == "1" ]] ||
  fail "Run this only in the consolidated Media staging window after source review is complete."

for command_name in az gh git jq openssl curl zip node npm sed cp chmod stat; do
  command -v "$command_name" >/dev/null 2>&1 || fail "Required command is missing: $command_name"
done

[[ -n "${AZURE_LOCATION:-}" ]] || fail "Set AZURE_LOCATION to a region shown by: az functionapp list-flexconsumption-locations"
LOCATION="${AZURE_LOCATION,,}"
FLEX_LOCATIONS="$(az functionapp list-flexconsumption-locations --query '[].name' --output tsv)"
printf '%s\n' "$FLEX_LOCATIONS" | grep -Fxq -- "$LOCATION" ||
  fail "AZURE_LOCATION is not currently listed for Flex Consumption: $LOCATION"

[[ "$(git branch --show-current)" == "$BRANCH" ]] ||
  fail "Check out $BRANCH before running this script."
git remote get-url origin | grep -Eqi 'MketyDigital/Factsport([.]git)?$' ||
  fail "The origin remote is not MketyDigital/Factsport."
[[ -z "$(git status --porcelain)" ]] ||
  fail "The working tree must be clean so the deployed poller matches the reviewed branch."
git ls-files --error-unmatch "$FUNCTION_DIR/host.json" >/dev/null 2>&1 ||
  fail "Run this from the Factsport repository root."

az account show --query id --output tsv >/dev/null ||
  fail "Azure CLI is not signed in to a subscription."
gh auth status --hostname github.com >/dev/null ||
  fail "GitHub CLI is not authenticated."
gh repo view "$REPO" --json name --jq '.name' >/dev/null ||
  fail "GitHub access to $REPO is unavailable."

SUBSCRIPTION_ID="$(az account show --query id --output tsv)"
SUBSCRIPTION_SUFFIX="$(printf '%s' "$SUBSCRIPTION_ID" | tr -d '-' | cut -c1-8 | tr '[:upper:]' '[:lower:]')"
readonly STORAGE_ACCOUNT="fspv2stg${SUBSCRIPTION_SUFFIX}"
readonly FUNCTION_APP="factsportv2stg${SUBSCRIPTION_SUFFIX}"
readonly POLLER_URL="https://${FUNCTION_APP}.azurewebsites.net/api/media/live-room"

# Use a dedicated staging resource group. Existing resources are reused only after their
# staging identity and Flex/Storage settings pass these checks.
if GROUP_JSON="$(az group show --name "$RESOURCE_GROUP" --output json 2>/dev/null)"; then
  jq -e --arg location "$LOCATION" '
    ((.location | ascii_downcase) == $location) and
    .tags.project == "Factsport" and
    .tags.environment == "staging" and
    .tags.component == "live-poller"
  ' <<<"$GROUP_JSON" >/dev/null ||
    fail "Existing $RESOURCE_GROUP is not tagged as this isolated Factsport staging poller group."
else
  az group create --name "$RESOURCE_GROUP" --location "$LOCATION" \
    --tags project=Factsport environment=staging component=live-poller \
    --output none
fi

if STORAGE_JSON="$(az storage account show --name "$STORAGE_ACCOUNT" --resource-group "$RESOURCE_GROUP" --output json 2>/dev/null)"; then
  jq -e --arg rg "$RESOURCE_GROUP" --arg location "$LOCATION" '
    (.resourceGroup == $rg) and
    ((.location | ascii_downcase) == $location) and
    (.kind == "StorageV2") and
    (.sku.name == "Standard_LRS") and
    (.allowBlobPublicAccess == false)
  ' <<<"$STORAGE_JSON" >/dev/null ||
    fail "Existing storage account does not match the required isolated Standard_LRS staging configuration."
else
  az storage account create \
    --name "$STORAGE_ACCOUNT" \
    --resource-group "$RESOURCE_GROUP" \
    --location "$LOCATION" \
    --sku Standard_LRS \
    --kind StorageV2 \
    --allow-blob-public-access false \
    --min-tls-version TLS1_2 \
    --tags project=Factsport environment=staging component=live-poller \
    --output none
fi

APP_CONFIG=""
if az functionapp show --name "$FUNCTION_APP" --resource-group "$RESOURCE_GROUP" --output none 2>/dev/null; then
  APP_CONFIG="$(az functionapp show --name "$FUNCTION_APP" --resource-group "$RESOURCE_GROUP" --query properties.functionAppConfig --output json)"
  jq -e '
    (.runtime.name == "node") and
    (.runtime.version == "24") and
    all((.scaleAndConcurrency.alwaysReady // [])[]; .name=="http" or .name=="function:pollActiveLiveRoom")
  ' <<<"$APP_CONFIG" >/dev/null ||
    fail "Existing Function App is not the expected Node 24 Flex app with reviewed warm groups."
else
  az functionapp create \
    --resource-group "$RESOURCE_GROUP" \
    --name "$FUNCTION_APP" \
    --storage-account "$STORAGE_ACCOUNT" \
    --flexconsumption-location "$LOCATION" \
    --runtime node \
    --runtime-version 24 \
    --functions-version 4 \
    --maximum-instance-count 10 \
    --disable-app-insights false \
    --https-only true \
    --tags project=Factsport environment=staging component=live-poller \
    --output none
  APP_CONFIG="$(az functionapp show --name "$FUNCTION_APP" --resource-group "$RESOURCE_GROUP" --query properties.functionAppConfig --output json)"
  jq -e '
    (.runtime.name == "node") and
    (.runtime.version == "24") and
    (((.scaleAndConcurrency.alwaysReady // []) | length) == 0)
  ' <<<"$APP_CONFIG" >/dev/null ||
    fail "Created Function App did not report Node 24 Flex with zero Always Ready instances."
fi

SYNC_TOKEN="$(az functionapp config appsettings list \
  --name "$FUNCTION_APP" --resource-group "$RESOURCE_GROUP" \
  --query "[?name=='FACTSPORT_LIVE_SYNC_TOKEN'].value | [0]" --output tsv 2>/dev/null || true)"
if [[ ! "$SYNC_TOKEN" =~ ^[A-Za-z0-9._-]{32,4096}$ ]]; then
  SYNC_TOKEN="$(openssl rand -hex 32)"
fi

# The same random secret is stored in the staging Function App and GitHub Actions.
# It is never printed or committed.
printf '%s' "$SYNC_TOKEN" | gh secret set FACTSPORT_LIVE_SYNC_TOKEN --repo "$REPO"

STORAGE_CONNECTION_STRING="$(az storage account show-connection-string \
  --name "$STORAGE_ACCOUNT" --resource-group "$RESOURCE_GROUP" \
  --query connectionString --output tsv)"
[[ -n "$STORAGE_CONNECTION_STRING" ]] || fail "Could not read the staging storage connection string."

az functionapp config appsettings set \
  --name "$FUNCTION_APP" \
  --resource-group "$RESOURCE_GROUP" \
  --settings \
    "AzureWebJobsStorage=$STORAGE_CONNECTION_STRING" \
    "DEPLOYMENT_STORAGE_CONNECTION_STRING=$STORAGE_CONNECTION_STRING" \
    "FACTSPORT_LIVE_SYNC_TOKEN=$SYNC_TOKEN" \
    "FACTSPORT_LIVE_INGEST_URL=$STAGING_INGEST_URL" \
  --output none

# Flex deployment authentication names this setting in functionAppConfig.
# Check only app-setting names so no connection strings or tokens are printed.
APP_SETTING_NAMES="$(az functionapp config appsettings list \
  --name "$FUNCTION_APP" --resource-group "$RESOURCE_GROUP" \
  --query '[].name' --output tsv)"
for required_setting in AzureWebJobsStorage DEPLOYMENT_STORAGE_CONNECTION_STRING; do
  printf '%s\n' "$APP_SETTING_NAMES" | grep -Fxq -- "$required_setting" ||
    fail "Function App is missing required setting: $required_setting"
done

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
PACKAGE_DIR="$TMP_DIR/package"
mkdir -p "$PACKAGE_DIR/lib/live"
[[ -f "$FUNCTION_DIR/package-lock.json" ]] || fail "Poller package-lock.json is missing."
cp "$FUNCTION_DIR/host.json" "$FUNCTION_DIR/package.json" "$FUNCTION_DIR/package-lock.json" "$PACKAGE_DIR/"
cp -R "$FUNCTION_DIR/src" "$PACKAGE_DIR/src"
cp "$FUNCTION_DIR/../../../../lib/live/legacy-espn-summary.mjs" "$PACKAGE_DIR/lib/live/legacy-espn-summary.mjs"
cp "$FUNCTION_DIR/../../../../lib/live/public-match-clock.mjs" "$PACKAGE_DIR/lib/live/public-match-clock.mjs"
grep -Fq "../../../../../lib/live/legacy-espn-summary.mjs" "$PACKAGE_DIR/src/live-poller.js" ||
  fail "The poller no longer imports the canonical ESPN summary normalizer at the expected path."
sed -i "s#../../../../../lib/live/legacy-espn-summary.mjs#../lib/live/legacy-espn-summary.mjs#" "$PACKAGE_DIR/src/live-poller.js"
grep -Fq "../lib/live/legacy-espn-summary.mjs" "$PACKAGE_DIR/src/live-poller.js" ||
  fail "Could not rewrite the packaged ESPN summary normalizer path."

# Flex deployment receipts reported RemoteBuild=false. Build a ready-to-run ZIP with
# production dependencies instead of relying on deployment-side package installation.
printf 'Installing poller runtime dependencies into the Flex package...\n'
npm ci --omit=dev --prefix "$PACKAGE_DIR" --no-audit --no-fund
(cd "$PACKAGE_DIR" && node --input-type=module -e "await import('./lib/live/legacy-espn-summary.mjs'); await import('./src/live-poller.js'); console.log('Packaged live poller imports verified.')")
for dependency in @azure/functions @azure/data-tables @azure/storage-queue; do
  [[ -d "$PACKAGE_DIR/node_modules/$dependency" ]] ||
    fail "Poller runtime dependency was not installed: $dependency"
done

# umask 077 protects deployment credentials, but it also makes copied files private.
# The Functions host must be able to read the mounted ZIP as its runtime identity.
chmod -R a+rX "$PACKAGE_DIR"
chmod 644 "$PACKAGE_DIR/host.json"
HOST_JSON_MODE="$(stat -c '%a' "$PACKAGE_DIR/host.json")"
[[ "$HOST_JSON_MODE" == "644" ]] ||
  fail "Packaged host.json must be readable by the Functions host (expected mode 644, got $HOST_JSON_MODE)."

(
  cd "$PACKAGE_DIR"
  zip -q -r "$TMP_DIR/factsport-live-poller.zip" host.json package.json package-lock.json src lib node_modules
)
printf 'Deploying the self-contained Flex package...\n'
az functionapp deployment source config-zip \
  --resource-group "$RESOURCE_GROUP" \
  --name "$FUNCTION_APP" \
  --src "$TMP_DIR/factsport-live-poller.zip" \
  --output none

# Retry the documented trigger-sync API after package deployment.
printf 'Synchronizing Azure Functions triggers...\n'
SYNC_TRIGGER_URL="https://management.azure.com/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Web/sites/${FUNCTION_APP}/syncfunctiontriggers?api-version=2016-08-01"
TRIGGER_SYNC_OK=0
for attempt in $(seq 1 12); do
  if az rest --method post --url "$SYNC_TRIGGER_URL" --output none 2>/dev/null; then
    TRIGGER_SYNC_OK=1
    break
  fi
  sleep 5
done
[[ "$TRIGGER_SYNC_OK" == "1" ]] ||
  fail "Azure Functions trigger synchronization failed after package deployment. No live room was activated."

# Confirm trigger metadata exposes all three deployed functions before testing HTTP.
printf 'Checking registered Azure Functions...\n'
FUNCTIONS_READY=0
for attempt in $(seq 1 12); do
  FUNCTION_NAMES="$(az functionapp function list \
    --resource-group "$RESOURCE_GROUP" --name "$FUNCTION_APP" \
    --query '[].name' --output tsv 2>/dev/null || true)"
  FUNCTIONS_READY=1
  for required_function in liveRoomActivity pollActiveLiveRoom recoverStalledLiveRoomPolls; do
    if ! printf '%s\n' "$FUNCTION_NAMES" | grep -Eq "(^|/)$required_function$"; then
      FUNCTIONS_READY=0
    fi
  done
  [[ "$FUNCTIONS_READY" == "1" ]] && break
  sleep 5
done
[[ "$FUNCTIONS_READY" == "1" ]] ||
  fail "Azure trigger sync returned success, but the expected poller functions were not registered."

# Authenticated deactivate with a fresh UUID checks the HTTP route and Table Storage
# without creating a lease, fetching ESPN, or touching a real match.
MATCH_ID="$(node -p "require('node:crypto').randomUUID()")"
LEASE_ID="$(node -p "require('node:crypto').randomUUID()")"
HEALTH_BODY="$(jq -cn --arg match "$MATCH_ID" --arg lease "$LEASE_ID" \
  '{action:"deactivate",matchId:$match,leaseId:$lease}')"
HEALTH_BODY_FILE="$TMP_DIR/poller-health.json"
printf '%s' "$HEALTH_BODY" > "$HEALTH_BODY_FILE"
chmod 600 "$HEALTH_BODY_FILE"
CURL_CONFIG="$TMP_DIR/poller-health.curl"
printf 'url = "%s"\nrequest = "POST"\nheader = "Authorization: Bearer %s"\nheader = "Content-Type: application/json"\ndata-binary = "@%s"\n' \
  "$POLLER_URL" "$SYNC_TOKEN" "$HEALTH_BODY_FILE" > "$CURL_CONFIG"
chmod 600 "$CURL_CONFIG"
HEALTH_STATUS="000"
for attempt in $(seq 1 12); do
  HEALTH_STATUS="$(curl --config "$CURL_CONFIG" --silent --show-error --max-time 15 \
    --output "$TMP_DIR/poller-health-response.txt" --write-out '%{http_code}' || true)"
  [[ "$HEALTH_STATUS" == "204" ]] && break
  sleep 4
done
HEALTH_ERROR="$(jq -r 'if type == "object" then (.reason // .error // empty) else empty end' \
  "$TMP_DIR/poller-health-response.txt" 2>/dev/null || true)"
[[ -n "$HEALTH_ERROR" ]] || HEALTH_ERROR="no sanitized JSON error was returned"
[[ "$HEALTH_STATUS" == "204" ]] ||
  fail "Authenticated staging poller/Table smoke did not return 204 (HTTP $HEALTH_STATUS; $HEALTH_ERROR). No live room was activated."

# Deploy the app Worker with the shared secret and URL wired in, but keep Azure primary off.
jq -cn --arg url "$POLLER_URL" \
  '{live_poller_url:$url,enable_azure_live_primary:"false"}' |
  gh workflow run v2-app-staging.yml \
    --repo "$REPO" \
    --ref "$BRANCH" \
    --json

printf 'Staging poller prepared: %s\n' "$POLLER_URL"
printf 'Factsport app staging workflow dispatched with Azure primary disabled.\n'
printf 'Next: verify an active linked fixture, poll freshness, ingest latency, and the 90-second fallback before a separate dispatch enables Azure primary.\n'
