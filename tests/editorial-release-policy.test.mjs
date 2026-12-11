import test from 'node:test';import assert from 'node:assert/strict';
import {isHumanManagedEditorial,canPublishEditorialRevision} from '../lib/media/editorial-release-policy.mjs';
test('human-managed drafts can be published by authorized editors; scheduled content requires explicit approval',()=>{
 for(const origin of ['manual','ai_assisted']) {assert.equal(isHumanManagedEditorial(origin),true);for(const status of ['draft','in_review'])assert.equal(canPublishEditorialRevision(origin,status,false),true);}
 for(const origin of ['automated','unknown','imported',null,undefined]){for(const status of ['draft','in_review'])assert.equal(canPublishEditorialRevision(origin,status,false),false);assert.equal(canPublishEditorialRevision(origin,'approved',false),false);assert.equal(canPublishEditorialRevision(origin,'approved',true),true);}
 for(const status of ['rejected','superseded','published'])assert.equal(canPublishEditorialRevision('manual',status,true),false);
});
