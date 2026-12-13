export const runtime = 'edge';
export const dynamic = 'force-dynamic';

import { authorizeMediaEditorialAction } from '@/app/lib/admin/v2-editorial-authorization';
import { withFactsportEditorialPostgres,isFactsportSocialReconciliationReady } from '@/lib/adapters/postgres-client';
import { loadAdminSocial, adminReadErrorCode } from '@/lib/adapters/postgres-admin-workspace';
import SocialClient from './SocialClient';
import DailyArticleRouting from './DailyArticleRouting';
import MatchDeliveryMonitor from './MatchDeliveryMonitor';
import MatchAutomationControls from './MatchAutomationControls';
import LegacyDestinationRestore from './LegacyDestinationRestore';
import {env} from 'cloudflare:workers';

export default async function AdminSocialPage() {
  const authorization = await authorizeMediaEditorialAction('social');
  if (!authorization.ok) {
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black">Social publishing access unavailable</h1><p className="mt-2 text-sm">{authorization.error}</p></main>;
  }
  try {
    const data = await loadAdminSocial();
    const articleRouteAdmin=await authorizeMediaEditorialAction('social_admin');
    const articleRoutes=await withFactsportEditorialPostgres(sql=>sql`SELECT kind,channel_id::text,is_enabled,include_cover FROM public.media_social_article_routes ORDER BY kind,channel_id`).catch(()=>null);
    const controls=await withFactsportEditorialPostgres(async sql=>{
      const [policy]=await sql`SELECT is_enabled,images_enabled,fallback_first_match_when_no_vip_today,timezone FROM public.media_social_automation_settings WHERE singleton_id=1`;
      const routes=await sql`SELECT event_key,channel_id::text,is_enabled FROM public.media_social_event_routes`;
      const templates=await sql`SELECT event_key,channel_id::text,template_text FROM public.media_social_event_templates`;
      const vipTeams=await sql`SELECT display_name,is_enabled FROM public.media_social_vip_teams ORDER BY display_name`;
      const vipLeagues=await sql`SELECT display_name,is_enabled FROM public.media_social_vip_leagues ORDER BY display_name`;
      const daily=await sql`SELECT daily_fixtures_enabled,daily_results_enabled,daily_fixtures_minute_utc,daily_results_minute_utc FROM public.media_social_automation_settings WHERE singleton_id=1`.then(rows=>rows[0]||null).catch(()=>null);
      return {policy,routes,templates,vipTeams,vipLeagues,daily};
    }).catch(()=>null);
    return <div className="mx-auto max-w-7xl space-y-6 pb-24">
      <header className="border-b border-slate-200 pb-5">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Media system / Distribution</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight">Social Publishing</h1>
        <p className="mt-1 text-sm text-slate-500">Prepare and schedule channel-specific social posts independently from match-event automation.</p>
      </header>
      {(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_CANARY_ONLY==='true'&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">Staging canary mode: one explicitly selected, manually scheduled Facebook or Telegram publication may be tested. Automatic dispatch, AI article sharing and match scheduling remain off. This is not a production delivery certification.</p>}
      {(env as unknown as Record<string,unknown>).FACTSPORT_SOCIAL_RELEASE_PREPARED==='true'&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">Consolidated release runtime prepared. Review channel, live-event, daily fixtures/results and article preferences here. The owner-controlled database switches and Azure workflows determine actual automated execution. Explicit provider canary receipts are required before owner activation.</p>}
      {controls?.policy?<MatchAutomationControls channels={data.channels as any[]} policy={controls.policy as any} routes={controls.routes as any[]} templates={controls.templates as any[]} vipTeams={controls.vipTeams as any[]} vipLeagues={controls.vipLeagues as any[]} daily={controls.daily as any}/>:<p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">Match routing settings unavailable; existing publishing remains available.</p>}
      {env.FACTSPORT_ENVIRONMENT==='staging'&&typeof (env as unknown as Record<string,unknown>).FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN==='string'&&<LegacyDestinationRestore/>}
      {articleRoutes ? <DailyArticleRouting routes={articleRoutes as any[]} channels={data.channels as any[]} canConfigure={articleRouteAdmin.ok}/> : <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">Automatic article routing requires migration 0070; manual publishing is unaffected.</p>}
      <MatchDeliveryMonitor />
      <SocialClient channels={data.channels as any[]} publications={data.publications as any[]} reconciliations={data.reconciliations as any[]} reconciliationReady={isFactsportSocialReconciliationReady()} />
    </div>;
  } catch (error) {
    const code = adminReadErrorCode(error);
    console.error('V2 social workspace read failed', code);
    return <main className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h1 className="text-xl font-black">Social publishing could not load</h1><p className="mt-2 text-sm">The dedicated Media editorial database binding and social channel setup are required. No legacy social configuration or provider credential fallback is used.</p><p className="mt-2 text-xs">Diagnostic: {code}</p></main>;
  }
}
