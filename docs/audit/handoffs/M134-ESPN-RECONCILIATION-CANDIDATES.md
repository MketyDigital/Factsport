# M134 — ESPN fixture-link review candidates

**Preview run:** 47412262957  
**Observed:** 2026-12-04 19:50 UTC  
**Scope:** staging database only; read-only reconciliation preview

## Preview result

The protected preview scanned 48 near-term staging fixtures and normalized 48 ESPN events. It found 20 unique one-to-one candidates, 0 ambiguous candidates and 28 events with no candidate. All 20 proposed fixture kickoffs matched the ESPN event kickoff exactly (0-minute delta).

The preview used the read-only runtime role, returned no match rows beyond the candidate report, and performed no writes. Its temporary protected Worker was removed after the run.

## Candidate mappings for owner review

| Competition | Staging fixture | Kickoff (UTC) | ESPN event ID | Kickoff delta |
|---|---|---:|---:|---:|
| La Liga | Alavés vs Espanyol | 2026-12-04 20:00 | 401882786 | 0 min |
| Premier League | Chelsea vs Liverpool | 2026-12-05 12:30 | 401879213 | 0 min |
| Premier League | Aston Villa vs Crystal Palace | 2026-12-05 15:00 | 401879215 | 0 min |
| Premier League | Leeds United vs Ipswich Town | 2026-12-05 15:00 | 401879211 | 0 min |
| La Liga | Rayo Vallecano vs Levante | 2026-12-05 15:15 | 401882779 | 0 min |
| La Liga | Villarreal vs Real Sociedad | 2026-12-05 17:30 | 401882777 | 0 min |
| Serie A | Napoli vs Lecce | 2026-12-05 19:45 | 401874788 | 0 min |
| Bundesliga | RB Leipzig vs Mainz | 2026-12-05 14:30 | 401884717 | 0 min |
| Ligue 1 | Paris FC vs Le Mans | 2026-12-05 19:45 | 401876381 | 0 min |
| Ligue 1 | Strasbourg vs Lorient | 2026-12-05 19:45 | 401876379 | 0 min |
| Serie A | Genoa vs Torino | 2026-12-06 11:30 | 401875017 | 0 min |
| Serie A | Lazio vs Atalanta | 2026-12-06 14:00 | 401875029 | 0 min |
| Serie A | Juventus vs Udinese | 2026-12-06 17:00 | 401875006 | 0 min |
| La Liga | Osasuna vs Elche | 2026-12-06 13:00 | 401882781 | 0 min |
| La Liga | Getafe vs Valencia | 2026-12-06 17:30 | 401882782 | 0 min |
| Premier League | Everton vs Fulham | 2026-12-06 14:00 | 401879212 | 0 min |
| Ligue 1 | Stade Rennais vs Brest | 2026-12-06 16:15 | 401876380 | 0 min |
| Ligue 1 | Marseille vs Nice | 2026-12-06 19:45 | 401876383 | 0 min |
| Serie A | Venezia vs Sassuolo | 2026-12-07 17:30 | 401875011 | 0 min |
| Serie A | Fiorentina vs Cagliari | 2026-12-07 19:45 | 401875107 | 0 min |

## Decision boundary

These are proposed mappings, not accepted mappings. The ESPN fixture reconciliation plan requires owner review before any linking write. No candidate IDs have been written to public.matches; the 28 no-match events remain untouched. Approval, if given, should be limited to these 20 staging mappings and would not authorize a production worker, Cron, DNS change or settlement write.
