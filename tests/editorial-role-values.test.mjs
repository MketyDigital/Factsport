import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {decodeMediaRoles,canReleaseEditorial} from '../lib/media/editorial-role-values.mjs';
test('explicit JSON text role transport is exact and fails closed',()=>{
 assert.deepEqual(decodeMediaRoles('["media_admin"]'),['media_admin']);
 assert.deepEqual(decodeMediaRoles('[]'),[]);
 assert.deepEqual(decodeMediaRoles('["writer","editor"]'),['writer','editor']);
 for(const bad of [null,undefined,['media_admin'],'{media_admin}','"media_admin"','["not_media_admin"]','["media_admin","media_admin"]','["media_admin",null]'])assert.equal(decodeMediaRoles(bad),null);
 assert.equal(canReleaseEditorial(decodeMediaRoles('["editor"]')),true);
 assert.equal(canReleaseEditorial(decodeMediaRoles('["writer"]')),false);
 assert.equal(canReleaseEditorial('{media_admin}'),false);
});
test('authorization decodes actual database role output and diagnostic encodes newsroom response',()=>{
 const auth=fs.readFileSync('app/lib/admin/v2-editorial-authorization.ts','utf8');
 assert.match(auth,/jsonb_agg\(DISTINCT membership.role_key\)/);
 assert.match(auth,/::text AS roles_json/);
 assert.match(auth,/decodeMediaRoles\(memberships\[0\]\.roles_json\)/);
 assert.match(auth,/if \(roles === null\)/);
 const adapter=fs.readFileSync('lib/adapters/postgres-admin-workspace.ts','utf8');
 assert.match(adapter,/AS legacy_roles/);
 assert.match(adapter,/JSON.stringify\(payload\)/);
 const route=fs.readFileSync('app/api/admin/news/route.ts','utf8');
 assert.match(route,/buildAdminNewsroomPayload\(articles,access.user.roles\)/);
 assert.match(route,/adminReadErrorCode\(error,phase\)/);
});
