import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprintAiFacts, validateAiEditorialBody } from '../lib/media/ai-editorial-jobs.mjs';

const sources = ['match-a', 'match-b'];
const good = JSON.stringify({
  bodyMarkdown: 'The fixture is scheduled for Saturday at 15:00 UTC, according to the current Factsport match record.\n\nThe match record lists North FC against South FC for the Premier Division fixture.',
  claimEvidence: [
    { text: 'The fixture is scheduled for Saturday at 15:00 UTC, according to the current Factsport match record.', sourceIds: ['match-a'] },
    { text: 'The match record lists North FC against South FC for the Premier Division fixture.', sourceIds: ['match-a'] },
  ],
});

test('AI source snapshot fingerprint is stable and changes when facts change', async () => {
  assert.equal(await fingerprintAiFacts({ ids: ['a'], score: 1 }), await fingerprintAiFacts({ ids: ['a'], score: 1 }));
  assert.notEqual(await fingerprintAiFacts({ ids: ['a'], score: 1 }), await fingerprintAiFacts({ ids: ['a'], score: 2 }));
});

test('AI article body requires exact paragraph coverage with references to supplied source IDs', () => {
  const result = validateAiEditorialBody(good, sources);
  assert.equal(result.claimSourceRefs.length, 2);
  assert.deepEqual(result.claimSourceRefs[0], { paragraph: 1, sourceIds: ['match-a'] });
});

test('AI article body rejects missing references, invented source IDs, and uncovered prose', () => {
  const noRef = JSON.parse(good); noRef.claimEvidence[1].sourceIds = [];
  assert.throws(() => validateAiEditorialBody(JSON.stringify(noRef), sources), /claim_source/);
  const unknown = JSON.parse(good); unknown.claimEvidence[1].sourceIds = ['unknown'];
  assert.throws(() => validateAiEditorialBody(JSON.stringify(unknown), sources), /claim_source/);
  const extra = JSON.parse(good); extra.bodyMarkdown += '\n\nThis sentence has no evidence.';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(extra), sources), /claim_coverage/);
});

test('AI article body rejects non-JSON and canned AI language', () => {
  assert.throws(() => validateAiEditorialBody('A fluent but unstructured response.', sources), /not_json/);
  const canned = JSON.parse(good);
  canned.bodyMarkdown = 'As an AI, I cannot verify that, and this sentence is deliberately long enough to pass the minimum article body check.\n\nThe match record lists North FC against South FC.';
  canned.claimEvidence[0].text = 'As an AI, I cannot verify that, and this sentence is deliberately long enough to pass the minimum article body check.';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(canned), sources), /coverage/);
});
