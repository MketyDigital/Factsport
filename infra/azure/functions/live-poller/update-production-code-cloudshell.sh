#!/usr/bin/env bash
# Code-only update of the already-running Azure live poller. No settings,
# secrets, scaling plans, DNS or application Worker are changed.
set -euo pipefail
umask 077
: "${FACTSPORT_LIVE_POLLER_CODE_UPDATE:?Set FACTSPORT_LIVE_POLLER_CODE_UPDATE=YES}"
[[ "$FACTSPORT_LIVE_POLLER_CODE_UPDATE" == YES ]]
[[ "$(git remote get-url origin)" =~ MketyDigital/Factsport(\.git)?$ ]]
[[ -z "$(git status --porcelain)" ]]
root="$(git rev-parse --show-toplevel)"
cd "$root"
rg=rg-factsport-v2-live-staging
subscription="$(az account show --query id -o tsv)"
suffix="$(printf '%s' "$subscription" | tr -d '-' | cut -c1-8 | tr '[:upper:]' '[:lower:]')"
app="factsportv2stg$suffix"
az group show -n "$rg" -o json | jq -e '.tags.project=="Factsport" and .tags.component=="live-poller" and .tags.environment=="staging"' >/dev/null
az functionapp show -g "$rg" -n "$app" -o json | jq -e --arg n "$app" '.name==$n and .properties.functionAppConfig.runtime.name=="node" and .properties.functionAppConfig.runtime.version=="24"' >/dev/null
dir=infra/azure/functions/live-poller
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/package/lib/live"
cp "$dir/host.json" "$dir/package.json" "$dir/package-lock.json" "$tmp/package/"
cp -R "$dir/src" "$tmp/package/src"
cp lib/live/legacy-espn-summary.mjs lib/live/public-match-clock.mjs "$tmp/package/lib/live/"
sed -i 's#../../../../../lib/live/legacy-espn-summary.mjs#../lib/live/legacy-espn-summary.mjs#' "$tmp/package/src/live-poller.js"
grep -Fq "minute: String(normalized.displayClock" "$tmp/package/src/live-poller.js"
npm ci --omit=dev --prefix "$tmp/package" --no-audit --no-fund
# Validate the exact packaged dependency graph before touching Azure.
(cd "$tmp/package" && node --input-type=module -e "await import('./lib/live/legacy-espn-summary.mjs'); await import('./src/live-poller.js'); console.log('Packaged live poller imports verified.')")
find "$tmp/package/src" -name '*.js' -exec node --check {} \\;
chmod -R a+rX "$tmp/package"
(cd "$tmp/package" && zip -q -r "$tmp/live-poller.zip" host.json package.json package-lock.json src lib node_modules)
az functionapp deployment source config-zip -g "$rg" -n "$app" --src "$tmp/live-poller.zip" --output none
sync="https://management.azure.com/subscriptions/$subscription/resourceGroups/$rg/providers/Microsoft.Web/sites/$app/syncfunctiontriggers?api-version=2016-08-01"
ok=0
for i in $(seq 1 12); do
 if az rest --method post --url "$sync" --output none 2>/dev/null; then ok=1;break;fi
 sleep 5
done
[[ "$ok" == 1 ]]
ok=0
for i in $(seq 1 12); do
 names="$(az functionapp function list -g "$rg" -n "$app" --query '[].name' -o tsv 2>/dev/null||true)"
 if printf '%s\n' "$names"|grep -Eq '(^|/)liveRoomActivity$' && printf '%s\n' "$names"|grep -Eq '(^|/)pollActiveLiveRoom$' && printf '%s\n' "$names"|grep -Eq '(^|/)recoverStalledLiveRoomPolls$'; then ok=1;break;fi
 sleep 5
done
[[ "$ok" == 1 ]]
printf 'Azure live poller minute-signature code deployed from %s; trigger registration verified. No settings changed.\n' "$(git rev-parse HEAD)"
