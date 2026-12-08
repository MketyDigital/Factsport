# M141 — Media AI evidence and lineup accuracy

Date: 2026-12-08  
Branch: `refactor/factsport-v2`  
Status: source changes verified locally; no staging deployment or production cutover.

## Changes

- AI newsroom generation now asks each paragraph to cite exact canonical match field paths and scalar values, rather than only a match ID. The validator rejects unknown sources, unsupported paths, mismatched values, duplicate source IDs, duplicate field citations, missing paragraph evidence, and source snapshots that change during generation.
- The Enterprise and Assist adapters now pass the scheduler's output contract as an explicit system instruction when one is supplied. Manual Newsroom suggestions retain their existing editor-review flow.
- This establishes that the cited value existed in the canonical generation snapshot. It does not prove natural-language entailment, overall accuracy, or stylistic quality. Drafts stay unpublished and require human review.
- Match lineup rendering no longer assumes a 4-3-3 when formation data is missing or invalid. A pitch is drawn only when a valid ten-player formation and exactly eleven source-marked starters are present. Otherwise the page identifies positions as unconfirmed and displays the source-ordered player list. Missing home/away rosters no longer break the selector.
- Team selectors now have accessible names, disabled unavailable sides, and keyboard navigation. Starter/substitute lists preserve available shirt numbers and source positions.
- Match-detail status labels now use one shared live/scheduled/terminal classifier. While the stream initializes, the scoreboard uses the canonical database status; paused and suspended states remain distinguishable instead of appearing as an ordinary live match.

## Verification

- `npm run test:engine`: 390 passed, 0 failed.
- `npm run typecheck`: passed.
- `npm run build:vinext`: passed. Existing Vinext import-optimization, sourcemap, middleware-convention, and large-client-chunk warnings remain outside this change.
- `git diff --check`: passed.

## Release boundary

The full M74 match-center, homepage, tournament, share-card and cross-device acceptance remains open. This handoff does not establish provider/model access, paragraph entailment, article rights, live source quality, accessibility across all Media pages, AdSense approval, database restore, or rollback readiness. Keep the Media staging and cutover gate closed until the complete Media source scope and one consolidated acceptance run are ready.
