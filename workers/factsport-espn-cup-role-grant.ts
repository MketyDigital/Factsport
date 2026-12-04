import postgres from 'postgres';

interface Env {
  FACTSPORT_HYPERDRIVE: { connectionString: string };
  FACTSPORT_BOOTSTRAP_TOKEN?: string;
}

async function tokenValid(expected: string, actual: string) {
  if (!expected || !actual || expected.length > 4096 || actual.length > 4096) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
    crypto.subtle.digest('SHA-256', enc.encode(actual)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let mismatch = 0;
  for (let i = 0; i < x.length; i++) mismatch |= x[i] ^ y[i];
  return mismatch === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/__internal/grant-espn-cup-insert') {
      return new Response('Not found', { status: 404 });
    }
    const auth = request.headers.get('Authorization') || '';
    if (!(await tokenValid(env.FACTSPORT_BOOTSTRAP_TOKEN || '', auth.replace(/^Bearer /, '')))) {
      return new Response('Not found', { status: 404 });
    }
    let sql;
    try {
      if (!env.FACTSPORT_HYPERDRIVE?.connectionString) throw new Error('admin_hyperdrive_missing');
      sql = postgres(env.FACTSPORT_HYPERDRIVE.connectionString, {
        max: 1, fetch_types: false, prepare: true, connect_timeout: 10, idle_timeout: 5,
      });
      await sql.begin(async tx => {
        const [identity] = await tx`SELECT current_database() AS database, current_user AS role`;
        if (identity.database !== 'factsport_v2' || identity.role !== 'mketydbadmin') {
          throw new Error('unexpected_database_identity');
        }
        const [writer] = await tx`
          SELECT rolinherit AS inherits_roles, rolconnlimit AS connection_limit
          FROM pg_roles WHERE rolname = 'factsport_v2_schedule_writer'
        `;
        if (!writer || writer.inherits_roles || Number(writer.connection_limit) !== 5) {
          throw new Error('schedule_writer_identity_failed');
        }
        await tx`SELECT pg_advisory_xact_lock(720061, 7)`;
        await tx`GRANT INSERT (espn_id) ON TABLE public.matches TO factsport_v2_schedule_writer`;
        const [permissions] = await tx`
          SELECT
            has_column_privilege('factsport_v2_schedule_writer','public.matches','espn_id','INSERT') AS can_insert_espn_id,
            has_column_privilege('factsport_v2_schedule_writer','public.matches','espn_id','UPDATE') AS can_update_espn_id,
            has_column_privilege('factsport_v2_schedule_writer','public.matches','home_score','INSERT') AS can_insert_home_score,
            has_column_privilege('factsport_v2_schedule_writer','public.matches','away_score','INSERT') AS can_insert_away_score,
            has_column_privilege('factsport_v2_schedule_writer','public.matches','home_score','UPDATE') AS can_update_home_score,
            has_column_privilege('factsport_v2_schedule_writer','public.matches','away_score','UPDATE') AS can_update_away_score,
            has_column_privilege('factsport_v2_schedule_writer','public.matches','points_distributed','UPDATE') AS can_update_settlement,
            has_table_privilege('factsport_v2_schedule_writer','public.matches','DELETE') AS can_delete_matches,
            has_table_privilege('factsport_v2_schedule_writer','public.app_users','SELECT') AS can_read_users,
            has_table_privilege('factsport_v2_schedule_writer','public.external_identities','SELECT') AS can_read_identities
        `;
        if (!permissions.can_insert_espn_id || permissions.can_update_espn_id ||
            permissions.can_insert_home_score || permissions.can_insert_away_score ||
            permissions.can_update_home_score || permissions.can_update_away_score ||
            permissions.can_update_settlement || permissions.can_delete_matches ||
            permissions.can_read_users || permissions.can_read_identities) {
          throw new Error('schedule_writer_privilege_boundary_failed');
        }
      });
      return Response.json({ ok: true, database: 'factsport_v2', role: 'factsport_v2_schedule_writer',
        canInsertEspnId: true, canUpdateEspnId: false, canWriteScores: false,
        canUpdateSettlement: false, canDeleteMatches: false, canReadPrivateTables: false },
      { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      return Response.json({ ok: false, error: 'espn_cup_role_grant_failed',
        sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } });
    } finally {
      if (sql) { try { await sql.end(); } catch { /* preserve sanitized response */ } }
    }
  },
};
