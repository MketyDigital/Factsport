import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isMediaAutomationPath, isMediaAdminApiPath } from '../lib/media/staging-access.mjs';

test('only explicit bearer-authenticated Media automation paths are routed', () => {
  for (const p of ['/api/internal/live-ingest','/api/internal/editorial-ai/generate',
    '/api/internal/social/claim','/api/internal/social/deliver','/api/internal/social/result']) {
    assert.equal(isMediaAutomationPath(p), true);
  }
  for (const p of ['/api/internal','/api/internal/social','/api/internal/social/deliver/',
    '/api/internal/social/deliver/extra','/api/matches','/api/v2/staging/db-preflight']) {
    assert.equal(isMediaAutomationPath(p), false);
  }
  const middleware = fs.readFileSync('middleware.ts', 'utf8');
  assert.match(middleware, /request\.method === 'POST' &&\s+isMediaAutomationPath\(pathname\)/);
  assert.match(middleware, /!isMediaAutomationRequest/);
  assert.match(middleware, /startsWith\('Bearer '\)/);
  assert.match(middleware, /if \(isMediaAutomationPath\(pathname\) \|\| isMediaAdminApiPath/);
  assert.match(fs.readFileSync('app/api/internal/live-ingest/route.ts','utf8'), /if \(!await authorized\(request\)\)/);
  assert.match(fs.readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8'), /isEditorialAiAutomationAuthorized\(request\)/);
  for (const action of ['claim','deliver','result']) {
    assert.match(fs.readFileSync('app/api/internal/social/'+action+'/route.ts','utf8'), /isSocialDispatcherRequestAuthorized\(request\)/);
  }
});

test('Media Entra session routing does not open legacy or arbitrary admin APIs', () => {
  for (const [p,method] of [
    ['/api/admin/media','GET'], ['/api/admin/media','POST'],
    ['/api/admin/media/id/usage','GET'], ['/api/admin/media/videos/id/preview','GET'],
    ['/api/admin/media/videos/id/refresh','POST'], ['/api/admin/media/videos/tus-upload','POST'],
    ['/api/admin/news/id/revisions','GET'], ['/api/admin/social/media','GET'],
    ['/api/admin/results-review/id','POST']]) {
    assert.equal(isMediaAdminApiPath(p,method),true,p);
  }
  for (const [p,method] of [
    ['/api/admin/users','GET'], ['/api/admin/reset-monthly','POST'],
    ['/api/admin/settings','POST'], ['/api/admin/tv/episodes','GET'],
    ['/api/admin/media/id/usage','POST'], ['/api/admin/media/id/extra','GET'],
    ['/api/admin/media','DELETE'], ['/api/matches','GET']]) {
    assert.equal(isMediaAdminApiPath(p,method),false,p);
  }
  const middleware = fs.readFileSync('middleware.ts','utf8');
  assert.match(middleware, /isMediaAdminApiPath\(pathname, request.method\)\) &&\s+Boolean\(request.cookies.get/);
});
