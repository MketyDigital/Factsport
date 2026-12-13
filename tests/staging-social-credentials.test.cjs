const test=require('node:test');
const assert=require('node:assert/strict');
const {prepare}=require('../scripts/prepare-staging-social-credentials.cjs');
test('staging credentials preserve existing unrelated bindings and never activate providers',()=>{
 const base={FACTSPORT_STAGING_TOKEN:'existing',FACTSPORT_MEDIA_AI_AUTOMATION_READY:'true'};
 const env={FACTSPORT_STAGING_META_PAGE_1_ACCESS_TOKEN:'a'.repeat(80),FACTSPORT_STAGING_META_PAGE_2_ACCESS_TOKEN:'b'.repeat(80),
 FACTSPORT_STAGING_TELEGRAM_BOT_TOKEN:'123456789:'+'c'.repeat(32),FACTSPORT_STAGING_BUFFER_API_KEY:'d'.repeat(40),FACTSPORT_STAGING_BUFFER_ORGANIZATION_ID:'org_123',
 FACTSPORT_STAGING_SOCIAL_ADAPTER_URL:'https://example.invalid/social',FACTSPORT_STAGING_SOCIAL_ADAPTER_TOKEN:'e'.repeat(64),FACTSPORT_SOCIAL_PROVIDER_META_READY:'true'};
 const out=prepare(base,env);
 assert.equal(out.FACTSPORT_META_PAGE_1_ACCESS_TOKEN,env.FACTSPORT_STAGING_META_PAGE_1_ACCESS_TOKEN);
 assert.equal(out.FACTSPORT_META_PAGE_2_ACCESS_TOKEN,env.FACTSPORT_STAGING_META_PAGE_2_ACCESS_TOKEN);
 assert.equal(out.FACTSPORT_TELEGRAM_BOT_TOKEN,env.FACTSPORT_STAGING_TELEGRAM_BOT_TOKEN);
 assert.equal(out.FACTSPORT_BUFFER_TRANSPORT,'direct');
 assert.equal(out.FACTSPORT_BUFFER_ORGANIZATION_ID,'org_123');
 assert.equal(out.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_URL,'https://example.invalid/social');
 assert.equal(out.FACTSPORT_STAGING_TOKEN,'existing');
 assert.equal(out.FACTSPORT_MEDIA_AI_AUTOMATION_READY,'true');
 assert.equal(Object.keys(out).some(k=>/^FACTSPORT_SOCIAL_(PROVIDER|MEDIA)_.*_READY$/.test(k)),false);
 assert.deepEqual(prepare(base,{}),base);
 assert.equal(Object.keys(base).length,2);
});
test('invalid, partial or conflicting staging credential input is rejected',()=>{
 for(const env of [
  {FACTSPORT_STAGING_META_PAGE_2_ACCESS_TOKEN:'short'},
  {FACTSPORT_STAGING_TELEGRAM_BOT_TOKEN:'invalid'},
  {FACTSPORT_STAGING_BUFFER_ORGANIZATION_ID:'org'},
  {FACTSPORT_STAGING_SOCIAL_ADAPTER_URL:'https://example.invalid/social'},
  {FACTSPORT_STAGING_SOCIAL_ADAPTER_URL:'https://example.invalid/social?sig=secret',FACTSPORT_STAGING_SOCIAL_ADAPTER_TOKEN:'e'.repeat(64)},
  {FACTSPORT_STAGING_SOCIAL_ADAPTER_URL:'https://user:secret@example.invalid/social',FACTSPORT_STAGING_SOCIAL_ADAPTER_TOKEN:'e'.repeat(64)}
 ])assert.throws(()=>prepare({},env));
 assert.throws(()=>prepare({FACTSPORT_META_PAGE_1_ACCESS_TOKEN:'existing'},{FACTSPORT_STAGING_META_PAGE_1_ACCESS_TOKEN:'a'.repeat(80)}),/Conflicting/);
});
