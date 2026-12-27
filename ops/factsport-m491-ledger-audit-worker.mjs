const headers = { 'Cache-Control': 'no-store' };
const hex64 = /^[0-9a-f]{64}$/;
const sha256 = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(text))), byte => byte.toString(16).padStart(2, '0')).join('');

async function readLedger(connection, challenge) {
  const { default: postgres } = await import('postgres');
  const sql = postgres(connection, { max: 1, fetch_types: false, prepare: false, connect_timeout: 8 });
  try {
    return await sql.begin('isolation level repeatable read read only', async tx => {
      await tx`SET LOCAL statement_timeout = '8s'`;
      await tx`SET LOCAL lock_timeout = '3s'`;
      // A unique bound challenge and the volatile clock force a fresh observation through Hyperdrive.
      const [receipt] = await tx`
        SELECT current_database() = 'factsport_v2' AND current_user = 'mketydbadmin' AS identity_ok,
          current_setting('transaction_read_only') = 'on' AS read_only,
          ${challenge}::text AS challenge,
          extract(epoch FROM clock_timestamp())::double precision * 1000 AS observed_at,
          coalesce((SELECT json_agg(json_build_array(version, filename, checksum_sha256) ORDER BY version)
            FROM (SELECT version, filename, checksum_sha256 FROM public.factsport_schema_migrations
              ORDER BY version LIMIT 81) AS ledger), '[]'::json) AS entries
      `;
      return receipt;
    });
  } finally {
    await sql.end({ timeout: 1 });
  }
}

export function auditHandler(read = readLedger, now = Date.now) {
  return async (request, env) => {
    const url = new URL(request.url);
    const expected = env.AUDIT_TOKEN_SHA256;
    const auth = request.headers.get('Authorization') ?? '';
    const expiration = Number(env.AUDIT_EXPIRES_MS);
    if (request.method !== 'POST' || url.search || !['/ready', '/ledger'].includes(url.pathname) ||
      !hex64.test(expected) || !/^Bearer [0-9a-f]{64}$/.test(auth) ||
      !Number.isSafeInteger(expiration) || now() >= expiration) {
      return new Response(null, { status: 404, headers });
    }
    const actual = await sha256(auth.slice(7));
    let difference = 0;
    for (let i = 0; i < 64; i++) difference |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
    if (difference || now() >= expiration) return new Response(null, { status: 404, headers });
    if (url.pathname === '/ready') return Response.json({ ready: true, databaseConnected: false }, { headers });

    const challenge = request.headers.get('X-Factsport-Audit-Challenge');
    const connection = env.PRODUCTION_LEDGER?.connectionString;
    if (!hex64.test(challenge) || !connection) return new Response(null, { status: 404, headers });
    try {
      const started = now();
      const { identity_ok, read_only, observed_at, challenge: returned, entries } = await read(connection, challenge);
      if (!identity_ok || !read_only || returned !== challenge || !Number.isFinite(observed_at) ||
        observed_at < started - 5000 || observed_at > now() + 5000 || !Array.isArray(entries)) {
        return Response.json({ ok: false }, { status: 409, headers });
      }
      return Response.json({ ok: true, readOnly: true, challenge, count: entries.length,
        ledgerSha256: await sha256(JSON.stringify(entries)) }, { headers });
    } catch {
      return Response.json({ ok: false }, { status: 503, headers });
    }
  };
}

export default { fetch: auditHandler() };
