#!/usr/bin/env bash
# Coordinated staging-only credential migration; no new Azure resources.
set -euo pipefail
set +x
umask 077
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
cd "$ROOT"
fail(){ echo "STOP: $*" >&2; exit 1; }
[[ "${FACTSPORT_CONFIRM_STANDARD_RECOVERY:-}" == RECOVER-AND-STAGE-DISABLED ]] || fail "Explicit coordinated staging credential recovery approval required."
for cmd in az jq python3 zip gh curl openssl git stat; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
[[ "$(git branch --show-current)" == refactor/factsport-v2 && -z "$(git status --porcelain)" ]] || fail "Use the clean reviewed refactor branch."
az account show --query state -o tsv | grep -Fxq Enabled || fail "Azure CLI subscription unavailable."
gh auth status --hostname github.com >/dev/null 2>&1 || fail "GitHub CLI not authenticated; run gh auth login --hostname github.com --web --git-protocol https."
gh repo view MketyDigital/Factsport --json viewerPermission --jq .viewerPermission | grep -Eq '^(ADMIN|MAINTAIN)$' || fail "GitHub repository administration access required for temporary secret handoff."
az logicapp deployment source config-zip --help >/dev/null || fail "Azure CLI Logic Apps Standard extension required."
# Run all read-only checks before initiating any scheduler interruption.
bash "$HERE/inspect-logic-standard-staging.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
chmod 700 "$TMP"
export FACTSPORT_STANDARD_HANDOFF_PATH="$TMP/credentials.json"
# Existing tested M181 procedure: verify Workers, generate tokens, confirm,
# disable/drain Consumption, rotate Worker secrets, redeploy source Disabled,
# probe all five endpoints, restore source Enabled, then write local handoff.
echo "Coordinated recovery will briefly interrupt the staging sports scheduler."
echo "Existing Consumption will be restored before Standard deployment. Neither Standard workflow will be enabled."
bash "$HERE/recover-media-sports-staging-cloudshell.sh"
[[ -s "$FACTSPORT_STANDARD_HANDOFF_PATH" ]] || fail "Recovery not completed/approved; no Standard deployment."
az resource show -g rg-factsport-v2-staging -n la-factsport-media-sports-sync-staging --resource-type Microsoft.Logic/workflows --query properties.state -o tsv | grep -Fxq Enabled || fail "Consumption was not restored. Do not deploy Standard."
echo "Consumption restored. Staging both Standard workflows Disabled using the synchronized credentials."
FACTSPORT_CONFIRM_STANDARD_STAGE=DEPLOY-BOTH-DISABLED bash "$HERE/deploy-logic-standard-staging-disabled.sh"
echo "COORDINATED STANDARD STAGING COMPLETE. Keep Standard disabled until separately accepted cutover."
