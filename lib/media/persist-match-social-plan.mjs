// The supplied sql connection must be the separate Media automation writer.
// This transaction never calls a provider or edits canonical match state.
export async function persistMatchSocialPlan(sql, plan) {
  return sql.begin(tx=>persistMatchSocialPlanInTransaction(tx,plan));
}

export async function persistMatchSocialPlanInTransaction(tx, plan) {
  if(plan?.reason!=='planned'||!plan.event||!Array.isArray(plan.deliveries)||!plan.deliveries.length)return {status:'no_work',deliveries:0};
  const event=plan.event;
  const deliveries=plan.deliveries;
  if(deliveries.length>64||new Set(deliveries.map(d=>d.channelId)).size!==deliveries.length||
     deliveries.some(d=>d.idempotencyKey!==event.dedupeKey+':'+d.channelId||d.contentSnapshot?.scope!=='public_media'))throw Error('invalid_social_event_plan');
    const rows=await tx`
      INSERT INTO public.media_social_match_events
        (match_id,event_type,event_key,dedupe_key,match_version,event_payload,policy_snapshot,status,detected_at)
      VALUES (${event.matchId}::uuid,${event.eventType},${event.eventKey},${event.dedupeKey},${event.matchVersion},
        ${JSON.stringify(event.eventPayload)}::text::jsonb,${JSON.stringify(event.policySnapshot)}::text::jsonb,'queued',
        ${event.eventPayload.detectedAt}::timestamptz)
      ON CONFLICT DO NOTHING RETURNING id::text AS id
    `;
    // The original event and its channel set are immutable, including on replay.
    if(!rows.length)return {status:'duplicate',deliveries:0};
    const id=String(rows[0].id);
    for(const delivery of deliveries){
      await tx`
        INSERT INTO public.media_social_match_deliveries
          (event_id,channel_id,idempotency_key,content_snapshot,status)
        VALUES (${id}::uuid,${delivery.channelId}::uuid,${delivery.idempotencyKey},
          ${JSON.stringify(delivery.contentSnapshot)}::text::jsonb,'pending')
      `;
    }
    return {status:'queued',deliveries:deliveries.length};
}
