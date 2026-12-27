import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const candidate = '75d67a31e1495d2b8ecb803bdba11f4f58e847dd';
const expectedWorker = 'factsport-v2-staging';
const baseline = 'b4ef325c-47b5-4e61-b9ac-e133c0ae64fe';
const database = 'factsport_v2';
const databaseHost = 'mketypostgres.postgres.database.azure.com';
const databaseRole = 'mketydbadmin';
const penultimate = '0079_factsport_preserve_standings_crest.sql';
const migration = '0080_factsport_scheduled_match_editorial_release.sql';
const migrationHash = '0759545d2af1690616d041681f8ada1949285bbd905d2e3d8bbde6d44098e5e8';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash = value => createHash('sha256').update(value).digest('hex');

class GateError extends Error {}
function requireGate(condition, message) {
  if (!condition) throw new GateError(message);
}

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, timeout: 10_000, windowsHide: true });
  requireGate(result.status === 0, 'Cannot read the immutable candidate Git tree.');
  return result.stdout;
}

export function readManifest(cwd) {
  requireGate(git(cwd, 'rev-parse', 'HEAD').toString().trim() === candidate, 'Wrong candidate checkout.');
  const dir = 'db/migrations/';
  const entries = git(cwd, 'ls-tree', '-r', '--name-only', '-z', candidate, '--', dir).toString()
    .split('\0').filter(path => path.endsWith('.sql')).sort();
  requireGate(entries.length === 81, 'Candidate must contain exactly 81 SQL migrations.');
  const manifest = entries.map((path, version) => {
    const filename = path.slice(dir.length);
    requireGate(/^\d{4}_[a-z0-9_]+\.sql$/.test(filename) && Number(filename.slice(0, 4)) === version,
      'Candidate migration numbering is not contiguous.');
    return { version, filename, checksum: hash(git(cwd, 'cat-file', 'blob', `${candidate}:${path}`)) };
  });
  requireGate(manifest[79].filename === penultimate && manifest[80].filename === migration &&
    manifest[80].checksum === migrationHash, 'Unexpected production migration boundary.');
  return manifest;
}

export function verifyLedger(actual, manifest) {
  requireGate(Array.isArray(actual) && actual.length === 80, 'Live ledger is not exactly 80 entries through 0079.');
  for (const [index, row] of actual.entries()) {
    const expected = manifest[index];
    requireGate(row?.version === expected.version && row.filename === expected.filename &&
      row.checksum === expected.checksum, `Live migration ledger differs at entry ${index}.`);
  }
}

export function activeDeployment(deployments) {
  const latest = deployments?.[0];
  requireGate(uuid.test(latest?.id) && latest.versions?.length === 1 &&
    latest.versions[0].percentage === 100 && latest.versions[0].version_id === baseline,
  'Production is not serving the recorded M489 version at 100%; stop and reconcile.');
  return latest.id;
}

export function postgresEnv(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new GateError('Production database URL is missing or invalid.'); }
  requireGate(['postgres:', 'postgresql:'].includes(url.protocol) && url.hostname === databaseHost &&
    url.pathname === `/${database}` && url.username === databaseRole && !!url.password &&
    ['', '5432'].includes(url.port), 'Production database URL does not match the known server, database and role.');
  let password;
  try { password = decodeURIComponent(url.password); } catch { throw new GateError('Invalid encoded database password.'); }
  return {
    PATH: process.env.PATH,
    PGHOST: databaseHost, PGPORT: '5432', PGDATABASE: database, PGUSER: databaseRole, PGPASSWORD: password,
    PGSSLMODE: 'verify-full', PGSSLROOTCERT: '/etc/ssl/certs/ca-certificates.crt', PGGSSENCMODE: 'disable',
    PGCONNECT_TIMEOUT: '10',
    PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=3000',
  };
}

function queryLedger(env) {
  const result = spawnSync('psql', ['-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1'], {
    env, timeout: 30_000, encoding: 'utf8', input: `
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT json_build_object(
  'database', current_database(), 'role', current_user,
  'readOnly', current_setting('transaction_read_only'),
  'ledger', (SELECT json_agg(json_build_object('version', version, 'filename', filename,
    'checksum', checksum_sha256) ORDER BY version) FROM public.factsport_schema_migrations)
);
ROLLBACK;
`,
  });
  requireGate(result.status === 0, 'Read-only production ledger query failed; check access and TLS on the runner.');
  const receipt = JSON.parse(result.stdout);
  requireGate(receipt.database === database && receipt.role === databaseRole && receipt.readOnly === 'on',
    'Connected database session did not match the read-only production identity.');
  return receipt.ledger;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  }
  return value;
}

async function main() {
  const manifest = readManifest(process.argv[2]);
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, FACTSPORT_ADMIN_DB_URL: dbUrl } = process.env;
  requireGate(/^[0-9a-f]{32}$/.test(account) && token, 'Cloudflare credentials are unavailable.');
  const cloudflareOnly = process.argv[3] === '--cloudflare-only';
  requireGate(process.argv.length === (cloudflareOnly ? 4 : 3), 'Unexpected preflight arguments.');
  const pgEnv = cloudflareOnly ? null : postgresEnv(dbUrl);
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}`;
  const worker = `workers/scripts/${expectedWorker}`;
  async function get(path) {
    const response = await fetch(`${api}/${path}`, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}` },
    });
    requireGate(response.ok, `Cloudflare GET failed (HTTP ${response.status}).`);
    const payload = await response.json();
    requireGate(payload.success === true, 'Cloudflare did not confirm the read.');
    return payload.result;
  }

  const current = async () => activeDeployment((await get(`${worker}/deployments`))?.deployments);
  const deploymentId = await current();
  const rollback = await get(`${worker}/versions/${baseline}`);
  const bindings = rollback?.resources?.bindings;
  requireGate(rollback?.id === baseline && Array.isArray(bindings) &&
    bindings.every(binding => typeof binding?.name === 'string' && typeof binding.type === 'string') &&
    new Set(bindings.map(binding => binding.name)).size === bindings.length,
  'The active Worker version or its binding metadata is not available for rollback verification.');

  for (const name of ['FACTSPORT_HYPERDRIVE', 'FACTSPORT_EDITORIAL_HYPERDRIVE']) {
    const binding = bindings.find(binding => binding.name === name);
    requireGate(binding?.type === 'hyperdrive' && /^[0-9a-f]{32}$/.test(binding.id),
      `Required production binding ${name} is missing.`);
    const config = await get(`hyperdrive/configs/${binding.id}`);
    requireGate(config?.id === binding.id && config?.origin?.host === databaseHost &&
      config?.origin?.database === database && config?.origin?.port === 5432,
    `${name} does not resolve to the expected production database.`);
  }

  if (!cloudflareOnly) verifyLedger(queryLedger(pgEnv), manifest);
  requireGate(await current() === deploymentId, 'Production deployment changed during preflight.');
  const bindingMetadata = bindings.map(({ name, type, ...metadata }) =>
    ['secret_text', 'assets'].includes(type) ? { name, type } : { name, type, ...metadata })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const bindingsSha256 = hash(JSON.stringify(stable(bindingMetadata)));
  if (cloudflareOnly) {
    console.log(JSON.stringify({ candidate, baseline, deploymentId, bindingsSha256,
      expectedLedgerSha256: hash(JSON.stringify(manifest.slice(0, 80).map(row => [row.version, row.filename, row.checksum]))),
      migration, migrationHash }));
    return;
  }
  const summary = [
    '### M491 production preflight — read only',
    `- Candidate: \`${candidate}\``,
    `- Active and rollback version: \`${baseline}\` (100%)`,
    `- Deployment: \`${deploymentId}\``,
    `- Active binding metadata fingerprint: \`${bindingsSha256}\``,
    '- Reader and editorial binding origins match the verified production database.',
    `- Live ledger matches all 80 Git entries through \`${penultimate}\`.`,
    `- Only pending migration: \`${migration}\` (SHA-256 \`${migrationHash}\`).`,
    '- Nothing uploaded, migrated, activated, generated, or sent. Recheck live state before any write.',
  ].join('\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error instanceof GateError ? error.message : 'Unexpected preflight failure; no credential or response data emitted.');
    process.exitCode = 1;
  });
}
