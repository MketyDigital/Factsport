import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeDeployment, postgresEnv, readManifest, verifyLedger } from '../ops/factsport-m491-production-preflight.mjs';

const manifest = Array.from({ length: 81 }, (_, version) => ({
  version, filename: `${String(version).padStart(4, '0')}_test.sql`, checksum: String(version).padStart(64, '0'),
}));

test('requires the entire matching ledger prefix, with 0080 still unapplied', () => {
  const live = manifest.slice(0, 80).map(row => ({ ...row }));
  verifyLedger(live, manifest);
  assert.throws(() => verifyLedger(live.slice(1), manifest), /exactly 80 entries/);
  assert.throws(() => verifyLedger(manifest, manifest), /exactly 80 entries/);
  live[79].checksum = '0'.repeat(64);
  assert.throws(() => verifyLedger(live, manifest), /differs at entry 79/);
});

test('blocks unknown versions and traffic splits', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  const version_id = 'b4ef325c-47b5-4e61-b9ac-e133c0ae64fe';
  assert.equal(activeDeployment([{ id, versions: [{ version_id, percentage: 100 }] }]), id);
  assert.throws(() => activeDeployment([{ id, versions: [{ version_id: id, percentage: 100 }] }]), /stop and reconcile/);
  assert.throws(() => activeDeployment([{ id, versions: [{ version_id, percentage: 99 }, { version_id: id, percentage: 1 }] }]), /stop and reconcile/);
});

test('rejects a different PostgreSQL identity and never forwards URL connection overrides', () => {
  const uri = 'postgresql://mketydbadmin:synthetic%40password@mketypostgres.postgres.database.azure.com/factsport_v2';
  const env = postgresEnv(`${uri}?host=elsewhere.invalid&sslmode=disable&options=-c+default_transaction_read_only%3Doff`);
  assert.equal(env.PGHOST, 'mketypostgres.postgres.database.azure.com');
  assert.equal(env.PGSSLMODE, 'verify-full');
  assert.equal(env.PGPASSWORD, 'synthetic@password');
  assert.match(env.PGOPTIONS, /default_transaction_read_only=on/);
  assert.throws(() => postgresEnv(uri.replace('/factsport_v2', '/other')), /does not match/);
  assert.throws(() => postgresEnv(uri.replace('azure.com', 'azure.com:5433')), /does not match/);
});

if (process.env.M491_CANDIDATE_CHECKOUT) {
  test('reads the pinned raw Git manifest from the candidate checkout', () => {
    const actual = readManifest(process.env.M491_CANDIDATE_CHECKOUT);
    assert.equal(actual[79].checksum, '0abb40c271d190a5ae15d56d611500627f481b26e431334a747d23d9bb1bf0f2');
    verifyLedger(actual.slice(0, 80), actual);
  });
}
