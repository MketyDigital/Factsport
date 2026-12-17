import 'server-only';
import {makeAdapterReceipt} from './make-adapter-receipt.mjs';
import { env } from 'cloudflare:workers';
import { BUFFER_ENDPOINT,BUFFER_UPLOAD_ENDPOINT,bufferTextRequest,bufferReceipt,metaTokenForChannel,bufferUploadMetadata,bufferUploadedImage,bufferPublicImageRequest,bufferXArtworkFallback,bufferAssetStatusRequest,bufferAssetStatus } from './direct-social-provider-policy.mjs';

type MediaAsset = { id: string; url: string; content_type: string; byte_size: number; width: number | null; height: number | null; alt_text: string | null; attribution_text: string | null };

function textValue(value: unknown, max = 300): string | null {
  if (typeof value !== 'string') return null;
  const valueText = value.trim();
  return valueText ? valueText.slice(0, max) : null;
}

function redact(value: string): string {
  return value.replace(/(access[_ -]?token|refresh[_ -]?token|api[_ -]?key|secret|password)[=: ]+[^\s&]+/gi, '$1=[redacted]').slice(0, 1000);
}

export function providerError(outcome: 'retryable_failure' | 'permanent_failure' | 'unknown_result', errorCode: string, errorMessage: string, requestId?: string) {
  return {
    success: true, outcome, errorCode, errorMessage: redact(errorMessage),
    providerRequestId: textValue(requestId, 200) || undefined,
  };
}

async function readJson(response: Response): Promise<any> {
  const body = await response.text();
  if (body.length > 32_768) return null;
  try { return JSON.parse(body); } catch { return null; }
}

// The canonical match planner already embeds the match link in its copy.
function contentWithLink(job:any):string {
  return job.linkUrl&&!String(job.contentText).includes(job.linkUrl)?`${job.contentText}\n${job.linkUrl}`:job.contentText;
}

async function dispatchMeta(job: any, token: string, version: string) {
  const pageId = textValue(job.settings?.page_id, 40);
  if (!pageId || !/^\d{5,30}$/.test(pageId)) {
    return providerError('permanent_failure', 'meta_page_id_missing', 'The Meta Page ID is not configured.');
  }
  if (job.media.length > 1 || (job.upload && job.media.length)) {
    return providerError('permanent_failure', 'meta_multiple_images_not_supported', 'This Meta adapter currently accepts one image per post.');
  }
  const base = `https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}`;
  const content = contentWithLink(job);
  let body: URLSearchParams | FormData = new URLSearchParams();
  let endpoint = `${base}/feed`;
  if (job.upload) {
    if (!(job.upload instanceof Blob) || job.upload.type !== 'image/png' || job.upload.size > 2_500_000) return providerError('permanent_failure','meta_invalid_original_artwork','Only bounded original PNG uploads are supported.');
    endpoint = `${base}/photos`;
    body = new FormData();
    body.set('source',job.upload,'factsport.png');
    body.set('caption',content);
    body.set('published','true');
  } else if (job.media.length === 1) {
    endpoint = `${base}/photos`;
    body.set('url', job.media[0].url);
    body.set('caption', content);
    body.set('published', 'true');
  } else {
    body.set('message', job.contentText);
    if (job.linkUrl) body.set('link', job.linkUrl);
  }
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body instanceof FormData?{}:{'Content-Type':'application/x-www-form-urlencoded'}) },
      body,
      cache: 'no-store', redirect:'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return providerError('unknown_result', 'meta_network_result_unknown', 'Meta did not return a confirmed result; reconcile before retrying.');
  }
  if(response.status>=300&&response.status<400)return providerError('unknown_result','meta_redirect_result_unknown','Meta redirected the request; reconcile before retrying.');
  const data = await readJson(response);
  if (!response.ok || data?.error) {
    const code = String(data?.error?.code || response.status);
    if (response.status === 429 || ['4', '17', '32', '613'].includes(code)) {
      return providerError('retryable_failure', 'meta_rate_limited', 'Meta rate-limited this post; it will be retried with backoff.', data?.fbtrace_id);
    }
    if (response.status >= 500) {
      return providerError('unknown_result', 'meta_server_result_unknown', 'Meta returned a server error; reconcile before retrying.', data?.fbtrace_id);
    }
    return providerError('permanent_failure', 'meta_rejected_post', 'Meta rejected the post. Check the Page permissions, token and content policy.', data?.fbtrace_id);
  }
  const postId = textValue(data?.post_id || data?.id, 300);
  if (!postId) return providerError('unknown_result', 'meta_post_id_missing', 'Meta accepted the request but did not return a post ID; reconcile before retrying.', data?.fbtrace_id);
  return {
    success: true, outcome: 'succeeded' as const,
    providerPostId: postId,
    providerPostUrl: /^\d+_\d+$/.test(postId) ? `https://www.facebook.com/${postId}` : undefined,
    providerRequestId: textValue(data?.fbtrace_id, 200) || undefined,
    responseSummary: { provider: 'meta', postId },
  };
}

async function dispatchTelegram(job: any, token: string) {
  const chatIds = Array.isArray(job.settings?.chat_ids)
    ? job.settings.chat_ids.filter((value: unknown): value is string => typeof value === 'string').slice(0, 5)
    : [];
  if (!chatIds.length) return providerError('permanent_failure', 'telegram_chat_id_missing', 'No Telegram chat IDs are configured.');
  if (job.media.some((asset: MediaAsset) => asset.byte_size > 5 * 1024 * 1024)) {
    return providerError('permanent_failure', 'telegram_image_too_large_for_url', 'Telegram URL-based photo delivery is limited to 5 MB per image.');
  }
  const caption = contentWithLink(job);
  if(job.upload&&(!(job.upload instanceof Blob)||!['image/png','image/gif'].includes(job.upload.type)||job.upload.size>2_500_000||job.media.length))return providerError('permanent_failure','telegram_invalid_original_artwork','Invalid original artwork upload.');
  if ((job.media.length || job.upload) && caption.length > 1024) {
    return providerError('permanent_failure', 'telegram_caption_too_long', 'Telegram image captions are limited to 1,024 characters; shorten the post or remove its images.');
  }
  if (!job.media.length && !job.upload && caption.length > 4096) {
    return providerError('permanent_failure', 'telegram_message_too_long', 'Telegram text messages are limited to 4,096 characters.');
  }

  const sent: Array<{ chatId: string; messageIds: number[] }> = [];
  // Preserve confirmed earlier destinations when a later one is ambiguous.
  // A partial result is never retryable, even if the later response is 429.
  const unknown=(errorCode:string,message:string)=>({
    ...providerError('unknown_result',errorCode,message),
    ...(sent.length?{providerPostId:JSON.stringify(sent)}:{}),
    responseSummary:{provider:'telegram',destinationCount:sent.length,expectedDestinationCount:chatIds.length},
  });
  for (const chatId of chatIds) {
    const method = job.upload ? (job.upload.type==='image/gif'?'sendAnimation':'sendPhoto') : job.media.length === 0 ? 'sendMessage' : job.media.length === 1 ? 'sendPhoto' : 'sendMediaGroup';
    const payload: Record<string, unknown> = { chat_id: chatId };
    if (method === 'sendMessage') payload.text = caption;
    if (method === 'sendPhoto' && !job.upload) {
      payload.photo = job.media[0].url;
      payload.caption = caption;
    }
    if (method === 'sendMediaGroup') {
      payload.media = job.media.map((asset: MediaAsset, index: number) => ({
        type: 'photo', media: asset.url, ...(index === 0 ? { caption } : {}),
      }));
    }
    let uploadBody: FormData | null=null;
    if(job.upload){
      uploadBody=new FormData(); uploadBody.set('chat_id',chatId);uploadBody.set('caption',caption);
      uploadBody.set(method==='sendAnimation'?'animation':'photo',job.upload,method==='sendAnimation'?'factsport.gif':'factsport.png');
    }
    let response: Response;
    try {
      response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: uploadBody?{}:{ 'Content-Type': 'application/json' },
        body: uploadBody||JSON.stringify(payload),
        cache: 'no-store', redirect:'manual',
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      return unknown('telegram_network_result_unknown', sent.length
        ? 'Telegram accepted some destinations but a later result is unknown; reconcile before retrying.'
        : 'Telegram did not return a confirmed result; reconcile before retrying.');
    }
    if(response.status>=300&&response.status<400)return unknown('telegram_redirect_result_unknown','Telegram redirected the request; reconcile before retrying.');
    let data:any;
    try{data=await readJson(response);}catch{return unknown('telegram_response_read_failed','Telegram response could not be read; reconcile before retrying.');}
    if (response.ok && !data) return unknown('telegram_response_unparseable', 'Telegram returned an unreadable result; reconcile before retrying.');
    if (!response.ok || data?.ok !== true) {
      if (sent.length) return unknown('telegram_partial_delivery', 'Telegram accepted some destinations before a later destination failed; reconcile before retrying.');
      if (response.status === 429 || Number(data?.error_code) === 429) {
        return providerError('retryable_failure', 'telegram_rate_limited', 'Telegram rate-limited this post; it will be retried with backoff.');
      }
      if (response.status >= 500) return unknown('telegram_server_result_unknown', 'Telegram returned a server error; reconcile before retrying.');
      return providerError('permanent_failure', 'telegram_rejected_post', 'Telegram rejected the post. Check chat permissions, bot access and content limits.');
    }
    const messages = Array.isArray(data.result) ? data.result : [data.result];
    const messageIds = messages.map((message: any) => Number(message?.message_id)).filter((id: number) => Number.isSafeInteger(id)&&id>0);
    if (!messageIds.length) {
      return unknown('telegram_message_id_missing', 'Telegram accepted the request but did not return a message ID; reconcile before retrying.');
    }
    sent.push({ chatId, messageIds });
  }
  const providerPostId = JSON.stringify(sent);
  return {
    success: true, outcome: 'succeeded' as const,
    providerPostId,
    providerRequestId: undefined,
    responseSummary: { provider: 'telegram', destinationCount: sent.length, expectedDestinationCount:chatIds.length },
  };
}

async function dispatchBufferDirect(job:any,token:string,organizationId:string):Promise<any>{
  if(token.length<32)return providerError('retryable_failure','buffer_credential_unavailable','Direct Buffer credential is not configured.');
  const hasMedia=Boolean(job.upload)||Boolean(job.media?.length);
  const assetIds:string[]=[];
  const fallback=async(reason:string)=>{
    const textJob={...job,upload:undefined,media:[]};
    const receipt:any=await dispatchBufferDirect(textJob,token,organizationId);
    return {...receipt,responseSummary:{...receipt.responseSummary,provider:'buffer',artworkAttached:false,artworkFallback:reason}};
  };
  const mayFallback=bufferXArtworkFallback(job);
  const requiredXImage=job.provider==='buffer'&&['buf_x1','buf_x2'].includes(job.channelKey)&&['lineups','kickoff'].includes(job.eventType);
  if(requiredXImage&&!hasMedia)return providerError('permanent_failure','required_artwork_missing','X kickoff and lineup posts require artwork.');
  if(hasMedia){
    const metadata=bufferUploadMetadata(organizationId);
    if(!metadata)return mayFallback?fallback('buffer_organization_missing'):providerError('retryable_failure','buffer_organization_missing','Buffer media organization is not configured.');
    if(job.upload&&(!(job.upload instanceof Blob)||job.upload.type!=='image/png'||job.upload.size<=0||job.upload.size>2_500_000||job.media.length))return providerError('permanent_failure','buffer_original_image_invalid','Only bounded original PNG artwork is supported.');
    if(!Array.isArray(job.media)||job.media.length>4)return providerError('permanent_failure','buffer_image_count_invalid','Too many Buffer images.');
    const requests=job.media.map((asset:MediaAsset)=>bufferPublicImageRequest(asset,organizationId));
    if(requests.some((request:unknown)=>!request))return providerError('permanent_failure','buffer_public_image_invalid','Buffer requires an approved public image URL.');
    // Validate the complete post before any upload. Placeholder IDs are used
    // solely for shape validation and never sent to the provider.
    if(!bufferTextRequest(job,Array.from({length:job.upload?1:job.media.length},()=>'validation')))return providerError('permanent_failure','buffer_post_invalid','Invalid Buffer post configuration.');
    try{
      const uploads=job.upload?[{url:BUFFER_UPLOAD_ENDPOINT,headers:{'Tus-Resumable':'1.0.0','Content-Type':'application/offset+octet-stream','Upload-Length':String(job.upload.size),'Upload-Metadata':metadata},body:job.upload}]:requests.map((request:unknown)=>({url:BUFFER_UPLOAD_ENDPOINT+'/url',headers:{'Content-Type':'application/json','Prefer':'wait=10'},body:JSON.stringify(request)}));
      for(const upload of uploads){
        const response=await fetch(upload.url,{method:'POST',headers:{Authorization:`Bearer ${token}`,...upload.headers},body:upload.body,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15_000)});
        const data=await readJson(response);
        let id=bufferUploadedImage(response.status,data);
        if(!id&&response.status===202&&data?.status==='processing'){
          const pendingId=data?.id,request=bufferAssetStatusRequest(organizationId,pendingId);
          if(request)for(const wait of [5000,10000]){
            await new Promise(resolve=>setTimeout(resolve,wait));
            const poll=await fetch(BUFFER_ENDPOINT,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(request),redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});
            if(poll.status!==200)break;
            const state=bufferAssetStatus(await readJson(poll),pendingId);
            if(state==='ready'){id=pendingId;break;}
            if(state!=='processing')break;
          }
        }
        if(!id){
          // No createPost request has been issued. An unattached asset is not a
          // published post; it may expire on Buffer. X slots may use text now.
          if(mayFallback)return fallback('buffer_image_not_ready');
          if([400,401,403,413,415,422].includes(response.status))return providerError('permanent_failure','buffer_image_rejected','Buffer rejected the image upload.');
          return providerError('retryable_failure','buffer_image_not_ready','Buffer image was not confirmed ready; no post was created.');
        }
        assetIds.push(id);
      }
    }catch{return mayFallback?fallback('buffer_image_upload_unconfirmed'):providerError('retryable_failure','buffer_image_upload_unconfirmed','Buffer image upload was not confirmed; no post was created.');}
  }
  const payload=bufferTextRequest(job,assetIds);
  if(!payload)return providerError('permanent_failure','buffer_post_invalid','Invalid Buffer post configuration.');
  try{
    const response=await fetch(BUFFER_ENDPOINT,{
      method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
      body:JSON.stringify(payload),redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15_000),
    });
    const data=await readJson(response);
    const receipt=bufferReceipt(response.status,data);
    if(receipt.outcome==='succeeded'){
      const returned=data?.data?.createPost?.post?.assets;
      const attached=assetIds.length>0&&Array.isArray(returned)&&assetIds.every(id=>returned.some((asset:any)=>asset?.id===id));
      if(requiredXImage&&!attached)return { ...providerError('unknown_result','buffer_post_artwork_unconfirmed','Buffer accepted the post but did not confirm its required image; do not replay.'),providerPostId:receipt.providerPostId,responseSummary:{provider:'buffer',artworkAttached:false}};
      return {success:true,outcome:'succeeded' as const,providerPostId:receipt.providerPostId,responseSummary:{provider:'buffer',artworkAttached:attached}};
    }
    return providerError(receipt.outcome as 'retryable_failure'|'permanent_failure'|'unknown_result',receipt.errorCode||'buffer_unconfirmed_response','Buffer did not return a confirmed post receipt; inspect the provider result before replaying.');
  }catch{return providerError('unknown_result','buffer_network_result_unknown','Buffer outcome requires reconciliation.');}
}

async function dispatchLogicApps(job: any, adapterUrl: string, adapterToken: string) {
  if(job.upload)return providerError('permanent_failure','adapter_original_upload_not_verified','Direct artwork upload is not verified for this adapter.');
  if (job.provider === 'buffer' && !textValue(job.settings?.profile_id, 200)) {
    return providerError('permanent_failure', 'buffer_profile_id_missing', 'The Buffer profile/channel ID is not configured.');
  }
  if (job.provider === 'make' && !textValue(job.settings?.route_key, 80)) {
    return providerError('permanent_failure', 'make_route_key_missing', 'The Make route key is not configured.');
  }
  const url = new URL(adapterUrl);
  if (url.protocol !== 'https:' || url.search || url.hash) return providerError('permanent_failure', 'logic_apps_adapter_url_invalid', 'The Logic Apps adapter must use HTTPS without query-string credentials.');
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adapterToken}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': job.idempotencyKey,
      },
      body: JSON.stringify({
        provider: job.provider,
        channelKey: job.channelKey,
        providerConfig: job.provider === 'buffer'
          ? { profileId: job.settings?.profile_id }
          : { routeKey: job.settings?.route_key },
        publicationId: job.publicationId,
        idempotencyKey: job.idempotencyKey,
        contentText: job.contentText,
        linkUrl: job.linkUrl,
        media: job.media,
      }),
      cache: 'no-store', redirect:'manual',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return providerError('unknown_result', 'logic_apps_adapter_result_unknown', 'The Logic Apps provider adapter did not return a confirmed result; reconcile before retrying.');
  }
  if(response.status>=300&&response.status<400)return providerError('unknown_result','adapter_redirect_result_unknown','Provider adapter redirected the request; reconcile before retrying.');
  const data = await readJson(response);
  if(job.provider==='make'){
    const receipt=makeAdapterReceipt(response.status,data,job);
    if(receipt.outcome!=='succeeded')return providerError('unknown_result',receipt.errorCode||'make_adapter_result_unconfirmed','Make downstream publication requires reconciliation; no automatic replay.');
    return {success:true,outcome:'succeeded' as const,providerPostId:receipt.providerPostId,providerPostUrl:receipt.providerPostUrl,responseSummary:{provider:'make'}};
  }

  if (!response.ok) {
    if (response.status === 429) return providerError('retryable_failure', 'logic_apps_adapter_rate_limited', 'The Logic Apps adapter is rate-limited; the post will be retried.');
    if (response.status >= 500) return providerError('unknown_result', 'logic_apps_adapter_result_unknown', 'The Logic Apps adapter returned a server error; reconcile before retrying.');
    return providerError('permanent_failure', 'logic_apps_adapter_rejected', 'The Logic Apps adapter rejected this post configuration.');
  }
  const providerPostId = textValue(data?.providerPostId || data?.postId, 300);
  const providerPostUrl = textValue(data?.providerPostUrl, 2000) || undefined;
  if (!providerPostId) return providerError('unknown_result', 'logic_apps_provider_post_id_missing', 'The provider adapter returned no post ID; reconcile before retrying.');
  if (providerPostUrl && !providerPostUrl.startsWith('https://')) return providerError('unknown_result', 'logic_apps_provider_post_url_invalid', 'The provider adapter returned a non-HTTPS post URL.');
  return {
    success: true, outcome: 'succeeded' as const,
    providerPostId,
    providerPostUrl,
    providerRequestId: textValue(data?.requestId, 200) || undefined,
    responseSummary: { provider: job.provider, postId: providerPostId },
  };
}

// Shared provider transport; authorization and delivery leases belong to each caller.
export async function dispatchSocialProvider(job: any) {
  const bindings = env as unknown as Record<string, unknown>;
    let result: any;
    if (job.provider === 'meta') {
      const token = metaTokenForChannel(bindings,job.channelKey);
      if(token.length<40)return providerError('retryable_failure','meta_channel_credential_unavailable','The selected Facebook page credential is not configured.');
      const versionRaw = typeof bindings.FACTSPORT_META_GRAPH_API_VERSION === 'string'
        ? String(bindings.FACTSPORT_META_GRAPH_API_VERSION) : 'v26.0';
      const version = /^v\d{1,2}\.0$/.test(versionRaw) ? versionRaw : 'v26.0';
      result = await dispatchMeta(job, token, version);
    } else if (job.provider === 'telegram') {
      result = await dispatchTelegram(job, String(bindings.FACTSPORT_TELEGRAM_BOT_TOKEN || ''));
    } else if(job.provider==='buffer'&&bindings.FACTSPORT_BUFFER_TRANSPORT==='direct'){
      result=await dispatchBufferDirect(job,String(bindings.FACTSPORT_BUFFER_API_KEY||''),String(bindings.FACTSPORT_BUFFER_ORGANIZATION_ID||''));
    } else {
      result = await dispatchLogicApps(
        job,
        String(bindings.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_URL || ''),
        String(bindings.FACTSPORT_LOGIC_APPS_SOCIAL_ADAPTER_TOKEN || ''),
      );
    }
  return result;
}
