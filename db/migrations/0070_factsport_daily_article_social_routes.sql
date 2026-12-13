-- Independent approved daily AI article routes, disabled on creation.
BEGIN;
CREATE TABLE public.media_social_article_routes (
  kind text NOT NULL CHECK (kind IN ('morning_preview','evening_roundup')),
  channel_id uuid NOT NULL REFERENCES public.media_social_channels(id) ON DELETE RESTRICT,
  is_enabled boolean NOT NULL DEFAULT false,
  include_cover boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind,channel_id)
);
INSERT INTO public.media_social_article_routes(kind,channel_id)
 SELECT k.kind,c.id
 FROM (VALUES ('morning_preview'),('evening_roundup')) k(kind)
 CROSS JOIN public.media_social_channels c
 WHERE c.surface_scope='public_media' AND
 ((c.provider='buffer' AND c.channel_key IN ('buf_x1','buf_x2','buf_fb1','buf_fb2')) OR
  (c.provider='meta' AND c.channel_key IN ('fb1','fb2')) OR
  (c.provider='telegram' AND c.channel_key ~ '^tg_public_[1-5]$'));
ALTER TABLE public.media_social_publications ADD COLUMN auto_article_kind text
 CHECK (auto_article_kind IN ('morning_preview','evening_roundup'));
ALTER TABLE public.media_social_publications ADD CONSTRAINT auto_article_requires_revision
 CHECK (auto_article_kind IS NULL OR (article_id IS NOT NULL AND article_revision_id IS NOT NULL));
CREATE VIEW public.public_social_article_route_enabled AS
 SELECT kind,channel_id FROM public.media_social_article_routes WHERE is_enabled=true;
REVOKE ALL ON public.media_social_article_routes,public.public_social_article_route_enabled FROM PUBLIC,factsport_v2_reader;
GRANT SELECT,UPDATE ON public.media_social_article_routes TO factsport_v2_editorial_writer;
GRANT SELECT ON public.public_social_article_route_enabled TO factsport_v2_social_dispatcher;
COMMIT;
