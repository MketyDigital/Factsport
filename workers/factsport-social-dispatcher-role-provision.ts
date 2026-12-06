import postgres from 'postgres';

interface Env {
  FACTSPORT_HYPERDRIVE: { connectionString: string };
  FACTSPORT_PROVISION_TOKEN?: string;
  FACTSPORT_SOCIAL_DISPATCHER_PASSWORD?: string;
}

async function tokenMatches(expected: string, provided: string): Promise<boolean> {
  if (!expected || !provided || expected.length > 4096 || provided.length > 4096) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
  ]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left[i] ^ right[i];
  return mismatch === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST' ||
        new URL(request.url).pathname !== '/__internal/provision-social-dispatcher') {
      return new Response('Not found', { status: 404 });
    }
    const authorization = request.headers.get('Authorization') || '';
    if (!(await tokenMatches(env.FACTSPORT_PROVISION_TOKEN || '',
      authorization.startsWith('Bearer ') ? authorization.slice(7) : ''))) {
      return new Response('Not found', { status: 404 });
    }

    const password = env.FACTSPORT_SOCIAL_DISPATCHER_PASSWORD || '';
    if (!/^[a-f0-9]{64}$/.test(password)) {
      return Response.json({ ok: false, error: 'invalid_generated_credential' }, { status: 503 });
    }
    const connectionString = env.FACTSPORT_HYPERDRIVE?.connectionString;
    if (!connectionString) return Response.json({ ok: false, error: 'hyperdrive_missing' }, { status: 503 });

    const sql = postgres(connectionString, {
      max: 1, fetch_types: false, prepare: false, connect_timeout: 10, idle_timeout: 5,
    });
    try {
      const [identity] = await sql`SELECT current_database() AS database, current_user AS connected_as`;
      if (identity.database !== 'factsport_v2' || identity.connected_as !== 'mketydbadmin') {
        return Response.json({ ok: false, error: 'unexpected_database_identity' }, { status: 503 });
      }

      const [capability] = await sql`
        SELECT rolsuper, rolcanlogin, rolinherit, rolcreaterole, rolcreatedb,
          rolreplication, rolbypassrls
        FROM pg_roles WHERE rolname = 'factsport_v2_social_dispatcher'
      `;
      if (!capability || capability.rolsuper || capability.rolcanlogin ||
          capability.rolinherit || capability.rolcreaterole || capability.rolcreatedb ||
          capability.rolreplication || capability.rolbypassrls) {
        return Response.json({ ok: false, error: 'social_capability_role_drift' }, { status: 409 });
      }

      const otherMemberships = await sql`
        SELECT granted.rolname AS role_name
        FROM pg_auth_members membership
        JOIN pg_roles member ON member.oid = membership.member
        JOIN pg_roles granted ON granted.oid = membership.roleid
        WHERE member.rolname = 'factsport_v2_social_dispatcher_app'
          AND granted.rolname <> 'factsport_v2_social_dispatcher'
      `;
      if (otherMemberships.length) {
        return Response.json({ ok: false, error: 'social_login_membership_drift' }, { status: 409 });
      }

      await sql.unsafe(`DO $provision$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factsport_v2_social_dispatcher_app') THEN
          EXECUTE format(
            'CREATE ROLE %I WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 3 PASSWORD %L',
            'factsport_v2_social_dispatcher_app', '${password}'
          );
        ELSE
          EXECUTE format(
            'ALTER ROLE %I WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 3 PASSWORD %L',
            'factsport_v2_social_dispatcher_app', '${password}'
          );
        END IF;
        GRANT factsport_v2_social_dispatcher TO factsport_v2_social_dispatcher_app;
      END
      $provision$;`);

      const [result] = await sql`
        SELECT
          login.rolcanlogin AS can_login,
          login.rolsuper AS is_superuser,
          login.rolcreaterole AS can_create_roles,
          login.rolcreatedb AS can_create_databases,
          login.rolreplication AS can_replicate,
          login.rolbypassrls AS bypasses_rls,
          login.rolinherit AS inherits_roles,
          login.rolconnlimit AS connection_limit,
          pg_has_role(login.oid, capability.oid, 'USAGE') AS inherits_dispatcher,
          has_schema_privilege(login.rolname, 'public', 'USAGE') AS can_use_public_schema,
          has_schema_privilege(login.rolname, 'public', 'CREATE') AS can_create_in_public,
          has_database_privilege(login.rolname, current_database(), 'TEMP') AS can_create_temp,
          has_table_privilege(login.rolname, 'public.media_social_channels', 'SELECT') AS can_read_channels,
          has_table_privilege(login.rolname, 'public.media_social_publications', 'SELECT,UPDATE') AS can_dispatch_publications,
          has_table_privilege(login.rolname, 'public.media_social_outbox', 'SELECT,UPDATE') AS can_dispatch_outbox,
          has_table_privilege(login.rolname, 'public.media_social_delivery_attempts', 'SELECT,INSERT') AS can_record_attempts,
          has_column_privilege(login.rolname, 'public.media_social_delivery_attempts', 'provider_started_at', 'UPDATE') AS can_lock_provider_attempt,
          has_table_privilege(login.rolname, 'public.public_social_media_assets', 'SELECT') AS can_read_public_social_assets,
          has_table_privilege(login.rolname, 'public.matches', 'SELECT') AS can_read_matches,
          has_table_privilege(login.rolname, 'public.matches', 'UPDATE,DELETE') AS can_change_matches,
          has_table_privilege(login.rolname, 'public.predictions', 'SELECT,INSERT,UPDATE,DELETE') AS can_access_predictions,
          has_table_privilege(login.rolname, 'public.media_editorial_articles', 'SELECT,INSERT,UPDATE,DELETE') AS can_access_editorial_articles
        FROM pg_roles login
        JOIN pg_roles capability ON capability.rolname = 'factsport_v2_social_dispatcher'
        WHERE login.rolname = 'factsport_v2_social_dispatcher_app'
      `;
      const ok = result?.can_login === true && result.is_superuser === false &&
        result.can_create_roles === false && result.can_create_databases === false &&
        result.can_replicate === false && result.bypasses_rls === false &&
        result.inherits_roles === true && Number(result.connection_limit) === 3 &&
        result.inherits_dispatcher === true && result.can_use_public_schema === true &&
        result.can_create_in_public === false && result.can_create_temp === false &&
        result.can_read_channels === true && result.can_dispatch_publications === true &&
        result.can_dispatch_outbox === true && result.can_record_attempts === true &&
        result.can_lock_provider_attempt === true && result.can_read_public_social_assets === true &&
        result.can_read_matches === false && result.can_change_matches === false &&
        result.can_access_predictions === false && result.can_access_editorial_articles === false;
      if (!ok) return Response.json({ ok: false, error: 'social_login_privilege_check_failed' }, { status: 503 });
      return Response.json({
        ok: true, database: identity.database,
        capabilityRole: 'factsport_v2_social_dispatcher',
        loginRole: 'factsport_v2_social_dispatcher_app',
        leastPrivilege: true, connectionLimit: result.connection_limit,
        canReadMatches: result.can_read_matches,
        canChangeMatches: result.can_change_matches,
        canAccessPredictions: result.can_access_predictions,
        canAccessEditorialArticles: result.can_access_editorial_articles,
        canCreateInPublic: result.can_create_in_public,
        canCreateTemp: result.can_create_temp,
      }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code) : '';
      return Response.json({
        ok: false, error: 'social_login_provision_failed',
        sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'none',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    } finally {
      try { await sql.end(); } catch { /* preserve sanitized result */ }
    }
  },
};
