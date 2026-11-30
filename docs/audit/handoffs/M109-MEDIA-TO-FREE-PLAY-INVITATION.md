# M109 — Media invitation to the free-play experience

**Date:** 2026-11-30
**Branch:** `refactor/factsport-v2`
**Status:** source change prepared; exact-head build, CI and staging acceptance are still open. No production cutover.

## Scope and owner direction

The owner wants a discoverable route from Media to Prediction only for the free-to-play experience, while preserving the separate `predict.factsport.com` host and keeping the AdSense Media surface clean. This checkpoint adds one invitation on `/matches`, a route that `lib/adsense-policy.ts` already excludes from ad eligibility. It does not add Prediction UI, prediction submission, account links or paid-product promotion to Media pages.

Google publisher-policy guidance treats page content as including links to other sites or apps, and restricts ads on online-gambling content. A nofollow attribute or a separate domain cannot guarantee AdSense acceptance. The invitation is therefore limited to a clearly labelled, no-entry-fee/no-stake/no-prize free-play path on a Media route that is not ad-eligible. Treat publisher eligibility as an external review gate, not a result of this implementation.

## Source changes

- `app/matches/page.tsx`: show the invitation only when the environment binding says `production`, request host is exactly `factsport.com`, and configured private product host resolves exactly to `predict.factsport.com`. Destination is the dedicated `https://predict.factsport.com/free-play` route and the external link uses `nofollow noopener noreferrer`.
- `app/free-play/layout.tsx`, `app/free-play/page.tsx`, `app/free-play/rules/page.tsx`, `app/free-play/privacy/page.tsx`: add private-host-gated, noindex free-play entry, rules and privacy surfaces. The entry explains that browsing needs no account/email and the first submission requests email. Rules state no entry fee, stake, cash prize or paid-membership eligibility.
- `app/page.tsx`: route the private Predict homepage's free-play shortcut to `/free-play` before the visitor enters the fixture/submission flow.
- `app/components/PublicPredictionSubmit.tsx`: link the submission consent to the dedicated free-play rules and privacy notice; use safe new-tab link attributes.
- `app/api/prediction/submit/route.ts`: increment the recorded free-play rules acceptance version so new submissions accept the new dedicated notice.

## Boundaries and unresolved acceptance

- `/matches` is excluded from `isAdSenseEligiblePath`; no ad code is introduced. The CTA is not on the homepage or news/article routes that may eventually carry ads.
- Google may assess the linked destination and the wider site. `nofollow` is not a policy exemption and does not promise publisher approval.
- Existing anonymous submission remains subject to its dedicated Prediction feature/API/database gate. This source change does not enable the feature flag, apply migrations, change prizes or entitlements, or prove that a production endpoint accepts submissions.
- The privacy notice explicitly leaves controller contact and precise retention details as a production activation gate. Owner/legal review and exact public details are still needed before enabling production free entry.
- All public Media routes, match data, CMS, player, social distribution, studio, SEO and AdSense approval gates remain separately open in P3/M8/P10.

## Verification, operations and rollback

- The exact M109 source head `24e8822ad36de4ac107754bec88ecdc6e053c872` passed isolated verification run [46386633144](https://github.com/MketyDigital/Factsport/actions/runs/46386633144), including the engine regression suite, TypeScript, anonymous-prediction/consent contract, migration inventory and critical Media source checks.
- The following M110 head also passed the native Worker build and protected staging deny-by-default deployment checks; see [46387194429](https://github.com/MketyDigital/Factsport/actions/runs/46387194429) and [46387194454](https://github.com/MketyDigital/Factsport/actions/runs/46387194454). This later run includes M109 source but does not exercise the real free-play first-submit/browser journey.
- `git diff --check` passed locally. No production deploy, DNS change, database write, provider setup or AdSense change was performed.
- Rollback is to revert this checkpoint's source commit, removing the `/matches` invitation and the new free-play information routes. Keep the prior submission rules version available for audit; do not overwrite accepted version history.
- Next: verify these routes on protected staging and exact host bindings; confirm the private landing, match browse, first-submit/email, cookie, optional marketing, rule acceptance and fail-closed database/API paths. Then continue P3/M74 Media completeness and review all source handoffs against the release checklist.

## Status

**INVENTORIED / SOURCE PREPARED** — not runtime verified, not release approved, and not cut over.
