// @ts-nocheck
import { normalizeLegacyEspnSummary } from '@/lib/live/legacy-espn-summary.mjs';
import { createClient } from '@/app/lib/supabase/client';

export const ESPN_LEAGUES: Record<string, string> = {
  'Premier League': 'eng.1', 'La Liga': 'esp.1', 'Bundesliga': 'ger.1',
  'Serie A': 'ita.1', 'Ligue 1': 'fra.1', 'Champions League': 'uefa.champions',
  'Euros': 'uefa.euro', 'World Cup': 'fifa.world', 
  'Copa America': 'conmebol.america', 'AFCON': 'caf.nations', 
  
  'Europa League': 'uefa.europa', 'Europa Conference League': 'uefa.conference',
  'FA Cup': 'eng.fa', 'Carabao Cup': 'eng.league_cup', 'Copa del Rey': 'esp.copa_del_rey',
  'Coppa Italia': 'ita.copa_italia', 'Coupe de France': 'fra.coupe_de_france', 'DFB-Pokal': 'ger.dfb_pokal',

  'International Friendlies': 'fifa.friendly',
  'UEFA Nations League': 'uefa.nations',
  'CONCACAF Nations League': 'concacaf.nations',
  'World Cup Qualifiers (CONMEBOL)': 'fifa.worldq.conmebol',
  'World Cup Qualifiers (UEFA)': 'fifa.worldq.uefa',
  'World Cup Qualifiers (AFC)': 'fifa.worldq.afc',
  'World Cup Qualifiers (CONCACAF)': 'fifa.worldq.concacaf',
  'AFCON Qualifiers': 'caf.nations_qual'
};

export const normalizeName = (name: string) => {
  return name.toLowerCase()
    .replace(/ fc| cf| united| city| real| inter| ac| milan| athletic| hotspur/g, '') 
    .replace(/[^a-z0-9]/g, '') 
    .trim();
};

export async function fetchEspnLive(leagueCode: string) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueCode}/scoreboard?_=${Date.now()}`;
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) return [];
    
    const data = await res.json();
    if (!data || !data.events) return [];

    return data.events.map((e: any) => {
        const comp = e.competitions?.[0];
        const homeComp = comp?.competitors?.find((c:any)=>c.homeAway==='home');
        const awayComp = comp?.competitors?.find((c:any)=>c.homeAway==='away');
        return {
            espn_id: String(e.id),
            status: e.status?.type?.state || 'pre', 
            clock: e.status?.type?.description === 'Halftime' ? 'HT' : (e.status?.displayClock || "0'"),
            home_team: homeComp?.team?.displayName || 'Home Team',
            away_team: awayComp?.team?.displayName || 'Away Team',
            home_score: parseInt(homeComp?.score || '0'),
            away_score: parseInt(awayComp?.score || '0'),
            startTime: e.date ? new Date(e.date).getTime() : 0 
        };
    });
  } catch (err) { return []; }
}

export async function fetchEspnDetails(gameId: string) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${gameId}&_=${Date.now()}`;
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) return null;
    const data = await res.json();

    if (!data || !data.header) return null;

    const comps = data.header.competitions?.[0];
    const homeCompetitor = comps?.competitors?.find((c:any)=>c.homeAway==='home');
    const awayCompetitor = comps?.competitors?.find((c:any)=>c.homeAway==='away');
    const homeId = String(homeCompetitor?.team?.id || '');
    const homeTeamName = homeCompetitor?.team?.displayName || '';
    const awayTeamName = awayCompetitor?.team?.displayName || '';

    // EXTRACT LIVE STATUS BACKUPS IF SCOREBOARD MISSES MATCH
    const statusState = comps?.status?.type?.state || 'pre';
    const clock = comps?.status?.type?.description === 'Halftime' ? 'HT' : (comps?.status?.displayClock || "0'");
    const live_home_score = parseInt(homeCompetitor?.score || '0');
    const live_away_score = parseInt(awayCompetitor?.score || '0');

    let stageName = comps?.type?.abbreviation || comps?.type?.text || data.header.season?.type?.text || null;
    let groupName = null;
    
    if (comps?.notes && Array.isArray(comps.notes)) {
        const groupNote = comps.notes.find((n: any) => n.headline?.includes('Group'));
        if (groupNote) {
            groupName = groupNote.headline;
            stageName = 'Group Stage';
        }
    }

    const venue = data.gameInfo?.venue?.fullName || null;
    const referees = data.gameInfo?.officials?.map((o: any) => o.displayName || o.fullName) || [];
    
    let predictor = null;
    if (data.predictor) {
        predictor = {
            home: data.predictor.homeTeam?.gameProjection || 0,
            away: data.predictor.awayTeam?.gameProjection || 0,
            draw: data.predictor.draw?.gameProjection || 0
        };
    }

    const homePens = homeCompetitor?.shootoutScore;
    const awayPens = awayCompetitor?.shootoutScore;
    const aggSummary = comps?.series?.summary || data.header?.series?.summary || null;
    const homeHT = homeCompetitor?.linescores?.[0]?.value;
    const awayHT = awayCompetitor?.linescores?.[0]?.value;

    const boxscore = data.boxscore;
    
    const stats: any = { 
        home: {}, 
        away: {},
        home_penalties: homePens !== undefined ? parseInt(homePens) : null,
        away_penalties: awayPens !== undefined ? parseInt(awayPens) : null,
        home_ht: homeHT !== undefined ? parseInt(homeHT) : null,
        away_ht: awayHT !== undefined ? parseInt(awayHT) : null,
        aggregate: aggSummary
    };
    
    if (boxscore?.teams && Array.isArray(boxscore.teams)) {
       boxscore.teams.forEach((t: any) => {
          const side = String(t.team?.id) === homeId ? 'home' : 'away';
          if (t.statistics && Array.isArray(t.statistics)) {
              t.statistics.forEach((s: any) => {
                 if(s.name === 'possessionPct') stats[side].possession = s.displayValue;
                 if(s.name === 'foulsCommitted') stats[side].fouls = s.displayValue;
                 if(s.name === 'wonCorners') stats[side].corners = s.displayValue;
                 if(s.name === 'saves') stats[side].saves = s.displayValue;
                 if(s.name === 'shotsSummary' || s.name === 'totalShots') stats[side].shots = s.displayValue;
                 if(s.name === 'shotsOnTarget') stats[side].shotsOnTarget = s.displayValue;
                 if(s.name === 'shotsOffTarget') stats[side].shotsOffTarget = s.displayValue;
              });
          }
       });
    }

    const lineups: any = { home: [], away: [], formations: { home: null, away: null } };
    let rosters = boxscore?.rosters || boxscore?.players || data.rosters;

    if (rosters && Array.isArray(rosters)) {
       rosters.forEach((r: any) => {
          const side = String(r.team?.id) === homeId ? 'home' : 'away';
          if (r.formation) lineups.formations[side] = r.formation; 

          let athletes = r.athletes || r.roster || r.statistics?.[0]?.athletes || [];
          if (Array.isArray(athletes)) {
              lineups[side] = athletes.map((p: any) => ({
                 name: p.athlete?.displayName || p.athlete?.fullName || 'Unknown Player',
                 number: p.jersey || '',
                 position: p.position?.abbreviation || 'P',
                 is_starter: typeof p.starter==='boolean'?p.starter:null
              }));
          }
       });
    } else if (boxscore?.teams && Array.isArray(boxscore.teams)) {
        boxscore.teams.forEach((t: any) => {
            const side = String(t.team?.id) === homeId ? 'home' : 'away';
            if (t.roster && Array.isArray(t.roster)) {
                lineups[side] = t.roster.map((p: any) => ({
                    name: p.athlete?.displayName || p.athlete?.fullName || 'Unknown Player',
                    number: p.jersey || '',
                    is_starter: typeof p.starter==='boolean'?p.starter:null
                }));
            }
        });
    }

    // Same canonical commentary transformation as the committed ESPN writer.
    // Preserve the detail response contract while eliminating divergent event IDs.
    const canonical=normalizeLegacyEspnSummary(data,gameId);
    const events=canonical.events;

    return { 
        events, 
        stats, 
        lineups, 
        venue,        
        referees,     
        predictor,
        stage: stageName,     
        match_group: groupName,
        live_status: statusState,
        clock: canonical.displayClock,
        normalized_status: canonical.status,
        observedAt: new Date().toISOString(),
        live_home_score,
        live_away_score
    };

  } catch (err) { 
      console.error("ESPN Fetch Details Error:", err);
      return null; 
  }
}
