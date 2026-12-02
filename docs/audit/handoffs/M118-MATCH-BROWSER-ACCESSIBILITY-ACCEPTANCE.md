# M118 — Match browser accessible back control

**Date:** 2026-12-01  
**Branch:** `refactor/factsport-v2`  
**Source head:** `d7e5faafb993dc75b129553f50f1024c1233b545`  
**Status:** Staging route and viewport acceptance passed; broad provider coverage and full Media release acceptance remain open.

## Finding and correction

Protected visual audit run [46665431066](https://github.com/MketyDigital/Factsport/actions/runs/46665431066) rendered `/matches` at 320px and 1440px and captured 38 page/viewport states. Its only serious axe finding was an unnamed icon-only back link on `/matches`. A previous route smoke 404 was transient: the later visual audit and page checks returned HTTP 200.

Added a screen-reader name to the back control, hid its decorative chevron from the accessibility tree, and added a regression assertion in the Media navigation suite. Display and navigation intent are unchanged.

## Verification evidence

Exact source head `d7e5faafb993dc75b129553f50f1024c1233b545` passed isolated verification [46692949570](https://github.com/MketyDigital/Factsport/actions/runs/46692949570), native Cloudflare build [46692949518](https://github.com/MketyDigital/Factsport/actions/runs/46692949518), and protected staging [46692949945](https://github.com/MketyDigital/Factsport/actions/runs/46692949945). Staging rendered all 38 page/viewport states; axe reported zero serious findings. The `/matches` captures at 320px and 1440px were inspected and showed readable content without horizontal overflow.

Staging contained one visible fixture. These results validate the tested routes and responsive states, not competition breadth, live provider freshness, match lifecycle correctness, or production load.

## Remaining acceptance

- Populate and verify representative competitions and current live/finished fixtures.
- Complete full keyboard and screen-reader journeys across the public Media routes; inspect the remaining axe findings at all viewports.
- Measure browser performance and review real social crawler output, canonical/structured metadata, public rights, AdSense eligibility, and the separate V2 backup/restore and production rollback gates.
- Keep Media production cutover blocked until the complete Media go/no-go package passes.

No production route, DNS, data, provider, or ad configuration changed in this milestone.
