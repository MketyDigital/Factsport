#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATE="$SCRIPT_DIR/logic-app-media-ai-staging-disabled.json"
RESOURCE_GROUP="${FACTSPORT_STAGING_RESOURCE_GROUP:-rg-factsport-v2-staging}"
PARAMETERS_FILE="$(mktemp)"
trap 'rm -f "$PARAMETERS_FILE"; unset AUTOMATION_TOKEN 2>/dev/null || true' EXIT
chmod 600 "$PARAMETERS_FILE"

command -v az >/dev/null || { echo "Azure CLI is required in Cloud Shell." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required in Cloud Shell." >&2; exit 1; }
az account show >/dev/null 2>&1 || { echo "Cloud Shell has no active Azure account context." >&2; exit 1; }
az group show --name "$RESOURCE_GROUP" >/dev/null 2>&1 || {
  echo "The staging resource group was not found: $RESOURCE_GROUP" >&2
  exit 1
}
[ -f "$TEMPLATE" ] || { echo "Missing Logic App template: $TEMPLATE" >&2; exit 1; }

read -r -p "Factsport staging Worker base URL (HTTPS origin only): " FACTSPORT_BASE_URL
[[ "$FACTSPORT_BASE_URL" =~ ^https://[A-Za-z0-9.-]+$ ]] || {
  echo "Enter the exact HTTPS origin printed by the staging app deployment; do not include a path." >&2
  exit 1
}
read -r -s -p "Paste the same FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN stored in GitHub Actions: " AUTOMATION_TOKEN
echo
[ "${#AUTOMATION_TOKEN}" -ge 32 ] && [ "${#AUTOMATION_TOKEN}" -le 4096 ] || {
  echo "The automation token must contain 32 to 4096 characters." >&2
  exit 1
}

# Keep the token out of command-line arguments, shell history and deployment output.
jq -n --arg baseUrl "$FACTSPORT_BASE_URL" --arg token "$AUTOMATION_TOKEN" \
  '{factsportBaseUrl:{value:$baseUrl},automationToken:{value:$token},enabled:{value:false}}' \
  > "$PARAMETERS_FILE"
unset AUTOMATION_TOKEN

DEPLOYMENT_NAME="factsport-media-ai-staging-$(date -u +%Y%m%d%H%M%S)"
STATE="$(az deployment group create \
  --name "$DEPLOYMENT_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --template-file "$TEMPLATE" \
  --parameters "@$PARAMETERS_FILE" \
  --only-show-errors \
  --query 'properties.provisioningState' -o tsv)"
[ "$STATE" = "Succeeded" ] || {
  echo "Azure deployment did not succeed (state: ${STATE:-unknown}). The Logic App remains disabled unless Azure reports otherwise." >&2
  exit 1
}
echo "AI Logic App deployed successfully in Disabled state. No AI drafts will run until the provider key is configured and the owner enables it after staging checks."
