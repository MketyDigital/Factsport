-- Publication already replaces live image attachments transactionally, but the
-- original grants omitted DELETE on these two association tables. Match the
-- existing video association permission. No delete on articles, revisions,
-- source records, image objects, audit history or any other table.
BEGIN;
GRANT DELETE ON public.editorial_article_media, public.editorial_article_team_media TO factsport_v2_editorial_writer;
REVOKE DELETE ON public.editorial_article_media, public.editorial_article_team_media FROM PUBLIC, factsport_v2_reader, factsport_v2_schedule_writer, factsport_v2_espn_writer;
COMMIT;
