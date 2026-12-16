# System-wide team crest and verified H2H coverage

Owner report (2026-12-16): future fixtures for familiar clubs missing crests across competitions; standings without crests; H2H unavailable. Treat these as open production acceptance issues, not a cup-only repair.

M377 production repair receipt: 37/44 missing slots repaired, 17/20 for the current day's three cups, zero broken delivered images. 22 local slots + 15 ESPN-derived slots. That receipt does not establish global coverage.

M380: shared crest resolver uses exact club identity, same-country and UEFA club competition evidence, and separate national competition evidence; rejects conflicting countries, team IDs, reserve and gender variants. Reader queries use scalar JSON text (Hyperdrive fetch_types:false), standings consume same resolver, H2H source failures isolated. M381: compact standings crest rendering, verify statusless ESPN historical candidate records by exact event summary (never treat listing alone as final), bounded public audit.

M382: read-only inventory of missing crest positions across all actual recorded supported competition-days (previous 2 days, future 35 days), then repair only each affected group using existing restricted schedule writer. Preserve nonempty stored logos, exact fixture identity guards, no score/result/settlement changes, no permission/schema modifications. Day windows and receipts are bounded, unknown competition names are reported rather than silently guessed. No legacy archive import.

Acceptance: source and disposable DB checks, guarded production version upload/activation with exact active baseline and binding parity, actual public fixture pages (35-day pagination), ten standings tables and bounded image delivery checks, sampled H2H page content. Unknown clubs without verified sources or matches with no verifiable prior meeting are explicit gaps; no invented logos or results. Separate data coverage from release execution. H2H sampled acceptance is not proof of full history, and coverage horizon is not an unlimited historical backfill. Keep existing Azure/social/editorial/community settings and active version rollback safety. 
