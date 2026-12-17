import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('compact chat composer has one optional marketing checkbox and one submission action',()=>{
 const source=fs.readFileSync('app/components/FanZoneChat.tsx','utf8');
 assert.match(source,/const \[marketingConsent,setMarketingConsent\]=useState\(false\)/);
 assert.match(source,/type="checkbox" checked=\{marketingConsent\}/);
 assert.equal((source.match(/type="submit"/g)||[]).length,1);
 assert.doesNotMatch(source,/name="joinAction"/);
 assert.match(source,/email:validEmail, marketingConsent/);
 assert.match(source,/href="\/privacy-policy"/);
 assert.match(source,/href="\/terms"/);
 assert.match(source,/!joined&&<>/);
 assert.match(source,/sessionRequired===true/);
 assert.match(source,/setChatSession\('active'\)/);
 assert.match(source,/appearance: joined\?'interaction-only':'always'/);
});
