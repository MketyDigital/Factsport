# M196 — Simplify staging draft acceptance

M195 exact-head verification, build and staging passed. Owner run 48932612102 smoke passed on context v5 but the separate acknowledgement job failed at its manually typed confirmation validation, before ledger mutation or paid generation. Owner explicitly requested removing confirmation strings and continuing.

Manual Media workflow now has only task selection and generate_one_draft (default true; uncheck for diagnostics only). Push runs remain read-only. After smoke and v5 candidate preflight, a manual generation run reads the task ledger, automatically acknowledges only known invalid-JSON failures with no article using the existing staging-only timestamp-specific endpoint, verifies preserved skipped receipts, then makes at most one real generation request for a different eligible subject. Other unresolved outcomes remain blocked; no automatic provider retry, no row deletion or daily budget reset. No paid request or ledger change executed by this source change. Default main registration mirrors inputs and still refuses execution on main; no legacy production workflow or application changed. Existing M195 safeguards and editorial approval remain.

Media data coverage and remaining work in M194/M195 are not complete. No Azure or production cutover changes.
