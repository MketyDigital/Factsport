# Legacy human news preservation — M350

The original audit is docs/audit/MEDIA-001-news-provenance.md. Its 2026-10-30 inventory counted 366 articles: 287 known daily automation patterns, 37 additional suspected roundup patterns, and 42 editorial candidates, not proven human. The current inventory may differ.

Run the owner-only script in a secure machine/session with Node 22 and committed dependencies. Use a private directory outside the repository and persistent protected storage for the export. Set the existing legacy Supabase URL/service role via secure environment injection, never commit credentials or print data. No public GitHub workflow uploads article bodies.

1. node scripts/legacy-news-preservation.mjs inventory /private/path/factsport-news
2. Review editorial-review.json against the private backup; only mark verified human articles decision "approved_human" and record evidence. Daily automated and suspected roundup patterns are excluded. Keep the backup protected.
3. node scripts/legacy-news-preservation.mjs dry-run /private/path/factsport-news
4. With the dedicated V2 editorial database connection (TLS, factsport_v2_editorial_writer) and real active Media administrator UUID, set FACTSPORT_LEGACY_NEWS_CONFIRM=IMPORT-APPROVED-HUMAN-DRAFTS and run apply. If direct database access is unavailable, use a separately reviewed private transport instead; do not reuse the admin Hyperdrive in the public app. Verify role grants first.
5. Imported articles are private drafts, original UUIDs/slugs/date/body/content preserved, origin imported. Legacy images remain private references pending rights review and R2 import. No old daily preview/summary, no overwrite, no publication, no social dispatch. Review and publish through the normal newsroom; confirm canonical URLs, rights and original published timestamps before publication.

The import deliberately does not infer authorship from slug/title/default author, and the source remains read-only.
