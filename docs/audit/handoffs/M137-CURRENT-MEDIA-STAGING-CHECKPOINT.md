# M137 — Current Media staging checkpoint and remaining release work

Date: 2026-12-06  
Branch: `refactor/factsport-v2`  
Scope: staging-only evidence after the Azure Logic Apps scheduler handoff and the latest protected Cloudflare Worker staging deployment.

## Verified since the prior checkpoint

- Commit `f99b1f067de04b8385bd090a460cd090450ab87b` is deployed to the separate protected staging Worker by workflow run [47650364706](https://github.com/MketyDigital/Factsport/actions/runs/47650364706). The run passed regression checks, TypeScript, native vinext build, Hyperdrive preflight, deny-by-default route probes and the browser audit. Its staging deployment did not change production routes or DNS.
- The browser audit captured 40 page/viewport states and recorded zero serious axe findings. The screenshots are in the short-lived workflow artifact [factsport-media-visual-f99b1f067de04b8385bd090a460cd090450ab87b](https://github.com/MketyDigital/Factsport/actions/runs/47650364706/artifacts/15988292042) (expires 2026-12-13).
- The visual code change adds shared newsroom/highlights card depth, restrained hover motion, visible keyboard focus and reduced-motion support. This is a verified incremental treatment, not a complete redesign of every Media surface.
- The protected read-only staging data inventory from the same run reports 354 matches across six competitions; 1 LIVE and 10 FT; 4 source updates within six hours; 207 source updates older than 24 hours; 209 overdue scheduled matches; latest source update 2026-12-06 12:38:26 UTC (91 seconds old at probe time). It reports one provider in the current provider inventory. Standings and player-stat snapshots each contain 96 and 60 rows and were updated at 2026-12-06 08:42:46 UTC.
- The Azure staging Logic App was enabled after Cloudflare schedule arrays were retired and verified empty. Its first run succeeded. The staging owner is now the single schedule owner; further cycles and source-specific match update evidence remain necessary.

- The owner-provided Azure Cloud Shell screenshot shows 30 consecutive Logic App runs, each marked `Succeeded`, from 2026-12-06 12:54:37 UTC through 13:23:52 UTC. This confirms repeated workflow-level success; action-level receipts and per-writer response summaries have not yet been checked. Do not expose action inputs/outputs while inspecting run details because those may contain bearer credentials.

## Interpretation

The recent write proves that staging is active, and the LIVE/FT counts prove recognized live and finished lifecycle values are present. The aggregate does not prove that both ESPN and football-data.org are represented as active fixture providers, that those records are correctly linked, or that linked live events and final scores reconcile across sources. The one-provider count and overdue scheduled population remain data acceptance blockers.

M135's source review also identified an unimplemented legacy behavior: a football-data.org score/status fallback for genuinely unmatched fixtures and a final-score verification path for FD-origin matches, including ESPN-linked rows. The current staging Logic App calls the ESPN live writer, fixture/snapshot writers, and schedule importer; it does not yet provide that FD score/final-verification writer. Preserve the legacy behavior while correcting its unsafe score defaults, fuzzy-linking and non-atomic write hazards.

## Media gates still open

1. Observe at least two more Logic App cycles and inspect protected aggregate data after each; confirm active ESPN linkage/provider coverage, freshness distribution, and real live-to-finished transitions without score regression.
2. Implement and validate the safe football-data.org unmatched-live fallback and final-score discrepancy receipts before claiming dual-source parity.
3. Finish the full page-by-page redesign and responsive/keyboard/screen-reader/performance/crawler review. The 40-state browser run and zero serious axe findings are useful coverage, not a complete redesign or a complete accessibility acceptance.
4. Finish owner-only Media administrator enrollment. One identity was created for staging testing and two approved administrators are not registered. The current sign-in page has no Factsport-owned enrollment route; an External ID signup alone does not link a Factsport user or grant a role. Continue to require the exact issuer+subject link and explicit active `media_admin` membership. Do not auto-link by an unverified email, put the approved addresses in this public repository, or claim any of the three administrators is active until verified.
5. Keep social provider credentials and external publishing disabled until the owner reviews channel authorization and a controlled delivery receipt; no public post has been sent.
6. Complete public-content/media-rights review, owner AdSense/policy/legal/consent acceptance, V2 database restore rehearsal, route separation, production rollback/cutover acceptance, and explicit production deployment authorization.

## Production boundary

No production database, schedule, route, DNS, social channel, or public content was changed by this checkpoint. The current staging evidence does not authorize production cutover. Keep the existing Prediction service and `predict.factsport.com` unchanged.
