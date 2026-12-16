import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('chat entry is one action with explicit optional marketing choice',()=>{
 const source=fs.readFileSync('app/components/FanZoneChat.tsx','utf8');
 assert.doesNotMatch(source,/type="checkbox"/);
 assert.match(source,/value="chat"/);
 assert.match(source,/value="subscribe"/);
 assert.match(source,/submitter\?\.value==='subscribe'/);
 assert.match(source,/setJoined\(\{email:validEmail,marketingConsent\}\)/);
 assert.match(source,/href="\/privacy-policy"/);
 assert.match(source,/href="\/terms"/);
});
