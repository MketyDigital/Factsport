import { NextResponse } from 'next/server';
import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { isSameOriginRequest } from '@/app/lib/admin/authorization';
import { withFactsportEditorialPostgres } from '@/lib/adapters/postgres-client';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;
const FINAL_STATUSES = new Set(['FT', 'FINISHED', 'AET', 'PEN', 'AWARDED']);
const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
const MAX_BODY_BYTES = 4096;

type Decision = 'accepted_provider' | 'kept_canonical';

/** Resolve a private result case; a provider score is applied only after an admin accepts it. */
export async function POST(request: Request, context: { params: { id: string } }) {
  const authorization = await authorizeMediaEditorialAction('results_admin');
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status, headers: PRIVATE_HEADERS });
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403, headers: PRIVATE_HEADERS });
  }
  if (!UUID.test(context.params.id)) {
    return NextResponse.json({ error: 'Result case not found.' }, { status: 404, headers: PRIVATE_HEADERS });
  }
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Result review request is too large.' }, { status: 413, headers: PRIVATE_HEADERS });
  }

  let body: { decision?: unknown; note?: unknown };
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error('empty_body');
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return NextResponse.json({ error: 'Result review request is too large.' }, { status: 413, headers: PRIVATE_HEADERS });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid_body');
    body = parsed as { decision?: unknown; note?: unknown };
  } catch {
    return NextResponse.json({ error: 'A result review decision is required.' }, { status: 400, headers: PRIVATE_HEADERS });
  }
  if (body.decision !== 'accepted_provider' && body.decision !== 'kept_canonical') {
    return NextResponse.json({ error: 'Choose whether to accept Football-data or keep the current result.' }, { status: 400, headers: PRIVATE_HEADERS });
  }
  const decision = body.decision as Decision;
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length > 1000) {
    return NextResponse.json({ error: 'Review notes must be 1,000 characters or fewer.' }, { status: 400, headers: PRIVATE_HEADERS });
  }

  try {
    const result = await withFactsportEditorialPostgres(sql => sql.begin(async tx => {
      const rows = await tx`
        SELECT
          c.id, c.match_id, c.reason, c.canonical_status,
          c.canonical_home_score, c.canonical_away_score,
          c.provider_status, c.provider_home_score, c.provider_away_score,
          c.resolution_status, c.enforced_home_score, c.enforced_away_score, c.enforced_at,
          m.status AS current_status, m.home_score AS current_home_score,
          m.away_score AS current_away_score, m.espn_id,
          m.source AS current_source, m.final_result_provider, m.points_distributed
        FROM public.match_result_verification_cases c
        JOIN public.matches m ON m.id = c.match_id
        WHERE c.id = ${context.params.id}::uuid
        FOR UPDATE OF c, m
      `;
      const row = rows[0];
      if (!row) return { kind: 'not_found' as const };
      if (row.resolution_status !== 'open') return { kind: 'already_resolved' as const };
      if (decision === 'accepted_provider' && row.reason !== 'final-score-disagreement') {
        return { kind: 'provider_not_applicable' as const };
      }

      const currentStatus = String(row.current_status || '').toUpperCase();
      if (row.reason === 'final-score-disagreement' && !FINAL_STATUSES.has(currentStatus)) {
        return { kind: 'stale' as const };
      }
      if (row.reason === 'final-score-disagreement' &&
          (row.current_source !== 'football-data' || !row.espn_id)) {
        return { kind: 'stale' as const };
      }
      const canonicalHome = row.canonical_home_score === null ? null : Number(row.canonical_home_score);
      const canonicalAway = row.canonical_away_score === null ? null : Number(row.canonical_away_score);
      const providerHome = row.provider_home_score === null ? null : Number(row.provider_home_score);
      const providerAway = row.provider_away_score === null ? null : Number(row.provider_away_score);
      if ([canonicalHome, canonicalAway, providerHome, providerAway].some(value => value === null || !Number.isSafeInteger(value) || value < 0)) {
        return { kind: 'invalid_scores' as const };
      }

      const currentHome = row.current_home_score === null ? null : Number(row.current_home_score);
      const currentAway = row.current_away_score === null ? null : Number(row.current_away_score);
      const currentIsCanonical = currentHome === canonicalHome && currentAway === canonicalAway &&
        String(row.final_result_provider || '') === 'espn';
      const currentIsProvider = currentHome === providerHome && currentAway === providerAway &&
        String(row.final_result_provider || '') === 'football-data';

      if (decision === 'accepted_provider') {
        // The editorial role has read-only access to this candidate ledger, so
        // validate the stable observation without taking a row lock here.
        const [candidate] = await tx`
          SELECT provider_status, home_score, away_score, observation_count, first_observed_at
          FROM public.football_data_final_result_candidates
          WHERE match_id = ${row.match_id}::uuid
        `;
        const candidateConfirmed = candidate &&
          candidate.provider_status === row.provider_status &&
          Number(candidate.home_score) === providerHome &&
          Number(candidate.away_score) === providerAway &&
          Number(candidate.observation_count) >= 2 &&
          Date.now() - new Date(candidate.first_observed_at).getTime() >= 4 * 60_000;
        if (!candidateConfirmed) return { kind: 'provider_not_confirmed' as const };
        if (!currentIsProvider && !currentIsCanonical) return { kind: 'stale' as const };
        if (!currentIsProvider && row.points_distributed === true) return { kind: 'settled' as const };

        if (currentIsCanonical) {
          const updated = await tx`
            UPDATE public.matches
            SET home_score = ${providerHome}, away_score = ${providerAway},
                final_result_provider = 'football-data', final_result_verified_at = now(),
                source_updated_at = now(), updated_at = now(), version = version + 1
            WHERE id = ${row.match_id}::uuid
              AND source = 'football-data' AND espn_id IS NOT NULL
              AND upper(status) IN ('FT', 'FINISHED', 'AET', 'PEN', 'AWARDED')
              AND final_result_provider = 'espn'
              AND points_distributed = false
              AND home_score IS NOT DISTINCT FROM ${canonicalHome}
              AND away_score IS NOT DISTINCT FROM ${canonicalAway}
            RETURNING id
          `;
          if (!updated.length) return { kind: 'stale' as const };
        }
      } else if (row.reason === 'final-score-disagreement') {
        const priorEnforcement = row.enforced_at !== null && row.enforced_at !== undefined;
        if (!currentIsCanonical && !(priorEnforcement && currentIsProvider)) return { kind: 'stale' as const };
        if (!currentIsCanonical && row.points_distributed === true) return { kind: 'settled' as const };
        if (!currentIsCanonical) {
          const restored = await tx`
            UPDATE public.matches
            SET home_score = ${canonicalHome}, away_score = ${canonicalAway},
                final_result_provider = 'espn', final_result_verified_at = now(),
                source_updated_at = now(), updated_at = now(), version = version + 1
            WHERE id = ${row.match_id}::uuid
              AND source = 'football-data' AND espn_id IS NOT NULL
              AND upper(status) IN ('FT', 'FINISHED', 'AET', 'PEN', 'AWARDED')
              AND final_result_provider = 'football-data'
              AND points_distributed = false
              AND home_score IS NOT DISTINCT FROM ${providerHome}
              AND away_score IS NOT DISTINCT FROM ${providerAway}
            RETURNING id
          `;
          if (!restored.length) return { kind: 'stale' as const };
        }
      } else if (currentStatus !== String(row.canonical_status || '').toUpperCase() ||
          currentHome !== canonicalHome || currentAway !== canonicalAway) {
        return { kind: 'stale' as const };
      }

      const resolved = await tx`
        UPDATE public.match_result_verification_cases
        SET resolution_status = ${decision}, resolved_at = now(),
            resolved_by = ${authorization.user.domainUserId}::uuid,
            resolution_note = ${note || null},
            enforced_home_score = CASE WHEN ${decision} = 'accepted_provider' THEN ${providerHome} ELSE enforced_home_score END,
            enforced_away_score = CASE WHEN ${decision} = 'accepted_provider' THEN ${providerAway} ELSE enforced_away_score END,
            enforced_at = CASE WHEN ${decision} = 'accepted_provider' THEN now() ELSE enforced_at END
        WHERE id = ${row.id}::uuid AND resolution_status = 'open'
        RETURNING id, resolution_status, resolved_at
      `;
      if (!resolved.length) return { kind: 'already_resolved' as const };
      return { kind: 'ok' as const, resolution: resolved[0] };
    }));

    if (result.kind === 'not_found') return NextResponse.json({ error: 'Result case not found.' }, { status: 404, headers: PRIVATE_HEADERS });
    if (result.kind === 'already_resolved') return NextResponse.json({ error: 'This result case has already been resolved.' }, { status: 409, headers: PRIVATE_HEADERS });
    if (result.kind === 'provider_not_applicable') return NextResponse.json({ error: 'Only final-score disagreements can accept a provider score.' }, { status: 409, headers: PRIVATE_HEADERS });
    if (result.kind === 'provider_not_confirmed') return NextResponse.json({ error: 'Football-data no longer has two stable confirmations for this score.' }, { status: 409, headers: PRIVATE_HEADERS });
    if (result.kind === 'invalid_scores') return NextResponse.json({ error: 'The stored result case is incomplete and needs manual reconciliation.' }, { status: 409, headers: PRIVATE_HEADERS });
    if (result.kind === 'settled') return NextResponse.json({ error: 'The match is settled; its score cannot be changed through this review.' }, { status: 409, headers: PRIVATE_HEADERS });
    if (result.kind === 'stale') return NextResponse.json({ error: 'The match changed since this case was opened. Reload the review and reconcile the current result.' }, { status: 409, headers: PRIVATE_HEADERS });
    return NextResponse.json({ success: true, resolution: result.resolution }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    console.error('Factsport result review resolution failed', error);
    return NextResponse.json({ error: 'Result review could not be saved.' }, { status: 503, headers: PRIVATE_HEADERS });
  }
}
