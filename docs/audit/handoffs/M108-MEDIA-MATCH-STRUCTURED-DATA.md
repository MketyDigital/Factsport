# M108 — Media match structured-data status and serialization

**Date:** 2026-11-30
**Branch:** `refactor/factsport-v2`
**Status:** Source change committed; validation and staging review remain open.

## Finding

The match-detail page set `eventStatus` to `https://schema.org/EventLive` for live matches. The current Schema.org `EventStatusType` enumeration includes EventCancelled, EventMovedOnline, EventPostponed, EventRescheduled and EventScheduled; it does not define EventLive. The same page inserted `JSON.stringify(jsonLd)` directly inside a script element, unlike other V2 Media pages that use the shared safe serializer.

References reviewed 2026-11-30: [Schema.org EventStatusType](https://schema.org/EventStatusType) and [Google Search Central event structured data](https://developers.google.com/search/docs/appearance/structured-data/event).

## Change

- Emit an `eventStatus` only for explicit `CANCELLED`/`CANCELED`, `POSTPONED` or `RESCHEDULED` match states, using recognized Schema.org values. Scheduled, live, completed and unknown states omit the property.
- Serialize the match JSON-LD through `serializeJsonLd`, escaping characters that could close or alter the JSON-LD script element.
- Match information, rendering, host routing and Prediction behavior are unchanged.

## Acceptance status

- Source review and `git diff --check` only; tests, TypeScript, production build, Rich Results validation, live crawler, staging browser review and deploy have not run for this change.
- No production route, DNS, database, content, credential or schedule changed.
- Media SEO and route acceptance remain open. This change does not establish AdSense readiness or Google Search rich-result eligibility.
