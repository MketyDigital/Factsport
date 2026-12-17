export const runtime = 'edge';
export const revalidate = 60;

import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { listCurrentCompetitionPlayerLeaders } from '@/lib/adapters/postgres-homepage';

import { STATISTICS_CODES as ALLOWED_LEAGUES } from '@/lib/media/competition-statistics.mjs';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const leagueCode = params.get('league') || '';
  const type = params.get('type') || 'goals';
  const edition = params.get('edition') ?? undefined;
  if ((edition !== undefined && !/^(19|20|21)\d{2}$/.test(edition)) || !ALLOWED_LEAGUES.has(leagueCode) || (type !== 'goals' && type !== 'assists')) {
    return NextResponse.json({ error: 'Invalid league code or statistic' }, {
      status: 400, headers: { 'Cache-Control': 'no-store' },
    });
  }

  if ((env.FACTSPORT_COMPETITIONS_BACKEND ?? process.env.FACTSPORT_COMPETITIONS_BACKEND) !== 'postgres') {
    return NextResponse.json({ error: 'V2 competition statistics reader is not provisioned.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const rows = await listCurrentCompetitionPlayerLeaders(leagueCode, type, 5, edition);
    const leaders = rows.map((row: any) => ({
      player_name: row.player_name,
      team_name: row.team_name,
      team_short_name: row.team_short_name,
      team_crest: row.team_crest,
      goals: row.goals == null ? null : Number(row.goals),
      assists: row.assists == null ? null : Number(row.assists),
      season: row.season,
      appearances: row.appearances == null ? null : Number(row.appearances),
    }));
    const staging = env.FACTSPORT_ENVIRONMENT === 'staging';
    return NextResponse.json(leaders, {
      headers: { 'Cache-Control': staging ? 'private, no-store, max-age=0' : 'public, max-age=0, s-maxage=60' },
    });
  } catch {
    return NextResponse.json({ error: 'Player statistics temporarily unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
