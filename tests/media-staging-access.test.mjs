import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isMediaAutomationPath, isMediaAdminApiPath, isPublicMediaReadPath, isPredictionAccountPath } from '../lib/media/staging-access.mjs';

test('only explicit bearer-authenticated Media automation paths are routed', () => {
  for (const p of ['/api/internal/live-ingest','/api/internal/editorial-ai/generate',
    '/api/internal/social/claim','/api/internal/social/deliver','/api/internal/social/result',
    '/api/internal/social/events/process','/api/internal/social/events/dispatch']) {
    assert.equal(isMediaAutomationPath(p), true);
  }
  for (const p of ['/api/internal','/api/internal/social','/api/internal/social/deliver/',
    '/api/internal/social/deliver/extra','/api/matches','/api/v2/staging/db-preflight',
    '/api/internal/social/events','/api/internal/social/events/process/extra','/api/v2/staging/match-social-preflight']) {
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
    ['/api/admin/news','GET'], ['/api/admin/news/id/revisions','GET'], ['/api/admin/social/media','GET'],
    ['/api/admin/results-review/id','POST']]) {
    assert.equal(isMediaAdminApiPath(p,method),true,p);
  }
  for (const [p,method] of [
    ['/api/admin/news','POST'], ['/api/admin/news/extra','GET'], ['/api/admin/users','GET'], ['/api/admin/reset-monthly','POST'],
    ['/api/admin/settings','POST'], ['/api/admin/tv/episodes','GET'],
    ['/api/admin/media/id/usage','POST'], ['/api/admin/media/id/extra','GET'],
    ['/api/admin/media','DELETE'], ['/api/matches','GET']]) {
    assert.equal(isMediaAdminApiPath(p,method),false,p);
  }
  const middleware = fs.readFileSync('middleware.ts','utf8');
  assert.match(middleware, /isMediaAdminApiPath\(pathname, request.method\)\) &&\s+Boolean\(request.cookies.get/);
});

test('ordinary browser Media reads work without exposing account, private diagnostics or writes', () => {
  for (const p of ['/', '/matches', '/live', '/news/a', '/match/a', '/tournaments/PL', '/api/matches', '/api/media/live-scores', '/api/media/live/matches/id/stream', '/api/media/news/cover.png', '/robots.txt']) {
    assert.equal(isPublicMediaReadPath(p,'GET'),true,p);
    assert.equal(isPublicMediaReadPath(p,'POST'),false,p);
  }
  for (const p of ['/admin','/admin/settings/ai','/api/admin/news','/api/admin/users','/api/v2/health','/api/v2/staging/db-preflight','/api/internal/live-ingest','/api/cron/morning-post','/api/prediction/submit','/api/settle','/register','/login','/api/media/chat/unknown','/api/media/videos/private/preview']) assert.equal(isPublicMediaReadPath(p,'GET'),false,p);
  for (const p of ['/register','/login','/forgot-password','/dashboard','/dashboard/settings','/vip/upgrade']) assert.equal(isPredictionAccountPath(p),true,p);
  assert.equal(isPredictionAccountPath('/media-login'),false);
});


test('match automation is separately authenticated and never a public read',()=>{
  const process=fs.readFileSync('app/api/internal/social/events/process/route.ts','utf8');
  const dispatch=fs.readFileSync('app/api/internal/social/events/dispatch/route.ts','utf8');
  for(const path of ['/api/internal/social/events/process','/api/internal/social/events/dispatch','/api/v2/staging/match-social-preflight'])assert.equal(isPublicMediaReadPath(path,'GET'),false);
  assert.match(process,/if\(!\(await authorized\(request\)\)\)/);
  assert.match(dispatch,/isSocialDispatcherRequestAuthorized\(request\)/);
  const preflight=fs.readFileSync('app/api/v2/staging/match-social-preflight/route.ts','utf8');
  assert.match(preflight,/FACTSPORT_ENVIRONMENT!=='staging'/);
  assert.match(preflight,/x-factsport-staging-token/);
  assert.match(preflight,/if\(!\(await stagingAuthorized\(request\)\)\)/);
  assert.doesNotMatch(preflight,/export async function POST|dispatchSocialProvider|INSERT INTO|UPDATE public\./);
  const config=fs.readFileSync('cloudflare.config.ts','utf8');
  assert.match(config,/FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE: bindings\.hyperdrive\(/);
  assert.match(config,/id: process\.env\.FACTSPORT_MEDIA_AUTOMATION_HYPERDRIVE_ID/);
  const ci=fs.readFileSync('.github/workflows/v2-app-staging.yml','utf8');
  assert.match(ci,/factsport_v2_media_automation_writer_app/);
  assert.match(ci,/\.origin_connection_limit == 5/);
  assert.match(ci,/\.automation\.capture_enabled == false/);
  assert.match(ci,/\.dispatcher\.dispatch_enabled == false/);
});
