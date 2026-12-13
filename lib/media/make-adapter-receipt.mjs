// Versioned acceptance contract for Make's downstream publication receipt.
// An HTTP 200, webhook execution ID, queued run, or arbitrary postId alone
// is not evidence of delivery to the intended destination.
/** @returns {{outcome:'unknown_result',errorCode:string}|{outcome:'succeeded',providerPostId:string,providerPostUrl?:string}} */
export function makeAdapterReceipt(status,data,job){
 /** @param {string} errorCode @returns {{outcome:'unknown_result',errorCode:string}} */
 const unknown=errorCode=>({outcome:'unknown_result',errorCode});
 if(status!==200||!data||typeof data!=='object')return unknown('make_adapter_result_unconfirmed');
 if(data.contractVersion!=='factsport-make-v1'||data.idempotencyKey!==job.idempotencyKey||data.channelKey!==job.channelKey||data.routeKey!==job.settings?.route_key)return unknown('make_adapter_receipt_identity_mismatch');
 if(data.status!=='published'||data.destinationConfirmed!==true)return unknown('make_downstream_publication_unconfirmed');
 const id=data.providerPostId;
 if(typeof id!=='string'||!id.trim()||id.length>300||/[\r\n]/.test(id))return unknown('make_provider_post_id_missing');
 const url=data.providerPostUrl;
 if(url!==undefined&&url!==null){
  try{const parsed=new URL(url);if(typeof url!=='string'||url.length>2000||parsed.protocol!=='https:'||parsed.username||parsed.password)return unknown('make_provider_post_url_invalid');}
  catch{return unknown('make_provider_post_url_invalid');}
 }
 return {outcome:'succeeded',providerPostId:id,providerPostUrl:typeof url==='string'?url:undefined};
}
