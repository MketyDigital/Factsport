# M261 — Approved daily editorial article routing

## Baseline

M260 PR 327 merged at `04720f60fc1314bfa8a2cb1380044107868eaaf4`. Owner Azure Cloud Shell receipt: corrected six-workflow package exact parity, sports-sync enabled, five Media/other workflows disabled, article scheduler authenticated HTTP 200 with disabled gates, sports-sync run started 2026-12-13T12:49:49.850927Z and succeeded at 12:49:57.2304965Z. Nested sports action receipts remain separate.

## Candidate

Migration 0070 defines independent morning-preview/evening-roundup destination preferences. All routes start off; cover required by default. No existing match/daily routes changed. Explicit admin controls require social_admin and audit changes. Buffer, direct Meta and independently mapped Telegram public slots only; mixed legacy Telegram group and Make remain excluded from automatic article routing. No copied or invented credentials. Cross-provider duplicate destinations (e.g. Meta/Buffer Facebook) require explicit operator mapping verification.

On first human-approved publication of an automated daily digest, read its durable generation ledger to identify exact kind/day (not editable title/tag), confirm public release view, and plan only enabled routes on enabled/ready public channels. No automatic backfill, subsequent editorial revisions, individual match previews, match analysis, private Pro Slip, or provider requests. A 48-hour WAT matchday window is a conservative proposed freshness bound. Use the canonical Factsport article link and title. A cover-required route needs a rights-approved published JPEG/PNG hero, verified media capability, and <=5 MiB; never silently downgrade to text. Explicit text-only routes are supported. Matchday/kind/channel idempotency keys prevent auto duplicates across retry and revision. Previously existing non-cancelled article/channel publications are skipped. Queue and audit are written in the same transaction as the first published release using the existing social outbox; no new scheduler.

Claim and deliver recheck enabled automatic route and existing release eligibility; standalone manual posts remain independent. Disabling a route stops queued jobs at claim or provider handoff, but cannot recall in-flight provider requests. Cover preferences affect new jobs, not old queued assets. No automatic provider activation. Migration 0070 must be applied and verified before enabling execution on code that references the new schema. Source/disposable DB CI, browser acceptance, fresh staging deployment, provider acceptance, and live Azure executions are pending. Advanced artwork, legacy preference acceptance, private Pro Slip, daily fixtures/results and production cutover remain separate.

## Validation

Pure planner tests cover provenance, kind, matchday, destination conflicts, idempotency and cover requirements. Disposable PostgreSQL script checks default-off route rows and grants, including revocation of the enabled-route projection after disabling. No production migration, deployment, provider call or paid generation performed by this PR.

## Follow-up: scheduled individual-match articles (M491)

Migration 0079 adds exact system attestation for new scheduled individual previews and match analyses. Apply and verify 0079 before running application code that uses the unified article attestation view. Previously reviewed articles and daily releases retain their existing paths. Individual release requires the unchanged first draft, matching evidence and a verified generated hero; recovery is limited to two hours and does not regenerate the text. A released article keeps its original creation date and remains pending admin review.

Individual shares use the `news_article` policy: a short summary and canonical link, no cover, and only enabled, ready public destinations from the daily route union. Claim and delivery both check the exact released revision and the route. No destination is enabled by this change; do not resume paused destinations or replay unknown provider outcomes. Validate the daily and match editorial fixtures in the disposable PostgreSQL workflow before staging acceptance.

A disposable native PostgreSQL 18.1 rehearsal applied all 80 migrations and passed the daily and match editorial fixtures. A separate upgrade from 0078 preserved an existing daily attestation and scheduled share and passed the match fixture. This was local verification, not GitHub Actions CI or staging acceptance.

The Worker named `factsport-v2-staging` serves production (M490); do not use its name or the legacy staging workflow as evidence of isolation. For pre-production acceptance, verify separate Worker, PostgreSQL, and R2 bindings, with no production scheduler or live social credentials. Apply and verify 0079 there first. Exercise one fresh preview and one fresh analysis and check original publication dates, pending admin review, and exact-revision queue eligibility without sending to providers. Keep production migration and deployment as separate, explicit steps.
