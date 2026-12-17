import { NextResponse } from 'next/server';
import { anonymousCommunityVisitor, ensureAnonymousMediaSession } from '@/lib/media/anonymous-community-visitor';
import { withFactsportCommunityPostgres } from '@/lib/adapters/postgres-client';
import { verifyMediaCommunityTurnstile } from '@/lib/media/community-turnstile';
import { env } from 'cloudflare:workers';
import { normalizeChatEmail } from '@/lib/media/chat-email.mjs';
import { mediaChatConfigured, verifyMediaChatDatabase } from '@/lib/media/community-chat-readiness';
import { listPostgresPublicChatMessages, validCommunityMatchId } from '@/lib/adapters/postgres-community';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };

/**
 * Legacy chat D1 Worker is archived for reference only.
 * Runtime requires isolated Factsport PostgreSQL migration 0044 and reader grants.
 */
export async function GET(request: Request) {
  if ((env.FACTSPORT_MEDIA_COMMUNITY_BACKEND ?? process.env.FACTSPORT_MEDIA_COMMUNITY_BACKEND) !== 'postgres') {
    return NextResponse.json({ error: 'Media community is not yet enabled.' }, { status: 503, headers });
  }
  const matchId = new URL(request.url).searchParams.get('match_id');
  if (!validCommunityMatchId(matchId)) {
    return NextResponse.json({ error: 'Invalid match identifier.' }, { status: 400, headers });
  }
  try {
    if (new URL(request.url).searchParams.get('session') === '1') {
      if(!mediaChatConfigured() || (env.FACTSPORT_MEDIA_CHAT_WRITES !== 'enabled' && env.FACTSPORT_MEDIA_COMMUNITY_WRITES !== 'enabled'))return NextResponse.json({session:'unavailable'},{status:503,headers});
      const visitor=await ensureAnonymousMediaSession(request);
      const rows=await withFactsportCommunityPostgres(sql=>sql`SELECT public.get_media_chat_session(${visitor.tokenHash}) AS state`);
      const state=rows[0]?.state;
      const response=NextResponse.json({session:state==='active'||state==='blocked'?state:'join'},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
      if(visitor.setCookie)response.headers.append('Set-Cookie',visitor.setCookie);
      return response;
    }
    const rows = await listPostgresPublicChatMessages(matchId);
    const response = NextResponse.json({ messages: rows }, { headers });
    return response;
  } catch {
    return NextResponse.json({ error: 'Media community temporarily unavailable.' }, { status: 503, headers });
  }
}

// No account or Prediction entitlement. Chat collects a private, unverified email. A visitor receives an opaque,
// signed HttpOnly cookie; writes use a dedicated PostgreSQL role and stored
// functions with per-visitor uniqueness and network rate limits.
export async function POST(request: Request) {
  if ((env.FACTSPORT_MEDIA_COMMUNITY_BACKEND ?? process.env.FACTSPORT_MEDIA_COMMUNITY_BACKEND) !== 'postgres' ||
      !mediaChatConfigured() || (env.FACTSPORT_MEDIA_COMMUNITY_WRITES !== 'enabled' && env.FACTSPORT_MEDIA_CHAT_WRITES !== 'enabled')) {
    return NextResponse.json({ error: 'Media participation is not yet enabled.' }, { status: 503, headers });
  }
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > 4096) {
    return NextResponse.json({ error: 'Submission too large.' }, { status: 413, headers });
  }
  try {
    const visitor = await anonymousCommunityVisitor(request);
    const bodyText = await request.text();
    if (bodyText.length > 4096) {
      return NextResponse.json({ error: 'Submission too large.' }, { status: 413, headers });
    }
    const body = JSON.parse(bodyText);
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !['match_id', 'message', 'reply_to_id', 'turnstileToken', 'email', 'marketingConsent', 'session'].includes(key))) {
      return NextResponse.json({ error: 'Unexpected submission fields.' }, { status: 400, headers });
    }
    const returning=body.session===true;
    const email=returning?null:normalizeChatEmail(body.email);
    if(returning ? ('email' in body || 'marketingConsent' in body) : ('session' in body || !email || typeof body.marketingConsent!=='boolean'))return NextResponse.json({error:'Invalid chat session or email preference.'},{status:400,headers});
    const matchId = body.match_id;
    const value = body.message;
    const replyId = body.reply_to_id ?? null;
    if (replyId !== null && !validCommunityMatchId(replyId)) {
      return NextResponse.json({ error: 'Invalid reply reference.' }, { status: 400, headers });
    }
    if (!validCommunityMatchId(matchId) || typeof value !== 'string' ||
        value.trim().length < 1 || value.trim().length > 200) {
      return NextResponse.json({ error: 'Invalid match or content.' }, { status: 400, headers });
    }
    if (!(await verifyMediaCommunityTurnstile(request, body.turnstileToken, 'media-chat'))) {
      return NextResponse.json(
        { error: 'Please complete visitor verification and try again.' },
        { status: 403, headers },
      );
    }
    if(!(await verifyMediaChatDatabase()))return NextResponse.json({error:'Community participation is temporarily unavailable.'},{status:503,headers});
    const rows = await withFactsportCommunityPostgres(sql => returning ? sql`
      SELECT public.submit_media_chat_session(${visitor.tokenHash}, ${visitor.networkHash}, ${matchId}::uuid, ${value.trim()}, ${replyId}::uuid) AS result
    ` : sql`
      SELECT public.submit_media_chat_with_email(
        ${visitor.tokenHash}, ${visitor.networkHash},
        ${matchId}::uuid, ${value.trim()}, ${replyId}::uuid, ${email}, ${body.marketingConsent}
      ) AS result
    `);
    const response = NextResponse.json({ messageId: rows[0]?.result, session:'active' }, {
      status: 201, headers,
    });
    if (visitor.setCookie) response.headers.append('Set-Cookie', visitor.setCookie);
    return response;
  } catch (error) {
    const sqlCode = (error as { code?: string }).code;
    if(sqlCode==='P0002')return NextResponse.json({error:'Please rejoin the chat.',sessionRequired:true},{status:409,headers});
    const status = sqlCode === '23505' ? 409 : sqlCode === '23514' ? 429
      : sqlCode === '22023' ? 422 : sqlCode === '42501' ? 403
      : error instanceof SyntaxError ? 400
      : error instanceof Error && /Cross-origin|Invalid content type|Verified network identity/.test(error.message) ? 403
      : 503;
    return NextResponse.json({
      error: status === 409 ? 'This message could not be accepted.' :
        status === 429 ? 'Too many submissions. Please try again later.' :
        status === 422 ? 'This submission is not permitted for this match.' :
        status === 403 ? 'This submission is not permitted. Please contact Factsport if you believe this is an error.' :
        status === 400 ? 'Malformed submission.' :
        'Community participation is temporarily unavailable.',
    }, { status, headers });
  }
}
