#!/usr/bin/env bash
set -euo pipefail
if [ -n "$FACTSPORT_SOCIAL_DISPATCH_TOKEN" ] && [ "$EXPECTED_DISPATCHER" = true ]; then
  EXPECTED_CANARY=false
  EXPECTED_CLAIM=404
  MODE="${FACTSPORT_STAGING_SOCIAL_CANARY_MODE:-off}"
  EXPECTED_RELEASE=false
  if [ "$MODE" = facebook-telegram ] || [ "$MODE" = release-prepared ]; then
    EXPECTED_CANARY=true
    EXPECTED_CLAIM=400
  fi
  if [ "$MODE" = release-prepared ]; then EXPECTED_RELEASE=true; fi
  STATUS="$(curl -sS --max-time 30 -o /tmp/factsport-article-canary-probe.json -w '%{http_code}' -X POST -H "Authorization: Bearer $FACTSPORT_SOCIAL_DISPATCH_TOKEN" -H 'Content-Type: application/json' --data '{"probe":true}' "$BASE/api/internal/social/claim")"
  [ "$STATUS" = 200 ] && jq -e --argjson canary "$EXPECTED_CANARY" --argjson release "$EXPECTED_RELEASE" '.status=="probe" and .identityOk==true and .runtimeEnabled==$canary and .canaryOnly==$canary and .releasePrepared==$release' /tmp/factsport-article-canary-probe.json >/dev/null || { echo "::error::Article canary mode not confirmed."; exit 1; }
  # A prepared release must be verified read-only; never issue an ordinary claim.
  if [ "$EXPECTED_RELEASE" = true ]; then
    echo "Article release prepared; ordinary dispatch held by database switch. No provider request made."
    exit 0
  fi
  STATUS="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $FACTSPORT_SOCIAL_DISPATCH_TOKEN" -H 'Content-Type: application/json' --data '{"limit":1}' "$BASE/api/internal/social/claim")"
  [ "$STATUS" = "$EXPECTED_CLAIM" ] || { echo "::error::Unscoped article claim not rejected."; exit 1; }
  echo "Article claim mode verified; ordinary queue drain denied. No provider request made."
fi
