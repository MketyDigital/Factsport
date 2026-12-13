#!/usr/bin/env bash
set -euo pipefail
if [ -n "$FACTSPORT_SOCIAL_DISPATCH_TOKEN" ] && [ "$EXPECTED_DISPATCHER" = true ]; then
  EXPECTED_CANARY=false
  EXPECTED_CLAIM=404
  if [ "${FACTSPORT_STAGING_SOCIAL_CANARY_MODE:-off}" = facebook-telegram ]; then
    EXPECTED_CANARY=true
    EXPECTED_CLAIM=400
  fi
  STATUS="$(curl -sS --max-time 30 -o /tmp/factsport-article-canary-probe.json -w '%{http_code}' -X POST -H "Authorization: Bearer $FACTSPORT_SOCIAL_DISPATCH_TOKEN" -H 'Content-Type: application/json' --data '{"probe":true}' "$BASE/api/internal/social/claim")"
  [ "$STATUS" = 200 ] && jq -e --argjson canary "$EXPECTED_CANARY" '.status=="probe" and .identityOk==true and .runtimeEnabled==$canary and .canaryOnly==$canary' /tmp/factsport-article-canary-probe.json >/dev/null || { echo "::error::Article canary mode not confirmed."; exit 1; }
  STATUS="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $FACTSPORT_SOCIAL_DISPATCH_TOKEN" -H 'Content-Type: application/json' --data '{"limit":1}' "$BASE/api/internal/social/claim")"
  [ "$STATUS" = "$EXPECTED_CLAIM" ] || { echo "::error::Unscoped article claim not rejected."; exit 1; }
  echo "Article claim mode verified; ordinary queue drain denied. No provider request made."
fi

