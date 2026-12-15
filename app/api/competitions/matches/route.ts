import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { listPostgresLeagueMatches } from '@/lib/adapters/postgres-matches';
import { PUBLIC_MEDIA_COMPETITION_NAMES } from '@/lib/media/competition-catalog';

export const runtime = 'edge';
export const revalidate = 15;

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const league = query.get('league') || '';
  const edition = query.get('edition') ?? undefined;
  if (edition !== undefined && edition !== 'unknown' && !/^(19|20|21)\d{2}$/.test(edition)) return NextResponse.json({error:'Invalid edition'}, {status:400});
  if (!PUBLIC_MEDIA_COMPETITION_NAMES.has(league)) {
    return NextResponse.json({ error: 'Invalid league' }, {
      status: 400, headers: { 'Cache-Control': 'no-store' },
    });
  }
  if ((env.FACTSPORT_MATCHES_BACKEND ?? process.env.FACTSPORT_MATCHES_BACKEND) !== 'postgres') {
    return NextResponse.json({ error: 'V2 PostgreSQL competition reader is not provisioned.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const matches = await listPostgresLeagueMatches(league, 1000, edition);
    const staging = env.FACTSPORT_ENVIRONMENT === 'staging';
    return NextResponse.json(matches, {
      headers: {
        'Cache-Control': staging
          ? 'private, no-store, max-age=0'
          : 'public, max-age=0, s-maxage=10, stale-while-revalidate=5',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Competition matches temporarily unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
