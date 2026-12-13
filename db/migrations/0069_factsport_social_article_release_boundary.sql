-- Bind queued article shares to a published revision and expose only the
-- minimum eligibility projection to the restricted social dispatcher.
BEGIN;
ALTER TABLE public.media_social_publications
 ADD COLUMN article_revision_id uuid REFERENCES public.editorial_article_revisions(id) ON DELETE RESTRICT;
ALTER TABLE public.media_social_publications ADD CONSTRAINT social_publication_revision_requires_article
 CHECK (article_revision_id IS NULL OR article_id IS NOT NULL);

CREATE VIEW public.public_social_article_release AS
 SELECT a.id AS article_id,r.id AS revision_id
 FROM public.editorial_articles a
 JOIN LATERAL (
  SELECT id,reviewed_by,reviewed_at,published_at,public_media_policy_confirmed_by,public_media_policy_confirmed_at,public_media_policy_version
  FROM public.editorial_article_revisions
  WHERE article_id=a.id AND workflow_status='published'
  ORDER BY revision_number DESC LIMIT 1
 ) r ON true
 WHERE a.status='published' AND a.review_status='approved'
  AND a.reviewed_by IS NOT NULL AND a.reviewed_at IS NOT NULL
  AND a.published_at<=now()
  AND r.reviewed_by IS NOT NULL AND r.reviewed_at IS NOT NULL AND r.published_at<=now()
  AND r.public_media_policy_confirmed_by IS NOT NULL
  AND r.public_media_policy_confirmed_at IS NOT NULL
  AND r.public_media_policy_version IS NOT NULL;
REVOKE ALL ON public.public_social_article_release FROM PUBLIC,factsport_v2_reader,factsport_v2_media_automation_writer;
GRANT SELECT ON public.public_social_article_release TO factsport_v2_editorial_writer,factsport_v2_social_dispatcher;
COMMIT;
