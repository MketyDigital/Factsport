import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createLiveScoreFrame,
  failedPollDelayMs,
  isLiveScoreStatus,
  isTerminalLiveScoreStatus,
  isLiveScoreHeartbeatDue,
  LIVE_SCORE_HEARTBEAT_MS,
  liveScoreFrameSignature,
  liveScorePulseSignature,
  liveScoreRoomProtocol,
  parseLiveScoreRoomProtocol,
} from '../lib/live/live-score-fanout.mjs';
import { LiveMatchFanout } from '../workers/factsport-live-match-fanout.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('live room identity is canonical and provider IDs cannot contain separators', () => {
  const protocol = liveScoreRoomProtocol('11111111-1111-4111-8111-111111111111', 'espn_123');
  assert.deepEqual(parseLiveScoreRoomProtocol(protocol), {
    matchId: '11111111-1111-4111-8111-111111111111', espnId: 'espn_123', mode: 'score',
  });
  assert.deepEqual(parseLiveScoreRoomProtocol('factsport.match.11111111-1111-4111-8111-111111111111.espn_123.full'), {
    matchId: '11111111-1111-4111-8111-111111111111', espnId: 'espn_123', mode: 'full',
  });
  assert.equal(parseLiveScoreRoomProtocol('factsport.match.11111111-1111-4111-8111-111111111111.espn.123.full'), null);
  assert.equal(parseLiveScoreRoomProtocol('factsport.live.v1'), null);
});

test('fan-out signature excludes fetch timestamps but includes match changes', () => {
  const normalized = {
    status: 'LIVE', home_score: 1, away_score: 0, displayClock: "37'",
    stats: { home: { possession: '55%' }, away: {} }, lineups: { home: [], away: [] },
    events: [{ id: 'goal-1' }], venue: null, referees: [],
  };
  const first = createLiveScoreFrame(normalized, 'match-1', 'espn-1', '2026-12-07T10:00:00.000Z');
  const same = createLiveScoreFrame(normalized, 'match-1', 'espn-1', '2026-12-07T10:00:03.000Z');
  assert.equal(liveScoreFrameSignature(first), liveScoreFrameSignature(same));
  assert.equal(liveScorePulseSignature(first), liveScorePulseSignature(same));
  const clockOnlyChange = createLiveScoreFrame({ ...normalized, displayClock: "38'" }, 'match-1', 'espn-1');
  assert.notEqual(liveScoreFrameSignature(first), liveScoreFrameSignature(clockOnlyChange));
  assert.notEqual(liveScorePulseSignature(first), liveScorePulseSignature(clockOnlyChange));
  const secondsA=createLiveScoreFrame({...normalized,displayClock:'37:01'},'match-1','espn-1');
  const secondsB=createLiveScoreFrame({...normalized,displayClock:'37:25'},'match-1','espn-1');
  assert.equal(liveScoreFrameSignature(secondsA),liveScoreFrameSignature(secondsB));
  assert.equal(liveScorePulseSignature(secondsA),liveScorePulseSignature(secondsB));
  const eventOnlyChange = createLiveScoreFrame({ ...normalized, events: [{ id: 'goal-2' }] }, 'match-1', 'espn-1');
  assert.notEqual(liveScoreFrameSignature(first), liveScoreFrameSignature(eventOnlyChange));
  assert.equal(liveScorePulseSignature(first), liveScorePulseSignature(eventOnlyChange));
  const changed = createLiveScoreFrame({ ...normalized, home_score: 2 }, 'match-1', 'espn-1');
  assert.notEqual(liveScoreFrameSignature(first), liveScoreFrameSignature(changed));
});

test('live and terminal status classes are explicit and provider failures back off', () => {
  assert.equal(isLiveScoreStatus('HT'), true);
  assert.equal(isLiveScoreStatus('SCHEDULED'), false);
  assert.equal(isTerminalLiveScoreStatus('FT'), true);
  assert.equal(isTerminalLiveScoreStatus('LIVE'), false);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(failedPollDelayMs), [3000, 6000, 12000, 24000, 30000, 30000]);
  assert.equal(LIVE_SCORE_HEARTBEAT_MS, 30_000);
  assert.equal(isLiveScoreHeartbeatDue('2026-12-07T10:00:00.000Z', Date.parse('2026-12-07T10:00:29.999Z')), false);
  assert.equal(isLiveScoreHeartbeatDue('2026-12-07T10:00:00.000Z', Date.parse('2026-12-07T10:00:30.000Z')), true);
  assert.equal(isLiveScoreHeartbeatDue(null), true);
});

test('one room poll broadcasts a shared frame and suppresses unchanged ESPN payloads', async () => {
  const values = new Map();
  let scheduledAlarm = null;
  const storage = {
    get: async key => values.get(key),
    put: async (key, value) => values.set(key, value),
    delete: async key => values.delete(key),
    getAlarm: async () => scheduledAlarm,
    setAlarm: async value => { scheduledAlarm = value; },
    deleteAlarm: async () => { scheduledAlarm = null; },
  };
  const makeSocket = mode => ({
    readyState: 1,
    frames: [],
    attachment: { matchId: '11111111-1111-4111-8111-111111111111', espnId: 'espn-1', mode, needsFreshSnapshot: false },
    deserializeAttachment() { return this.attachment; },
    serializeAttachment(attachment) { this.attachment = attachment; },
    send(frame) { this.frames.push(JSON.parse(frame)); },
    close() { this.readyState = 3; },
  });
  const sockets = [makeSocket('score'), makeSocket('full')];
  const state = { storage, getWebSockets: () => sockets };
  const room = new LiveMatchFanout(state);
  const originalFetch = globalThis.fetch;
  let providerReads = 0;
  let homeScore = '1';
  let displayClock = "37'";
  globalThis.fetch = async () => {
    providerReads++;
    return new Response(JSON.stringify({
      header: { id: 'espn-1', competitions: [{ id: 'espn-1',
        competitors: [
          { homeAway: 'home', score: homeScore, team: { id: 'home', displayName: 'Home' } },
          { homeAway: 'away', score: '0', team: { id: 'away', displayName: 'Away' } },
        ],
        status: { type: { state: 'in', description: 'In Progress' }, displayClock },
      }] },
      commentary: [],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    await room.alarm();
    assert.equal(providerReads, 1);
    assert.deepEqual(sockets.map(socket => socket.frames.length), [1, 1]);
    assert.equal('events' in sockets[0].frames[0].data, false);
    assert.equal('events' in sockets[1].frames[0].data, true);

    await room.alarm();
    assert.equal(providerReads, 2);
    assert.deepEqual(sockets.map(socket => socket.frames.length), [1, 1]);

    displayClock = "38'";
    await room.alarm();
    assert.equal(providerReads, 3);
    assert.deepEqual(sockets.map(socket => socket.frames.length), [2, 2]);
    assert.equal(sockets[1].frames[1].data.displayClock,"38'");

    sockets[0].attachment.needsFreshSnapshot = true;
    await room.alarm();
    assert.equal(providerReads, 4);
    assert.deepEqual(sockets.map(socket => socket.frames.length), [3, 2]);
    assert.equal(sockets[0].frames[2].data.displayClock, "38'");
    assert.equal(sockets[0].attachment.needsFreshSnapshot, false);

    homeScore = '2';
    await room.alarm();
    assert.equal(providerReads, 5);
    assert.deepEqual(sockets.map(socket => socket.frames.length), [4, 3]);
    assert.equal(sockets[0].frames[3].data.home_score, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('ten thousand viewers share one ESPN poll and receive one minute-change broadcast', async () => {
  const values = new Map();
  let scheduledAlarm = null;
  const storage = {
    get: async key => values.get(key),
    put: async (key, value) => values.set(key, value),
    delete: async key => values.delete(key),
    getAlarm: async () => scheduledAlarm,
    setAlarm: async value => { scheduledAlarm = value; },
    deleteAlarm: async () => { scheduledAlarm = null; },
  };
  let messagesSent = 0;
  const sockets = Array.from({ length: 10_000 }, () => ({
    readyState: 1,
    deserializeAttachment: () => ({
      matchId: '11111111-1111-4111-8111-111111111111',
      espnId: 'espn-1',
      mode: 'score',
      needsFreshSnapshot: false,
    }),
    send() { messagesSent++; },
    close() {},
  }));
  const room = new LiveMatchFanout({ storage, getWebSockets: () => sockets });
  const originalFetch = globalThis.fetch;
  let providerReads = 0;
  let displayClock = "37'";
  let homeScore = '1';
  globalThis.fetch = async () => {
    providerReads++;
    return new Response(JSON.stringify({
      header: { id: 'espn-1', competitions: [{ id: 'espn-1',
        competitors: [
          { homeAway: 'home', score: homeScore, team: { id: 'home' } },
          { homeAway: 'away', score: '0', team: { id: 'away' } },
        ],
        status: { type: { state: 'in', description: 'In Progress' }, displayClock },
      }] },
    }), { status: 200 });
  };

  try {
    await room.alarm();
    assert.equal(providerReads, 1);
    assert.equal(messagesSent, 10_000);

    displayClock = "38'";
    await room.alarm();
    assert.equal(providerReads, 2);
    assert.equal(messagesSent, 20_000);

    homeScore = '2';
    await room.alarm();
    assert.equal(providerReads, 3);
    assert.equal(messagesSent, 30_000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('provider reads scale with unique active matches, not with viewers', async () => {
  let providerReads = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const eventId = new URL(String(input)).searchParams.get('event');
    assert.ok(eventId);
    providerReads++;
    return new Response(JSON.stringify({
      header: { id: eventId, competitions: [{ id: eventId,
        competitors: [
          { homeAway: 'home', score: '0', team: { id: 'home' } },
          { homeAway: 'away', score: '0', team: { id: 'away' } },
        ],
        status: { type: { state: 'in', description: 'In Progress' }, displayClock: "12'" },
      }] },
    }), { status: 200 });
  };

  try {
    for (let index = 0; index < 4; index++) {
      const values = new Map();
      const storage = {
        get: async key => values.get(key),
        put: async (key, value) => values.set(key, value),
        delete: async key => values.delete(key),
        getAlarm: async () => null,
        setAlarm: async () => {},
        deleteAlarm: async () => {},
      };
      const sockets = Array.from({ length: 250 }, () => ({
        readyState: 1,
        deserializeAttachment: () => ({
          matchId: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
          espnId: `espn-${index + 1}`,
          mode: 'score',
          needsFreshSnapshot: false,
        }),
        send() {},
        close() {},
      }));
      const room = new LiveMatchFanout({ storage, getWebSockets: () => sockets });
      await room.alarm();
    }
    assert.equal(providerReads, 4, 'four fixtures require four provider reads no matter the 1,000 viewers');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('healthy Azure updates avoid DO ESPN polls and a stale Azure feed activates direct fallback', async () => {
  const matchId = '11111111-1111-4111-8111-111111111111';
  const leaseId = '22222222-2222-4222-8222-222222222222';
  const values = new Map([
    ['azureLeaseId', leaseId],
    ['azurePollerActive', true],
  ]);
  let scheduledAlarm = null;
  const storage = {
    get: async key => values.get(key),
    put: async (key, value) => values.set(key, value),
    delete: async key => values.delete(key),
    getAlarm: async () => scheduledAlarm,
    setAlarm: async value => { scheduledAlarm = value; },
    deleteAlarm: async () => { scheduledAlarm = null; },
  };
  const socket = {
    readyState: 1,
    frames: [],
    deserializeAttachment: () => ({ matchId, espnId: 'espn-1', mode: 'score', needsFreshSnapshot: false }),
    serializeAttachment() {},
    send(frame) { this.frames.push(JSON.parse(frame)); },
    close() {},
  };
  const state = { storage, getWebSockets: () => [socket] };
  const room = new LiveMatchFanout(state, {
    FACTSPORT_LIVE_AZURE_PRIMARY: 'true',
    FACTSPORT_LIVE_POLL_ROOM_URL: 'https://function.example/api/media/live-room',
    FACTSPORT_LIVE_SYNC_TOKEN: 'x'.repeat(64),
  });
  const summary = {
    header: { id: 'espn-1', competitions: [{ id: 'espn-1',
      competitors: [
        { homeAway: 'home', score: '1', team: { id: 'home', displayName: 'Home' } },
        { homeAway: 'away', score: '0', team: { id: 'away', displayName: 'Away' } },
      ],
      status: { type: { state: 'in', description: 'In Progress' }, displayClock: "37'" },
    }] },
    commentary: [],
  };
  const observedAt = new Date().toISOString();
  const originalFetch = globalThis.fetch;
  let providerReads = 0;
  globalThis.fetch = async input => {
    if (String(input).startsWith('https://function.example/')) return new Response(null, { status: 204 });
    providerReads++;
    return new Response(JSON.stringify(summary), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const ingested = await room.ingestAzureSnapshot(new Request('https://room.internal/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, espnId: 'espn-1', leaseId, observedAt, summary }),
    }));
    assert.equal(ingested.status, 204);
    assert.equal(socket.frames.length, 1);

    await room.alarm();
    assert.equal(providerReads, 0, 'a healthy Azure heartbeat keeps ESPN polling off the DO');

    values.set('azureLastSeenAt', Date.now() - 91_000);
    await room.alarm();
    assert.equal(providerReads, 1, 'the DO resumes direct ESPN polling after the Azure watchdog expires');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Cloudflare deploy config creates one SQLite room class and the browser does not poll every 3 seconds', () => {
  const config = read('cloudflare.config.ts');
  const entry = read('worker/index.ts');
  const route = read('app/api/media/live/matches/[id]/stream/route.ts');
  const fetcher = read('app/utils/liveFetcher.ts');
  const provider = read('app/providers/MatchLiveProvider.tsx');
  const listings = read('app/components/MatchesClientView.tsx');
  const home = read('app/components/HomeDashboardClient.tsx');
  assert.match(config, /cfExports\.durableObject\(\{ storage: "sqlite" \}\)/);
  assert.match(config, /FACTSPORT_LIVE_MATCH_ROOMS: bindings\.durableObject/);
  assert.match(config, /FACTSPORT_FAST_LIVE_BACKEND: bindings\.text\("postgres"\)/);
  assert.match(entry, /export \{ LiveMatchFanout \}/);
  assert.match(route, /getPostgresMatchById\(matchId\)/);
  assert.match(route, /s-maxage=5/);
  assert.match(route, /isLiveScoreStatus\(match\.status\)/);
  assert.match(route, /origin !== new URL\(request\.url\)\.origin/);
  assert.match(fetcher, /new WebSocket\(/);
  assert.doesNotMatch(fetcher, /FALLBACK_POLL_MS|startFallback/);
  assert.match(fetcher, /fetchLiveScoreSnapshotDeduplicated\(\)/);
  assert.match(fetcher, /const channelKey = matchId/);
  assert.match(fetcher, /switchChannelMode\(channel, 'full'\)/);
  assert.match(listings, /STATUS_CHECK_LEAD_MS/);
  assert.match(listings, /fetchLiveScoreSnapshotDeduplicated\(\)/);
  assert.match(home, /fetchLiveScoreSnapshotDeduplicated\(\)/);
  assert.match(home, /setInterval\(\(\) => void refresh\(\), 60_000\)/);
  assert.match(read('workers/factsport-live-match-fanout.mjs'), /at most every 30s/);
  assert.match(provider, /pollInterval = finalResultVerified \|\| finalResultCheckWindowComplete \? null/);
});

test('native upgrade path returns the room response without Vinext serialization',()=>{
 const worker=read('worker/index.ts');
 assert.match(worker,/return liveStream\(request,\{params:\{id:match\[1\]\}\}\)/);
 assert.match(worker,/publicHost&&request\.method==='GET'/);
 const provider=read('app/providers/MatchLiveProvider.tsx');
 assert.match(provider,/isLive \? \(await fetchStoredMatchDetailDeduplicated/);
 const route=read('app/api/media/live/matches/[id]/route.ts');
 assert.ok(route.indexOf('if (storedOnly)')<route.indexOf('const upstreamUrl'));
});

test('HTTP-only live viewers share one bounded room recovery poll and receive complete match detail',async()=>{
 const values=new Map();let reads=0;
 const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v)};
 const room=new LiveMatchFanout({storage,getWebSockets:()=>[]});
 room.fetchEspnSummary=async()=>{reads++;return {header:{competitions:[{id:'espn-1',competitors:[{homeAway:'home',score:'1',team:{id:'h'}},{homeAway:'away',score:'0',team:{id:'a'}}],status:{type:{state:'in',description:'In Progress'},displayClock:"38'"}}]}};};
 const url='https://room.internal/snapshot?matchId=11111111-1111-4111-8111-111111111111&espnId=espn-1';
 const responses=await Promise.all(Array.from({length:50},()=>room.fetch(new Request(url))));
 assert.equal(reads,1);
 for(const response of responses){assert.equal(response.status,200);const data=await response.json();assert.equal(data.displayClock,"38'");assert.equal(data.home_score,1);assert.ok(Array.isArray(data.events));}
 await room.fetch(new Request(url));assert.equal(reads,1);
});
