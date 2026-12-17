-- Run only after the entire migration chain on disposable PostgreSQL.
-- Check real old-style upserts and normal updates under the restricted role.
BEGIN;
SET LOCAL ROLE factsport_v2_competition_writer;
INSERT INTO public.competition_standings(league_code,league_name,season,match_group,team_id,team_name,team_crest,position,source,is_current)
VALUES ('M433TEST','Disposable test','2026','','espn:11','Verified team','https://a.espncdn.com/i/teamlogos/soccer/500/11.png',1,'espn',true),
       ('M433TEST','Disposable test','2026','','espn:12','Unapproved team','https://example.invalid/old.png',2,'espn',true),
       ('M433TEST','Disposable test','2026','','espn:13','Different identity','https://a.espncdn.com/i/teamlogos/soccer/500/13.png',3,'espn',true);
-- Simulate the legacy writer which overwrites a crest with NULL.
INSERT INTO public.competition_standings(league_code,league_name,season,match_group,team_id,team_name,team_crest,position,source,is_current,played_games,won,points)
VALUES ('M433TEST','Disposable test','2026','','espn:11','Verified team',NULL,2,'espn',true,1,1,3)
ON CONFLICT(league_code,season,match_group,team_id)
DO UPDATE SET team_crest=excluded.team_crest,position=excluded.position,played_games=excluded.played_games,won=excluded.won,points=excluded.points;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.competition_standings WHERE league_code='M433TEST' AND team_id='espn:11' AND team_crest='https://a.espncdn.com/i/teamlogos/soccer/500/11.png' AND position=2 AND played_games=1 AND points=3) THEN
  RAISE EXCEPTION 'Legacy upsert erased verified crest or altered standings update';
 END IF;
END $$;
UPDATE public.competition_standings SET team_crest='  ' WHERE league_code='M433TEST' AND team_id='espn:11';
UPDATE public.competition_standings SET team_crest=NULL WHERE league_code='M433TEST' AND team_id='espn:12';
UPDATE public.competition_standings SET team_crest=NULL, team_name='Replacement team' WHERE league_code='M433TEST' AND team_id='espn:13';
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.competition_standings WHERE league_code='M433TEST' AND team_id='espn:11' AND team_crest='https://a.espncdn.com/i/teamlogos/soccer/500/11.png') THEN RAISE EXCEPTION 'Blank erased crest'; END IF;
 IF EXISTS(SELECT 1 FROM public.competition_standings WHERE league_code='M433TEST' AND team_id IN ('espn:12','espn:13') AND team_crest IS NOT NULL) THEN RAISE EXCEPTION 'Unapproved or changed identity crest preserved'; END IF;
END $$;
UPDATE public.competition_standings SET team_crest='https://crests.football-data.org/11.png' WHERE league_code='M433TEST' AND team_id='espn:11';
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.competition_standings WHERE league_code='M433TEST' AND team_id='espn:11' AND team_crest='https://crests.football-data.org/11.png') THEN RAISE EXCEPTION 'Explicit new crest blocked'; END IF;
END $$;
UPDATE public.competition_standings SET team_crest=NULL,source='manual' WHERE league_code='M433TEST' AND team_id='espn:11';
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.competition_standings WHERE league_code='M433TEST' AND team_id='espn:11' AND team_crest IS NOT NULL) THEN RAISE EXCEPTION 'Explicit manual clear blocked'; END IF;
END $$;
ROLLBACK;
SELECT 'M433 exact-identity crest persistence and restricted writer regression passed' AS result;
