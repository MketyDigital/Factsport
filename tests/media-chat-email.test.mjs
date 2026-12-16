import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeChatEmail} from '../lib/media/chat-email.mjs';
test('chat email format is checked without claiming ownership',()=>{
 assert.equal(normalizeChatEmail(' Fan+sport@EXAMPLE.COM '),'Fan+sport@example.com');
 for(const bad of ['','bad','a@local','a@@example.com','a..b@example.com','a@-example.com','a@example.123','a b@example.com','a@x..com', 'a'.repeat(65)+'@example.com'])assert.equal(normalizeChatEmail(bad),null,bad);
});
