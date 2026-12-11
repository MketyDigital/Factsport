# M182 — Sports recovery and Media operational acceptance

Date: 2026-12-11. Branch: refactor/factsport-v2. Production remains unchanged.

## Observed recovery

The [freshness receipt](https://github.com/MketyDigital/Factsport/actions/runs/48746526121) at 08:38:23 UTC confirmed 354 matches, six populated competitions, 67 finished (up from 30), 190 overdue (down from 227), and 37 canonical Football-data final row updates since reactivation. All remaining overdue rows are 7–45 days old. The restricted read-only candidate receipt found 83 new observations, 67 stable candidates, 16 overdue candidates, zero overdue stable unlinked unsettled candidates, and zero settled candidates. This establishes actual scheduled result ingestion; historical recovery and coverage remain open. Commit b8bbc8f passed 447 engine tests, native build, authenticated result preview, and [persistent writer deployment](https://github.com/MketyDigital/Factsport/actions/runs/48746526078), preserving tokens and no-Cron configuration.

## Parallel acceptance

The existing app staging run 48744122088 established configured Entra start/PKCE, editorial runtime, R2, stable AI master key, dedicated social dispatcher Hyperdrive, and connected Azure poller with primary false. New GitHub operational smoke uses existing shared secrets to verify both deployed endpoints without a new deployment: anonymous deny, authenticated validation, random no-room deactivate/Table check, and all three AI candidate-selection dry-runs. It does not activate a real poller room, call the AI provider, write an editorial draft, or dispatch social posts. Do not print credentials or private candidate IDs.

## Open owner gates

- Keep the single sports scheduler enabled; measure historical two-observation recovery, competition/schedule import receipts, and real linked active fixtures.
- Exercise real Azure polling, ingest, fallback and recovery before enabling staging live-primary. A no-room smoke is not a live-match test.
- Sign in at /media-login with owner Entra account; confirm roles and editorial dual control. No bypass or broad grants.
- Configure AI provider through /admin/settings/ai only. Review an owner-approved real draft, evidence and spend; AI Logic App remains disabled until acceptance.
- Social delivery only to an approved controlled destination; keep automatic posting disabled. Verify media rights, idempotency and receipt reconciliation.
- Azure backup/PITR isolated restore, legal/consent/SEO, rollback plan and explicit owner production release gate. Media before TV before Prediction; preserve existing Predict service.
