'use client';

import ViewerDateTime from '@/app/components/ViewerDateTime';
import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  acknowledgeAutomaticEditorialReview, addEditorialSource, attachExternalVideoToDraft, archiveEditorialArticle, approveEditorialRevision, rejectEditorialRevision, publishApprovedEditorial, restoreEditorialRevision, saveEditorialDraft, generateEditorialAiSuggestion,
  submitEditorialForReview,
} from './actions';
import { generateOriginalDraftCover, removeRevisionMedia, reviewRightsAndAttachMedia } from './media-actions';
import MarkdownRenderer from '@/app/components/MarkdownRenderer';
import NewsArtwork from '@/app/components/NewsArtwork';
import { isHumanManagedEditorial } from '@/lib/media/editorial-release-policy.mjs';

type ReusableMediaAsset = {
  id: string; object_key: string; rights_status: string; rights_reference: string | null;
  attribution_text: string | null; alt_text: string | null; usage_expires_at: string | null;
  derived_from?: string | null; variant_key?: string | null;
};

type RevisionRecord = {
  id: string; revision_number: number; workflow_status: string; change_note: string | null;
  review_comment: string | null; created_at: string; snapshot: Record<string, any>;
  revision_media: Array<Record<string, any>>; revision_videos: Array<Record<string, any>>;
  revision_sources: Array<Record<string, any>>;
};

type Article = {
  id: string;
  title: string;
  slug: string;
  published_slug?: string | null;
  live_revision_id?: string|null;
  automatic_release_at?: string|null;
  automatic_review_pending?: boolean;
  published_at?: string | null;
  excerpt: string | null;
  body_markdown: string;
  category: string;
  team_1_name: string | null;
  team_2_name: string | null;
  tags: string[];
  status: string;
  origin: string;
  original_created_at?: string | null;
  review_status: string;
  revision_status: string | null;
  current_revision_id: string | null;
  current_revision_snapshot_etag: string | null;
  review_comment?: string | null;
  is_headline: boolean;
  is_breaking: boolean;
  seo_title: string | null;
  seo_description: string | null;
  canonical_url: string | null;
  author_display_name: string;
  updated_at: string;
  sources?: Array<{ id: string; source_title: string; publisher: string | null; canonical_url: string; attribution_text: string | null; rights_reference: string | null; accessed_at: string }>;
  revision_videos?: Array<{ position: number; video_id: string | null; remove_video: boolean; title: string | null; upload_status: string | null; rights_status: string | null; rights_reference: string | null; attribution_text: string | null; usage_expires_at: string | null; duration_seconds: number | null }>;
  recovered_artwork?: Array<{id:string;object_key:string;source_url:string|null;rights_status:string;slot:'hero'|'team_1'|'team_2'}>;
  revision_media?: Array<{ placement: 'hero' | 'team_1' | 'team_2' | 'inline'; position: number; remove_media: boolean; media_id: string | null; object_key: string | null; content_type: string | null; width: number | null; height: number | null; rights_status: string | null; alt_text: string | null; attribution_text: string | null; rights_ready?: boolean; rights_reference?: string | null; usage_expires_at?: string | null; source_url?: string | null }>;
};

const blank = {
  id: undefined as string | undefined,
  title: '', slug: '', excerpt: '', bodyMarkdown: '', category: 'Football', team1Name: '', team2Name: '',
  tagsText: '', seoTitle: '', seoDescription: '', canonicalUrl: '',
  authorDisplayName: 'FactSport Desk', isHeadline: false, isBreaking: false,
};

function slugify(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Only embed providers already accepted by the public Markdown sanitizer.
function approvedExternalVideo(value: string): { embedUrl: string; sourceUrl: string; publisher: string } | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    let id = '';
    if (host === 'youtu.be') id = url.pathname.split('/')[1] || '';
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'].includes(host)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v') || '';
      else if (/^\/(embed|shorts|live)\//.test(url.pathname)) id = url.pathname.split('/')[2] || '';
    }
    if (/^[A-Za-z0-9_-]{11}$/.test(id)) {
      return { embedUrl: 'https://www.youtube-nocookie.com/embed/' + id,
        sourceUrl: 'https://www.youtube.com/watch?v=' + id, publisher: 'YouTube' };
    }
    if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
      const path = url.pathname.match(/^\/(?:video\/)?([0-9]+)\/?$/);
      if (path) return { embedUrl: 'https://player.vimeo.com/video/' + path[1],
        sourceUrl: 'https://vimeo.com/' + path[1], publisher: 'Vimeo' };
    }
    return null;
  } catch { return null; }
}

export default function NewsroomClient({ initialArticles, canRelease, canArchive }: { initialArticles: Article[]; canRelease: boolean; canArchive: boolean }) {
  const [articles, setArticles] = useState(initialArticles);
  const [form, setForm] = useState(blank);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [listMessage,setListMessage]=useState('');
  const [listError,setListError]=useState(false);
  const [removeTarget,setRemoveTarget]=useState<Article|null>(null);
  const [rightsTarget,setRightsTarget]=useState<{article:Article;asset:NonNullable<Article['revision_media']>[number]}|null>(null);
  const [rightsBasis,setRightsBasis]=useState<'owned'|'licensed'|'editorial_exception'|''>('');
  const [rightsNote,setRightsNote]=useState('');
  const [rightsCredit,setRightsCredit]=useState('');
  const [rightsAlt,setRightsAlt]=useState('');
  const [rightsExpiry,setRightsExpiry]=useState('');
  const [collection,setCollection]=useState<'current'|'legacy'>('current');
  const [message, setMessage] = useState('');
  const [saveReceipt, setSaveReceipt] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    try {
      const raw=sessionStorage.getItem('factsport-newsroom-save-receipt');
      if(!raw) return;
      sessionStorage.removeItem('factsport-newsroom-save-receipt');
      const saved=JSON.parse(raw);
      const article=initialArticles.find(item=>item.id===saved.id && item.current_revision_id===saved.revisionId);
      if(article){edit(article);setSaveReceipt(true);setMessage('Draft saved and reloaded from the database. Revision '+saved.revisionNumber+'. Nothing was published.');}
      else {setSaveFailed(true);setMessage('The save committed, but the saved revision was not found in this list. Check the article before retrying.');}
    } catch { /* browser storage may be disabled */ }
  }, [initialArticles]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [historyArticleId, setHistoryArticleId] = useState<string | null>(null);
  const [historyRecords, setHistoryRecords] = useState<RevisionRecord[]>([]);
  const [historySelectedId, setHistorySelectedId] = useState<string | null>(null);
  const [historyPending, setHistoryPending] = useState(false);
  const [reviewComment, setReviewComment] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourcePublisher, setSourcePublisher] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceAttribution, setSourceAttribution] = useState('');
  const [sourceRightsReference, setSourceRightsReference] = useState('');
  const [externalVideoUrl, setExternalVideoUrl] = useState('');
  const [externalVideoTitle, setExternalVideoTitle] = useState('');
  const [externalVideoAttribution, setExternalVideoAttribution] = useState('');
  const [externalVideoRights, setExternalVideoRights] = useState('');
  const [publicPolicyConfirmed, setPublicPolicyConfirmed] = useState<Record<string, boolean>>({});
  const [isPending, startTransition] = useTransition();
  const [mediaPending, startMediaTransition] = useTransition();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedAsset, setUploadedAsset] = useState<{ id: string; object_key: string; rights_status: string; source?: 'upload' | 'library' } | null>(null);
  const [assetSearch, setAssetSearch] = useState('');
  const [existingAssets, setExistingAssets] = useState<ReusableMediaAsset[]>([]);
  const [libraryPending, setLibraryPending] = useState(false);
  const [assetAltText, setAssetAltText] = useState('');
  const [rightsStatus, setRightsStatus] = useState<'pending' | 'owned' | 'licensed' | 'editorial_exception'>('pending');
  const [rightsReference, setRightsReference] = useState('');
  const [attributionText, setAttributionText] = useState('');
  const [usageExpiresAt, setUsageExpiresAt] = useState('');
  const [placement, setPlacement] = useState<'hero' | 'team_1' | 'team_2' | 'inline'>('hero');
  const [mediaPosition, setMediaPosition] = useState(0);

  const currentRevisionMedia = articles.find(article => article.id === form.id)?.revision_media || [];
  const currentRevisionStatus = articles.find(article => article.id === form.id)?.revision_status || null;
  const canEditRevisionMedia = currentRevisionStatus === 'draft';
  const currentRevisionId = articles.find(article => article.id === form.id)?.current_revision_id || null;
  const currentRevisionSnapshotEtag = articles.find(article => article.id === form.id)?.current_revision_snapshot_etag || null;
  const currentSources = articles.find(article => article.id === form.id)?.sources || [];
  const currentSavedArticle = articles.find(article => article.id === form.id);
  const hasUnsavedEditorialChanges = Boolean(currentSavedArticle && (
    form.title !== currentSavedArticle.title ||
    form.slug !== currentSavedArticle.slug ||
    form.excerpt !== (currentSavedArticle.excerpt || '') ||
    form.bodyMarkdown !== currentSavedArticle.body_markdown ||
    form.category !== currentSavedArticle.category ||
    form.team1Name !== (currentSavedArticle.team_1_name || '') ||
    form.team2Name !== (currentSavedArticle.team_2_name || '') ||
    form.tagsText !== (currentSavedArticle.tags || []).join(', ') ||
    form.seoTitle !== (currentSavedArticle.seo_title || '') ||
    form.seoDescription !== (currentSavedArticle.seo_description || '') ||
    form.canonicalUrl !== (currentSavedArticle.canonical_url || '') ||
    form.authorDisplayName !== (currentSavedArticle.author_display_name || 'FactSport Desk') ||
    form.isHeadline !== currentSavedArticle.is_headline ||
    form.isBreaking !== currentSavedArticle.is_breaking
  ));
  const activeRevisionMedia = currentRevisionMedia.filter(asset => !asset.remove_media && asset.media_id);
  const previewHero = activeRevisionMedia.find(asset => asset.placement === 'hero');
  const previewTeam1 = activeRevisionMedia.find(asset => asset.placement === 'team_1');
  const previewTeam2 = activeRevisionMedia.find(asset => asset.placement === 'team_2');
  const previewInline = activeRevisionMedia.filter(asset => asset.placement === 'inline').sort((a, b) => a.position - b.position);
  const previewSeoTitle = form.seoTitle.trim() || form.title || 'Untitled article';
  const previewSeoDescription = form.seoDescription.trim() || form.excerpt.trim() ||
    form.bodyMarkdown.replace(/[#*_>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const previewCanonical = form.canonicalUrl.trim() || (form.slug ? 'https://factsport.com/news/' + form.slug : 'https://factsport.com/news/your-article-slug');

  const filtered = useMemo(() => articles.filter(article => {
    const matchesSearch = !search || article.title.toLowerCase().includes(search.toLowerCase()) ||
      article.slug.includes(search.toLowerCase());
    return (collection==='legacy'?article.origin==='imported':article.origin!=='imported') && matchesSearch && (statusFilter === 'all' ? article.status!=='archived' : statusFilter==='auto_review' ? article.status==='published'&&article.automatic_review_pending===true : statusFilter==='approved' ? article.status!=='archived'&&article.revision_status==='approved' : statusFilter==='in_review' ? article.status!=='archived'&&article.revision_status==='in_review' : statusFilter==='draft' ? article.status!=='archived'&&['draft','rejected'].includes(article.revision_status||'') : article.status === statusFilter);
  }), [articles, search, statusFilter,collection]);

  async function openRevisionHistory(articleId: string) {
    setHistoryArticleId(articleId); setHistoryRecords([]); setHistorySelectedId(null); setHistoryPending(true);
    try {
      const response = await fetch('/api/admin/news/' + encodeURIComponent(articleId) + '/revisions', { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Revision history unavailable.');
      setHistoryRecords(data.revisions || []);
      if (data.revisions?.[0]) setHistorySelectedId(data.revisions[0].id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load revision history.');
      setHistoryArticleId(null);
    } finally { setHistoryPending(false); }
  }

  function restoreRevision(articleId: string, revisionId: string) {
    startTransition(async () => {
      const result = await restoreEditorialRevision(articleId, revisionId);
      setMessage(result.success ? 'Revision restored as a new draft. The live published article has not been changed.' : result.error || 'Revision restore failed.');
      if (result.success) window.location.reload();
    });
  }

  function edit(article: Article) {
    setPublicPolicyConfirmed(current => ({ ...current, [article.id]: false }));
    setForm({
      id: article.id, title: article.title, slug: article.slug, excerpt: article.excerpt || '',
      bodyMarkdown: article.body_markdown, category: article.category, team1Name: article.team_1_name || '', team2Name: article.team_2_name || '', tagsText: (article.tags || []).join(', '),
      seoTitle: article.seo_title || '', seoDescription: article.seo_description || '',
      canonicalUrl: article.canonical_url || '', authorDisplayName: article.author_display_name || 'FactSport Desk',
      isHeadline: article.is_headline, isBreaking: article.is_breaking,
    });
    setMessage('');
    setPreviewOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function findReusableAssets() {
    setLibraryPending(true);
    try {
      const params = new URLSearchParams({ q: assetSearch, status: 'all', offset: '0' });
      const response = await fetch('/api/admin/media?' + params.toString(), { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to search media library.');
      const now = Date.now();
      setExistingAssets((data.assets || []).filter((asset: ReusableMediaAsset) =>
        !['rejected','expired'].includes(asset.rights_status) &&
        (!asset.usage_expires_at || new Date(asset.usage_expires_at).valueOf() > now)
      ));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Media library search failed.');
      setExistingAssets([]);
    } finally { setLibraryPending(false); }
  }

  function reset() {
    setForm(blank);
    setPreviewOpen(false);
    setMessage('');
  }

  function save() {
    setSaveFailed(false); setSaveReceipt(false); setMessage('');
    startTransition(async () => {
      try {
      const result = await saveEditorialDraft({
        id: form.id, title: form.title, slug: form.slug || slugify(form.title),
        excerpt: form.excerpt, bodyMarkdown: form.bodyMarkdown, category: form.category,
        team1Name: form.team1Name, team2Name: form.team2Name, tags: form.tagsText.split(',').map(value => value.trim()).filter(Boolean),
        seoTitle: form.seoTitle, seoDescription: form.seoDescription,
        canonicalUrl: form.canonicalUrl, authorDisplayName: form.authorDisplayName,
        isHeadline: form.isHeadline, isBreaking: form.isBreaking,
      });
      if (!result.success) { setSaveFailed(true); setMessage(result.error); return; }
      if (!result.data) { setSaveFailed(true); setMessage('Draft save returned no article identifier.'); return; }
      const savedArticleId = result.data.id;
      setPublicPolicyConfirmed(current => ({ ...current, [savedArticleId]: false }));
      setSaveReceipt(true);
      setMessage('Draft saved. Revision '+result.data.revisionNumber+'. Nothing was published.');
      setForm(current => ({ ...current, id: savedArticleId }));
      try { sessionStorage.setItem('factsport-newsroom-save-receipt',JSON.stringify(result.data)); } catch { return; }
      window.location.reload();
      } catch {setSaveFailed(true);setMessage('The save response could not be confirmed. Check the article list before retrying.');}
    });
  }

  function generateAiSuggestion() {
    if (!form.id) { setMessage('Save your reporting draft before generating an AI suggestion. External references are optional.'); return; }
    startTransition(async () => {
      const result = await generateEditorialAiSuggestion(form.id!);
      if (!result.success || !result.data) { setMessage(result.success ? 'AI returned no draft text.' : result.error); return; }
      setForm(current => ({ ...current, bodyMarkdown: result.data!.content }));
      setMessage(`AI suggestion added to the editor from ${result.data.providerId} (${result.data.modelRef}). Check the facts and source rights, then save as a draft. Human editors can publish their reviewed article. Nothing was published.`);
    });
  }

  // Re-read committed state from the private API. Never reset the selected
  // collection, and never imply that an approved revision is already public.
  function runAction(action: (id: string) => Promise<{ success: boolean; error?: string }>, id: string, successMessage: string, next?: 'approved'|'published'|'archived') {
    setListError(false);setListMessage('');
    startTransition(async () => {
      try{
        const result=await action(id);
        if(!result.success){setListError(true);setListMessage(result.error||'Action failed.');return;}
        setPublicPolicyConfirmed(current=>({...current,[id]:false}));
        setRemoveTarget(null);setRightsTarget(null);
        setListMessage(successMessage+' Reloading saved state…');
        try{
          const response=await fetch('/api/admin/news',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(30000)});
          const payload=await response.json();
          if(!response.ok||payload.ok!==true||!Array.isArray(payload.articles))throw Error('Newsroom readback failed');
          setArticles(payload.articles);
          const refreshed:Article|undefined=payload.articles.find((a:Article)=>a.id===id);
          if(!refreshed||(next==='approved'&&refreshed.revision_status!=='approved')||(next==='published'&&refreshed.status!=='published')||(next==='archived'&&refreshed.status!=='archived'))throw Error('Saved state not confirmed');
          if(next){setCollection(refreshed.origin==='imported'?'legacy':'current');setStatusFilter(next);setSearch('');}
          if(next==='archived'&&form.id===id){setForm(blank);setPreviewOpen(false);}
          setListMessage(successMessage);
        }catch{setListError(true);setListMessage('Action committed, but the refreshed state could not be confirmed. Reload the newsroom before retrying.');}
      }catch{setListError(true);setListMessage('Action response unavailable. Check the saved state before retrying.');}
    });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-24">
      <header className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Media system / Editorial</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">Newsroom CMS</h1>
          <p className="mt-1 text-sm text-slate-500">Draft, review, publish and preserve editorial history.</p>
        </div>
        <button onClick={reset} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold">New article</button>
      </header>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,.6fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-black">{form.id ? 'Edit article draft' : 'Create article'}</h2>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">Media content</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="md:col-span-2 text-xs font-bold text-slate-600">Headline
              <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value, slug: form.id ? form.slug : slugify(e.target.value) })} maxLength={240} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm font-semibold" />
            </label>
            <label className="text-xs font-bold text-slate-600">URL slug
              <input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} maxLength={180} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-600">Category
              <input value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} maxLength={80} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-600">Team 1 / home-side name
              <input value={form.team1Name} onChange={e => setForm({ ...form, team1Name: e.target.value })} maxLength={120} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-600">Team 2 / away-side name
              <input value={form.team2Name} onChange={e => setForm({ ...form, team2Name: e.target.value })} maxLength={120} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="font-black text-slate-800">Rights-aware media library</h3>
              <p className="mt-1 text-xs text-slate-500">Upload JPEG, PNG or WebP files to private R2 storage. Images stay private until the attached article is published. Ownership, attribution and licence notes are optional.</p>
              {!form.id || !canEditRevisionMedia ? <p className="mt-3 text-sm font-semibold text-amber-800">Save a new draft revision first to attach or remove media.</p> : <>
                {currentRevisionMedia.filter(asset => !asset.remove_media && asset.media_id).length > 0 && <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-xs font-black uppercase tracking-wide text-slate-700">Attached to this draft revision</h4>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {currentRevisionMedia.filter(asset => !asset.remove_media && asset.media_id).map(asset => <div key={asset.placement + ':' + asset.position} className="flex gap-3 rounded-lg border border-slate-100 p-2">
                      {asset.media_id && <img src={"/api/admin/media/" + encodeURIComponent(asset.media_id)} alt={asset.alt_text || "Private editorial media"} className="h-20 w-24 rounded-md border border-slate-200 object-contain" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800">{asset.placement === 'hero' ? 'Hero image' : asset.placement === 'team_1' ? 'Team 1 logo' : asset.placement === 'team_2' ? 'Team 2 logo' : 'Inline gallery · position ' + asset.position}</p>
                        <p className="mt-1 truncate text-[10px] text-slate-500">{asset.object_key || 'Media asset'}</p>
                        <p className="mt-1 text-[10px] text-emerald-700">{(asset.rights_status || 'pending').replace('_', ' ')}</p>
                        <button type="button" disabled={mediaPending || !canEditRevisionMedia} onClick={() => startMediaTransition(async () => {
                          const result = await removeRevisionMedia({ articleId: form.id!, placement: asset.placement, position: asset.position });
                          if (!result.success) { setMessage(result.error || 'Unable to remove attached media.'); return; }
                          setMessage('Media removal saved to this draft revision. Refreshing…');
                          window.location.reload();
                        })} className="mt-2 rounded-md border border-red-200 px-2 py-1 text-[10px] font-bold text-red-700 disabled:opacity-50">Remove from draft</button>
                      </div>
                    </div>)}
                  </div>
                </div>}
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <label className="text-xs font-bold text-slate-600">Image file
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setSelectedFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
                  </label>
                  <label className="text-xs font-bold text-slate-600">Image alt text
                    <input value={assetAltText} onChange={e => setAssetAltText(e.target.value)} maxLength={240} required={placement === 'hero' || placement === 'inline'} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm" />
                  </label>
                </div>
                <button disabled={mediaPending || !selectedFile || !canEditRevisionMedia} onClick={() => startMediaTransition(async () => {
                  const data = new FormData();
                  data.append('file', selectedFile!);
                  data.append('altText', assetAltText);
                  const response = await fetch('/api/admin/media', { method: 'POST', body: data });
                  const json = await response.json();
                  if (!response.ok || !json.success) { setMessage(json.error || 'Image upload failed.'); return; }
                  setUploadedAsset({ ...json.asset, source: 'upload' });
                  setSelectedFile(null);
                  setMessage('Image uploaded privately. Attach it, with optional rights details.');
                })} className="mt-3 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold disabled:opacity-50">
                  {mediaPending ? 'Uploading…' : 'Upload image'}
                </button>
                <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-2">
                  <p className="text-xs font-bold text-slate-800">Original Factsport artwork</p>
                  {previewHero?.media_id&&previewHero.object_key?.startsWith('editorial/generated/')&&!['rejected','expired'].includes(previewHero.rights_status||'')&&<a href={'/api/admin/media/'+encodeURIComponent(previewHero.media_id)+'?motion=1'} download className="inline-block rounded-lg border border-blue-400 bg-white px-3 py-2 text-xs font-bold text-blue-800">Export animated GIF</a>}
                  <p className="text-xs text-slate-700">Generate a private illustrated cover from the saved story. No external photographs or player likenesses are used.</p>
                  {!previewHero && <button type="button" disabled={mediaPending||!canEditRevisionMedia||hasUnsavedEditorialChanges} onClick={()=>startMediaTransition(async()=>{const result=await generateOriginalDraftCover(form.id!);if(!result.success){setMessage(result.error||'Cover generation failed.');return;}window.location.reload();})} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Generate illustrated cover</button>}
                  {previewHero?.media_id && previewHero.rights_status==='pending' && previewHero.object_key?.startsWith('editorial/generated/') && <button type="button" disabled={mediaPending||!canEditRevisionMedia} onClick={()=>{setUploadedAsset({id:previewHero.media_id!,object_key:previewHero.object_key!,rights_status:'pending',source:'upload'});setPlacement('hero');setRightsStatus('owned');setRightsReference('factsport-original-illustration-v1');setAttributionText('');setAssetAltText(previewHero.alt_text||form.title);setUsageExpiresAt('');setMessage('Review this original illustration and approve it with the existing rights control below.');}} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Review generated cover</button>}
                </div>
                <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-xs font-black uppercase tracking-wide text-slate-700">Reuse an existing asset</h4>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input value={assetSearch} onChange={event => setAssetSearch(event.target.value)} maxLength={100} placeholder="Search filename, alt text or attribution" className="min-w-0 flex-1 rounded-lg border border-slate-200 p-2 text-xs" />
                    <button type="button" disabled={libraryPending} onClick={() => void findReusableAssets()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold disabled:opacity-50">{libraryPending ? 'Searching…' : 'Find approved assets'}</button>
                  </div>
                  {existingAssets.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {existingAssets.map(asset => <button type="button" key={asset.id} onClick={() => {
                      setUploadedAsset({ id: asset.id, object_key: asset.object_key, rights_status: asset.rights_status, source: 'library' });
                      setRightsStatus(asset.rights_status as typeof rightsStatus);
                      setRightsReference(asset.rights_reference || '');
                      setAttributionText(asset.attribution_text || '');
                      setAssetAltText(asset.alt_text || '');
                      setUsageExpiresAt(asset.usage_expires_at ? new Date(asset.usage_expires_at).toISOString().slice(0, 16) : '');
                      setMessage('Existing asset selected. Attach it to this draft revision.');
                    }} className="rounded-lg border border-slate-200 p-3 text-left hover:border-blue-400">
                      <span className="block truncate text-xs font-bold text-slate-800">{asset.object_key}</span>
                      <span className="mt-1 block text-[10px] font-semibold uppercase text-emerald-700">{asset.rights_status.replace('_', ' ')}</span>
                      {asset.derived_from && <span className="mt-1 block text-[10px] text-indigo-700">Derivative · {asset.variant_key?.replaceAll('_', ' ')} · original {asset.derived_from.slice(0, 8)}</span>}
                      {asset.attribution_text && <span className="mt-1 block truncate text-[10px] text-slate-500">{asset.attribution_text}</span>}
                    </button>)}
                  </div>}
                  {existingAssets.length === 0 && <p className="mt-2 text-[11px] text-slate-500">Search to find reusable assets that are not withdrawn or expired.</p>}
                </div>
                {uploadedAsset && <div className="mt-4 rounded-xl border border-blue-200 bg-white p-3">
                  <p className="text-xs font-bold text-slate-800">{uploadedAsset.source === 'library' ? 'Selected library asset: ' : 'Uploaded asset: '}{uploadedAsset.object_key}</p>
                  <img src={"/api/admin/media/" + encodeURIComponent(uploadedAsset.id)} alt={assetAltText || "Private editorial media preview"} className="mt-3 max-h-56 w-auto max-w-full rounded-lg border border-slate-200 object-contain" />
                  <p className="mt-1 text-xs text-amber-700">Private preview · Rights state: {uploadedAsset.rights_status.replace('_', ' ')}</p>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <label className="text-xs font-bold text-slate-600">Placement
                      <select value={placement} onChange={e => setPlacement(e.target.value as typeof placement)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm">
                        <option value="hero">Article hero image</option><option value="team_1">Team 1 logo</option><option value="team_2">Team 2 logo</option><option value="inline">Inline article gallery</option>
                      </select>
                    </label>
                    {placement === 'inline' && <label className="text-xs font-bold text-slate-600">Gallery order (0–100)
                      <input type="number" min={0} max={100} step={1} value={mediaPosition} onChange={event => setMediaPosition(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                    </label>}
                    <label className="text-xs font-bold text-slate-600">Rights status (optional)
                      <select value={rightsStatus} onChange={e => setRightsStatus(e.target.value as typeof rightsStatus)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm">
                        <option value="pending">Not specified</option><option value="owned">Owned by FactSport</option><option value="licensed">Licensed</option><option value="editorial_exception">Editorial exception</option>
                      </select>
                    </label>
                    <label className="text-xs font-bold text-slate-600 md:col-span-2">Rights reference (optional)
                      <input value={rightsReference} onChange={e => setRightsReference(e.target.value)} maxLength={2048} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                    </label>
                    <label className="text-xs font-bold text-slate-600">Attribution
                      <input value={attributionText} onChange={e => setAttributionText(e.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                    </label>
                    <label className="text-xs font-bold text-slate-600">Usage expires (optional)
                      <input type="datetime-local" value={usageExpiresAt} onChange={e => setUsageExpiresAt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                    </label>
                  </div>
                  <button disabled={mediaPending || !canEditRevisionMedia} onClick={() => startMediaTransition(async () => {
                    const result = await reviewRightsAndAttachMedia({
                      articleId: form.id!, assetId: uploadedAsset.id, placement, position: mediaPosition, rightsStatus,
                      rightsReference, attributionText, altText: assetAltText,
                      usageExpiresAt: usageExpiresAt ? new Date(usageExpiresAt).toISOString() : undefined,
                    });
                    if (!result.success) { setMessage(result.error || 'Media rights review failed.'); return; }
                    setUploadedAsset(null);
                    setMessage('Media attached to the draft. Optional details saved.');
                    window.location.reload();
                  })} className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                    {mediaPending ? 'Saving…' : 'Attach image'}
                  </button>
                </div>}
              </>}
            </div>
            <section className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="font-black text-slate-800">Sources and editorial provenance</h3>
              <p className="mt-1 text-xs text-slate-500">Optional: record external sources and attribution when applicable. Original Factsport reporting and match-statistics articles need no invented external source. Source entries are append-only; private rights notes are not published.</p>
              {currentSources.length > 0 && <ul className="mt-3 space-y-2">
                {currentSources.map(source => <li key={source.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <a href={source.canonical_url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-700 underline">{source.source_title}</a>
                  {source.publisher && <span className="ml-2 text-[10px] text-slate-500">{source.publisher}</span>}
                  {source.attribution_text && <p className="mt-1 text-[11px] text-slate-600">{source.attribution_text}</p>}
                  {source.rights_reference && <p className="mt-1 text-[10px] text-amber-700">Private rights reference recorded</p>}
                </li>)}
              </ul>}
              {!form.id || !canEditRevisionMedia ? <p className="mt-3 text-xs text-amber-700">Save a new draft revision before adding source references.</p> : <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">Source title
                  <input value={sourceTitle} onChange={event => setSourceTitle(event.target.value)} maxLength={240} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">Publisher / organization
                  <input value={sourcePublisher} onChange={event => setSourcePublisher(event.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="md:col-span-2 text-xs font-bold text-slate-600">Canonical source URL
                  <input type="url" value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} maxLength={2048} placeholder="https://…" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">Attribution / citation note (when applicable)
                  <input value={sourceAttribution} onChange={event => setSourceAttribution(event.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">Private rights / licence reference (optional)
                  <input value={sourceRightsReference} onChange={event => setSourceRightsReference(event.target.value)} maxLength={2048} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <div className="md:col-span-2">
                  <button type="button" disabled={isPending || sourceTitle.trim().length < 3 || !sourceUrl.trim()} onClick={() => startTransition(async () => {
                    const result = await addEditorialSource({
                      articleId: form.id!, sourceTitle, publisher: sourcePublisher,
                      canonicalUrl: sourceUrl, attributionText: sourceAttribution, rightsReference: sourceRightsReference,
                    });
                    if (!result.success) { setMessage(result.error); return; }
                    setSourceTitle(''); setSourcePublisher(''); setSourceUrl(''); setSourceAttribution(''); setSourceRightsReference('');
                    setMessage('Source provenance added. Refreshing newsroom…');
                    window.location.reload();
                  })} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{isPending ? 'Saving source…' : 'Add source reference'}</button>
                </div>
              </div>}
            </section>
            <section className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="font-black text-slate-800">External editorial video</h3>
              <p className="mt-1 text-xs text-slate-500">Embed a supported YouTube or Vimeo video. Credits and permission notes are optional. Factsport does not upload the external video. Save the draft first.</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">Video URL
                  <input type="url" value={externalVideoUrl} onChange={event => setExternalVideoUrl(event.target.value)} maxLength={2048} placeholder="https://www.youtube.com/watch?v=…" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">Video title
                  <input value={externalVideoTitle} onChange={event => setExternalVideoTitle(event.target.value)} maxLength={180} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">Public attribution
                  <input value={externalVideoAttribution} onChange={event => setExternalVideoAttribution(event.target.value)} maxLength={500} placeholder="Credit the original rights holder" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">Private rights / permission reference (optional)
                  <input value={externalVideoRights} onChange={event => setExternalVideoRights(event.target.value)} maxLength={2048} placeholder="Licence, permission or documented editorial basis" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" />
                </label>
              </div>
              <button type="button" className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                disabled={isPending || !form.id || !currentRevisionId || !currentRevisionSnapshotEtag || !canEditRevisionMedia || hasUnsavedEditorialChanges || !approvedExternalVideo(externalVideoUrl) || externalVideoTitle.trim().length < 3 }
                onClick={() => startTransition(async () => {
                  const video = approvedExternalVideo(externalVideoUrl);
                  if (!video || !form.id || !currentRevisionId || !currentRevisionSnapshotEtag || !canEditRevisionMedia || hasUnsavedEditorialChanges) return;
                  const title = externalVideoTitle.trim().replace(/[<>"'&]/g, '').slice(0, 180);
                  if (title.length < 3) { setMessage('Enter a video title without HTML characters.'); return; }
                  const result = await attachExternalVideoToDraft({
                    articleId: form.id, expectedRevisionId: currentRevisionId!,
                    expectedSnapshotEtag: currentRevisionSnapshotEtag!, expectedBody: form.bodyMarkdown,
                    videoUrl: externalVideoUrl, title,
                    attributionText: externalVideoAttribution, rightsReference: externalVideoRights,
                  });
                  if (!result.success) { setMessage(result.error); return; }
                  setExternalVideoUrl(''); setExternalVideoTitle('');
                  setExternalVideoAttribution(''); setExternalVideoRights('');
                  window.location.reload();
                })}>Attach video</button>
              {hasUnsavedEditorialChanges && <p className="mt-2 text-xs text-amber-700">Save your article changes before attaching an external video, so no unsaved headline, SEO or body edits are lost.</p>}
              {!canEditRevisionMedia && <p className="mt-2 text-xs text-amber-700">Save a draft revision first. Reviewed and published revisions cannot be edited directly.</p>}
            </section>
            <label className="md:col-span-2 text-xs font-bold text-slate-600">Excerpt / social preview
              <textarea value={form.excerpt} onChange={e => setForm({ ...form, excerpt: e.target.value })} maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="md:col-span-2 text-xs font-bold text-slate-600">Article body (Markdown)
              <textarea value={form.bodyMarkdown} onChange={e => setForm({ ...form, bodyMarkdown: e.target.value })} rows={14} className="mt-1 w-full rounded-xl border border-slate-200 p-3 font-mono text-sm" placeholder="Write the complete article. Use Markdown for headings, links and lists." />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">Preview uses the same sanitized Markdown renderer as published articles. No ad or analytics scripts are loaded.</p>
                <div className="flex flex-wrap items-center gap-2">
                  {previewOpen && <div className="inline-flex rounded-lg border border-slate-200 p-1" role="group" aria-label="Preview viewport">
                    <button type="button" onClick={() => setPreviewViewport('desktop')} aria-pressed={previewViewport === 'desktop'} className={previewViewport === 'desktop' ? 'rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white' : 'rounded-md px-3 py-1.5 text-[11px] font-bold text-slate-600'}>Desktop preview</button>
                    <button type="button" onClick={() => setPreviewViewport('mobile')} aria-pressed={previewViewport === 'mobile'} className={previewViewport === 'mobile' ? 'rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white' : 'rounded-md px-3 py-1.5 text-[11px] font-bold text-slate-600'}>Mobile preview</button>
                  </div>}
                  <button type="button" onClick={() => setPreviewOpen(value => !value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700">
                    {previewOpen ? 'Hide article preview' : 'Preview article'}
                  </button>
                </div>
              </div>
              {previewOpen && <section aria-label="Article preview" className={previewViewport === 'mobile' ? 'mx-auto mt-4 max-w-[390px] overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-lg' : 'mt-4 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white'}>
                <div className="relative h-[42vh] min-h-[260px] max-h-[520px] overflow-hidden border-b-4 border-blue-600 bg-[#0a1428]">
                  <NewsArtwork
                    image={previewHero?.media_id ? '/api/admin/media/' + encodeURIComponent(previewHero.media_id) : null}
                    team1Logo={previewTeam1?.media_id ? '/api/admin/media/' + encodeURIComponent(previewTeam1.media_id) : null}
                    team2Logo={previewTeam2?.media_id ? '/api/admin/media/' + encodeURIComponent(previewTeam2.media_id) : null}
                    imageAlt={previewHero?.alt_text || form.title}
                    team1Alt={form.team1Name || 'Team 1'}
                    team2Alt={form.team2Name || 'Team 2'}
                    title={form.title}
                    className="h-full w-full opacity-70"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0a1428] via-[#0a1428]/70 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 z-10 p-5 md:p-8">
                    <div className="mb-3 flex flex-wrap gap-2">
                      {form.isBreaking && <span className="rounded-md bg-red-600 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-white">Breaking</span>}
                      <span className="rounded-md bg-blue-600 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-white">{form.category || 'Football'}</span>
                      <span className="rounded-md border border-white/30 bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-white">Draft preview</span>
                    </div>
                    <h2 className="max-w-4xl text-2xl font-black leading-tight text-white md:text-4xl">{form.title || 'Untitled article'}</h2>
                    {form.excerpt && <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-200">{form.excerpt}</p>}
                    <p className="mt-3 text-[11px] font-semibold text-slate-300">{form.authorDisplayName || 'FactSport Desk'} · Not published</p>
                  </div>
                </div>
                <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 lg:grid-cols-[minmax(0,1fr)_280px]">
                  <div>
                    <div className="prose prose-lg prose-slate max-w-none text-slate-800">
                      {form.bodyMarkdown.trim()
                        ? <MarkdownRenderer content={form.bodyMarkdown} disableExternalMedia />
                        : <p className="italic text-slate-500">Article body preview will appear here.</p>}
                    </div>
                    {currentSources.length > 0 && <section className="mt-10 border-t border-slate-200 pt-7" aria-label="Preview source references">
                      <h3 className="mb-3 text-lg font-black text-slate-900">Sources &amp; References</h3>
                      <ul className="space-y-2">
                        {currentSources.map(source => <li key={source.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <a href={source.canonical_url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-700 underline">{source.source_title}</a>
                          {source.publisher && <span className="ml-2 text-[10px] text-slate-500">— {source.publisher}</span>}
                          {source.attribution_text && <p className="mt-1 text-[10px] text-slate-600">{source.attribution_text}</p>}
                        </li>)}
                      </ul>
                    </section>}
                    {previewInline.length > 0 && <section className="mt-10 border-t border-slate-200 pt-7" aria-label="Preview media gallery">
                      <h3 className="mb-4 text-lg font-black text-slate-900">More from this story</h3>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {previewInline.map(asset => <figure key={asset.placement + ':' + asset.position} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                          <img src={'/api/admin/media/' + encodeURIComponent(asset.media_id!)} alt={asset.alt_text || 'Editorial image'} width={asset.width || undefined} height={asset.height || undefined} className="h-auto max-h-[420px] w-full object-contain" loading="lazy" decoding="async" />
                          {asset.attribution_text && <figcaption className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500">{asset.attribution_text}</figcaption>}
                        </figure>)}
                      </div>
                    </section>}
                  </div>
                  <aside className="h-fit rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Media placement preview</p>
                    <p className="mt-2 text-xs text-slate-700">Hero: {previewHero ? 'Attached · '+previewHero.rights_status : 'Original illustration fallback'}</p>
                    <p className="mt-1 text-xs text-slate-700">Team marks: {previewTeam1 || previewTeam2 ? 'Attached' : 'None'}</p>
                    <p className="mt-1 text-xs text-slate-700">Inline gallery: {previewInline.length} image(s)</p>
                    <p className="mt-3 text-[11px] leading-5 text-slate-500">Private preview only. The public article layout may include live match context and approved site modules; no advertising is shown in this editor preview.</p>
                  </aside>
                </div>
                <div className="grid gap-3 border-t border-slate-200 bg-slate-50 p-4 lg:grid-cols-2">
                  <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Search result preview">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-black uppercase tracking-wide text-slate-600">Search result preview</h3>
                      <span className="text-[10px] text-slate-400">{previewSeoTitle.length}/60 title characters</span>
                    </div>
                    <p className="truncate text-xs text-emerald-800">{previewCanonical}</p>
                    <h4 className="mt-1 line-clamp-2 text-lg font-medium text-blue-800">{previewSeoTitle}</h4>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{previewSeoDescription || 'Add an excerpt or SEO description to improve this search snippet.'}</p>
                    <p className="mt-2 text-[10px] text-slate-400">{previewSeoDescription.length}/160 description characters · {form.canonicalUrl.trim() ? 'Custom canonical set' : 'Default article URL'}</p>
                  </section>
                  <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Social sharing preview">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-black uppercase tracking-wide text-slate-600">Social share preview</h3>
                      <span className="text-[10px] text-slate-400">Open Graph / large card</span>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-slate-200">
                      <div className="relative aspect-[1.91/1] overflow-hidden bg-[#0a1428]">
                        {previewHero?.media_id || (previewTeam1?.media_id && previewTeam2?.media_id)
                          ? <NewsArtwork
                              image={previewHero?.media_id ? '/api/admin/media/' + encodeURIComponent(previewHero.media_id) : null}
                              team1Logo={previewTeam1?.media_id ? '/api/admin/media/' + encodeURIComponent(previewTeam1.media_id) : null}
                              team2Logo={previewTeam2?.media_id ? '/api/admin/media/' + encodeURIComponent(previewTeam2.media_id) : null}
                              imageAlt={previewHero?.alt_text || form.title}
                              team1Alt={form.team1Name || 'Team 1'}
                              team2Alt={form.team2Name || 'Team 2'}
                              title={form.title}
                              className="h-full w-full opacity-70"
                              loading="lazy"
                              decoding="async"
                            />
                          : <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-6 text-center text-white">
                              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-200">Factsport</span>
                              <span className="mt-3 line-clamp-3 text-lg font-black">{form.title || 'Your article headline'}</span>
                            </div>}
                      </div>
                      <div className="p-3">
                        <p className="text-[10px] font-bold uppercase text-slate-400">factsport.com</p>
                        <p className="mt-1 line-clamp-2 text-sm font-bold text-slate-900">{previewSeoTitle}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600">{previewSeoDescription}</p>
                      </div>
                    </div>
                  </section>
                </div>
                <p className="border-t border-slate-200 px-4 py-2 text-[10px] text-slate-500">Private editor preview only. Ad and analytics scripts are not loaded; third-party Markdown images, match widgets and video embeds are shown as placeholders. Unapproved hosted VOD uploads are excluded from this editorial workflow.</p>
              </section>}
            </label>
            <label className="text-xs font-bold text-slate-600">Tags (comma separated)
              <input value={form.tagsText} onChange={e => setForm({ ...form, tagsText: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-600">Author display name
              <input value={form.authorDisplayName} onChange={e => setForm({ ...form, authorDisplayName: e.target.value })} maxLength={120} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-600">SEO title
              <input value={form.seoTitle} onChange={e => setForm({ ...form, seoTitle: e.target.value })} maxLength={240} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="text-xs font-bold text-slate-600">Canonical URL (optional)
              <p className="mt-1 text-xs font-normal text-slate-500">Leave blank for original Factsport content. Only enter the original article’s full URL when intentionally republishing it. Add reporting references in Sources, not here.</p>
              <input placeholder="Automatic: https://factsport.com/news/your-slug" value={form.canonicalUrl} onChange={e => setForm({ ...form, canonicalUrl: e.target.value })} maxLength={2048} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
            <label className="md:col-span-2 text-xs font-bold text-slate-600">SEO description
              <textarea value={form.seoDescription} onChange={e => setForm({ ...form, seoDescription: e.target.value })} maxLength={320} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            </label>
          </div>
          <div className="my-4 flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={currentSavedArticle?.origin==='imported'?false:form.isHeadline} disabled={currentSavedArticle?.origin==='imported'} onChange={e => setForm({ ...form, isHeadline: e.target.checked })} /> Homepage headline</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={currentSavedArticle?.origin==='imported'?false:form.isBreaking} disabled={currentSavedArticle?.origin==='imported'} onChange={e => setForm({ ...form, isBreaking: e.target.checked })} /> Breaking news</label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button disabled={isPending} onClick={save} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{isPending ? 'Saving…' : 'Save draft'}</button>
            <button type="button" disabled={isPending || !form.id} onClick={generateAiSuggestion} className="rounded-xl border border-violet-200 bg-violet-50 px-5 py-3 text-sm font-bold text-violet-900 disabled:opacity-50">{isPending ? 'Working…' : 'Suggest with AI'}</button>
            {form.id && !canRelease && <button disabled={isPending} onClick={() => runAction(submitEditorialForReview, form.id!, 'Submitted for review.')} className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-bold text-blue-800">Submit for review</button>}
            <button onClick={reset} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold">Clear</button>
          </div>
          {message && <p role={saveFailed?'alert':'status'} className={`mt-3 rounded-xl p-3 text-sm ${saveFailed?'bg-red-50 text-red-900':saveReceipt?'bg-emerald-50 text-emerald-900':'bg-slate-50 text-slate-700'}`}>{message}</p>}
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <h3 className="font-black text-amber-950">Publishing safeguards</h3>
            <label className="mt-3 block text-xs font-bold text-amber-900">Review feedback / publisher note
              <textarea value={reviewComment} onChange={e => setReviewComment(e.target.value)} maxLength={2000} rows={3} placeholder="Explain requested changes or leave a note for the audit trail…" className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-2 text-sm font-normal text-slate-800" />
            </label>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-amber-900">
              <li>Saving always creates or updates a draft.</li>
              <li>Authorized editors can review and publish their own manual or AI-assisted drafts.</li>
              <li>Scheduled AI content requires explicit human approval before publication.</li>
              <li>Every save creates a revision snapshot.</li>
              <li>Images may include optional ownership, licence and credit details. Withdrawn or expired media cannot be published.</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-black">Workflow</h3>
            <ol className="mt-3 space-y-3 text-sm text-slate-600">
              <li><b>1. Draft</b><br/>Write and save the article.</li>
              <li><b>2. Check</b><br/>Verify the facts and optional source details in the saved revision.</li>
              <li><b>3. Publish</b><br/>Human-managed news: confirm and publish. Scheduled AI: explicitly approve first, then publish. No second administrator is required.</li>
            </ol>
          </div>
        </aside>
      </section>

      {historyArticleId && <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-blue-700">Editorial audit trail</p><h2 className="mt-1 text-lg font-black">Revision history</h2></div>
          <button type="button" onClick={() => { setHistoryArticleId(null); setHistoryRecords([]); setHistorySelectedId(null); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Close history</button>
        </div>
        {historyPending && <p className="mt-4 text-sm text-slate-500">Loading revisions…</p>}
        {!historyPending && historyRecords.length === 0 && <p className="mt-4 text-sm text-slate-500">No revision records found.</p>}
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(220px,.7fr)_minmax(0,1.3fr)]">
          <div className="space-y-2">
            {historyRecords.map(revision => <div key={revision.id} className={historySelectedId === revision.id ? 'rounded-xl border border-blue-300 bg-blue-50 p-3' : 'rounded-xl border border-slate-200 p-3'}>
              <button type="button" onClick={() => setHistorySelectedId(revision.id)} className="w-full text-left">
                <span className="flex items-center justify-between gap-2 text-xs font-black text-slate-800"><span>Revision {revision.revision_number}</span><span className="uppercase text-slate-500">{revision.workflow_status.replace('_', ' ')}</span></span>
                <span className="mt-1 block text-[11px] text-slate-500"><ViewerDateTime date={revision.created_at} format="full" /></span>
                {revision.change_note && <span className="mt-1 block text-[11px] text-slate-600">{revision.change_note}</span>}
                {revision.review_comment && <span className="mt-1 block text-[11px] text-amber-800">Review: {revision.review_comment}</span>}
              </button>
              <button type="button" disabled={isPending} onClick={() => restoreRevision(historyArticleId, revision.id)} className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold disabled:opacity-50">Restore as new draft</button>
            </div>)}
          </div>
          {(() => {
            const selected = historyRecords.find(item => item.id === historySelectedId);
            const current = articles.find(item => item.id === historyArticleId);
            if (!selected) return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Choose a revision to compare its saved snapshot.</p>;
            const fields: Array<{ label: string; currentValue: unknown; selectedValue: unknown }> = [
              { label: 'Headline', currentValue: current?.title, selectedValue: selected.snapshot.title },
              { label: 'Slug', currentValue: current?.slug, selectedValue: selected.snapshot.slug },
              { label: 'Excerpt', currentValue: current?.excerpt, selectedValue: selected.snapshot.excerpt },
              { label: 'Category', currentValue: current?.category, selectedValue: selected.snapshot.category },
              { label: 'Home team', currentValue: current?.team_1_name, selectedValue: selected.snapshot.team_1_name },
              { label: 'Away team', currentValue: current?.team_2_name, selectedValue: selected.snapshot.team_2_name },
              { label: 'Tags', currentValue: current?.tags, selectedValue: selected.snapshot.tags },
              { label: 'SEO title', currentValue: current?.seo_title, selectedValue: selected.snapshot.seo_title },
              { label: 'SEO description', currentValue: current?.seo_description, selectedValue: selected.snapshot.seo_description },
              { label: 'Canonical URL', currentValue: current?.canonical_url, selectedValue: selected.snapshot.canonical_url },
              { label: 'Author display name', currentValue: current?.author_display_name, selectedValue: selected.snapshot.author_display_name },
              { label: 'Homepage headline', currentValue: current?.is_headline, selectedValue: selected.snapshot.is_headline },
              { label: 'Breaking news', currentValue: current?.is_breaking, selectedValue: selected.snapshot.is_breaking },
            ];
            const formatValue = (value: unknown) => {
              if (value === null || value === undefined || value === '') return '—';
              if (typeof value === 'boolean') return value ? 'Yes' : 'No';
              if (Array.isArray(value)) return value.length ? value.map(item => String(item)).join(', ') : '—';
              return typeof value === 'object' ? JSON.stringify(value) : String(value);
            };
            const changedFields = fields.filter(field => JSON.stringify(field.currentValue ?? null) !== JSON.stringify(field.selectedValue ?? null));
            const mediaSummary = (items: Array<any> = []) => items.map(item =>
              [item.placement, '#', item.position, ': ', item.remove_media ? 'removed' : (item.object_key || item.media_id || 'missing asset')].join('')
            ).join(' · ') || 'No media attachments';
            const videoSummary = (items: Array<any> = []) => items.map(item =>
              ['#', item.position, ': ', item.remove_video ? 'removed' : (item.title || item.video_id || 'untitled video'), ' (', item.upload_status || 'unknown', ', rights ', item.rights_status || 'pending', ')'].join('')
            ).join(' · ') || 'No video attachments';
            const sourceSummary = (items: Array<any> = []) => items.map(item =>
              [item.source_title || 'Untitled source', item.publisher ? ' — ' + item.publisher : '', item.canonical_url ? ' · ' + item.canonical_url : ''].join('')
            ).join(' · ') || 'No source references';
            const currentMedia = current?.revision_media || [];
            const currentVideos = current?.revision_videos || [];
            const currentSources = current?.sources || [];
            return <div className="space-y-3">
              <section className="rounded-xl border border-slate-200 p-3">
                <h3 className="text-xs font-black uppercase text-slate-700">Field-by-field changes</h3>
                {changedFields.length === 0
                  ? <p className="mt-2 text-xs text-slate-500">No metadata differences from the latest newsroom version.</p>
                  : <div className="mt-2 divide-y divide-slate-100">
                    {changedFields.map(field => <div key={field.label} className="grid gap-1 py-2 md:grid-cols-[150px_1fr_1fr]">
                      <strong className="text-xs text-slate-700">{field.label}</strong>
                      <p className="break-words text-xs text-slate-600"><span className="font-bold text-slate-400">Current: </span>{formatValue(field.currentValue)}</p>
                      <p className="break-words text-xs text-blue-900"><span className="font-bold text-blue-500">Selected: </span>{formatValue(field.selectedValue)}</p>
                    </div>)}
                  </div>}
              </section>
              <section className="grid gap-2 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 p-3"><h3 className="text-[10px] font-black uppercase text-slate-600">Image placements</h3><p className="mt-2 break-words text-xs text-slate-700">Current: {mediaSummary(currentMedia)}</p><p className="mt-2 break-words text-xs text-blue-900">Selected: {mediaSummary(selected.revision_media)}</p></div>
                <div className="rounded-xl border border-slate-200 p-3"><h3 className="text-[10px] font-black uppercase text-slate-600">Video clips</h3><p className="mt-2 break-words text-xs text-slate-700">Current: {videoSummary(currentVideos)}</p><p className="mt-2 break-words text-xs text-blue-900">Selected: {videoSummary(selected.revision_videos)}</p></div>
                <div className="rounded-xl border border-slate-200 p-3"><h3 className="text-[10px] font-black uppercase text-slate-600">Source provenance</h3><p className="mt-2 break-words text-xs text-slate-700">Current: {sourceSummary(currentSources)}</p><p className="mt-2 break-words text-xs text-blue-900">Selected: {sourceSummary(selected.revision_sources)}</p></div>
              </section>
              <div className="grid gap-3 xl:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-slate-200 p-3"><h3 className="mb-2 text-xs font-black uppercase text-slate-600">Current newsroom version</h3><p className="font-bold text-slate-900">{current?.title || 'Current article'}</p><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-600">{current?.body_markdown || ''}</pre></div>
                <div className="min-w-0 rounded-xl border border-blue-200 bg-blue-50/40 p-3"><h3 className="mb-2 text-xs font-black uppercase text-blue-800">Selected revision {selected.revision_number}</h3><p className="font-bold text-slate-900">{String(selected.snapshot.title || '')}</p><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-600">{String(selected.snapshot.body_markdown || '')}</pre></div>
              </div>
            </div>;
          })()}
        </div>
      </section>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <button type="button" aria-pressed={collection==='current'} onClick={()=>{setCollection('current');setStatusFilter('all');setSearch('');}} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold aria-pressed:bg-slate-900 aria-pressed:text-white">Current newsroom</button>
          <button type="button" aria-pressed={collection==='legacy'} onClick={()=>{setCollection('legacy');setStatusFilter('all');setSearch('');}} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold aria-pressed:bg-slate-900 aria-pressed:text-white">Legacy archive ({articles.filter(a=>a.origin==='imported'&&a.status!=='archived').length})</button>
        </div>
        {collection==='legacy'&&<p className="border-b border-slate-100 bg-slate-50 p-4 text-sm text-slate-700">Imported articles are preserved for review. Publishing restores the original article date, not today’s date. No breaking or headline promotion.</p>}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search headline or slug…" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
            <option value="all">All active posts</option><option value="auto_review">Auto-published · review needed</option><option value="draft">Drafts / changes requested</option><option value="in_review">In review</option><option value="approved">Approved · ready to publish</option><option value="published">Published</option><option value="archived">Removed / archived</option>
          </select>
        </div>
        {articles.some(a=>a.status==='published'&&a.automatic_review_pending)&&<div role="status" className="bg-amber-50 border-b border-amber-200 p-4 text-sm text-amber-950"><b>{articles.filter(a=>a.status==='published'&&a.automatic_review_pending).length} automatically published stories need review.</b> <button className="underline" onClick={()=>{setCollection('current');setSearch('');setStatusFilter('auto_review');}}>Review published stories</button></div>}
        {listMessage&&<p role={listError?'alert':'status'} className={listError?'border-b border-red-200 bg-red-50 p-4 text-sm text-red-900':'border-b border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900'}>{listMessage}</p>}
        <div className="divide-y divide-slate-100">
          {filtered.map(article => (
            <article key={article.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <span>{article.category}</span><span>·</span><span>{article.status.replace('_', ' ')}</span>{article.revision_status && <span>· revision {article.revision_status.replace('_', ' ')}</span>}
                  {article.review_status && <span>· {article.review_status}</span>}
                  {article.is_breaking && <span className="text-red-600">Breaking</span>}
                  {article.is_headline && <span className="text-blue-700">Headline</span>}
                </div>
                <h3 className="truncate font-bold text-slate-900">{article.title}</h3>{article.revision_status === 'rejected' && article.review_comment && <p className="mt-1 text-xs text-amber-800">Review feedback: {article.review_comment}</p>}
                <p className="mt-1 truncate text-xs text-slate-500">/{article.slug} · {article.origin==='imported'?<>Original date {article.original_created_at?<ViewerDateTime date={article.original_created_at} format="full" />:'unavailable'}</>:<>Updated <ViewerDateTime date={article.updated_at} format="full" /></>}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {article.status==='published'&&article.automatic_review_pending&&<span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">Auto-published · review needed</span>}
                {canRelease&&article.status==='published'&&article.automatic_review_pending&&article.live_revision_id&&<button type="button" disabled={isPending} onClick={()=>runAction(id=>acknowledgeAutomaticEditorialReview(id,article.live_revision_id!),article.id,'Post-publication review recorded.','published')} className="rounded border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800">Mark reviewed</button>}
                {article.status==='published'&&article.published_slug&&<a href={'/news/'+encodeURIComponent(article.published_slug)} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800">View public post</a>}
                {article.origin==='imported'&&article.recovered_artwork?.length&&<details className="w-full max-w-sm rounded-lg border border-slate-200 p-2 text-xs"><summary className="cursor-pointer font-bold">Recovered original artwork ({article.recovered_artwork.length})</summary><p className="mt-1 text-slate-600">Original recovered artwork. Add optional credit details and verify team identity.</p>{article.recovered_artwork.map(asset=><div key={asset.id} className="mt-2 flex items-center gap-2"><img src={'/api/admin/media/'+encodeURIComponent(asset.id)} alt="Recovered legacy artwork" loading="lazy" className="h-12 w-16 object-contain"/><span>{asset.slot} · {asset.rights_status}</span>{canRelease&&article.revision_status==='draft'&&article.status!=='archived'&&!article.revision_media?.some(m=>m.media_id===asset.id&&!m.remove_media)&&!['rejected','expired'].includes(asset.rights_status)&&<button type="button" onClick={()=>{edit(article);setUploadedAsset({id:asset.id,object_key:asset.object_key,rights_status:asset.rights_status,source:'library'});setPlacement(asset.slot);setRightsStatus('pending');setRightsReference('');setAttributionText('');setAssetAltText('');setUsageExpiresAt('');setMessage('Original image recovered privately. Add optional rights or credit details if applicable.');}} className="rounded border border-blue-200 p-2 text-blue-800">Attach artwork</button>}</div>)}</details>}
                {article.status!=='archived'&&<button onClick={() => edit(article)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Edit</button>}
                <button onClick={() => void openRevisionHistory(article.id)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">History</button>
                {canRelease&&article.status!=='archived'&&['draft','in_review','approved'].includes(article.revision_status||'')&&article.revision_media?.filter(asset=>asset.media_id&&!asset.remove_media&&!['rejected','expired'].includes(asset.rights_status||'')).map(asset=><button key={asset.placement+':'+asset.position} type="button" disabled={isPending} onClick={()=>{setRightsTarget({article,asset});setRightsBasis('');setRightsNote(asset.rights_reference||'');setRightsCredit(asset.attribution_text||'');setRightsAlt(asset.alt_text||'');setRightsExpiry('');}} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">Edit {asset.placement==='hero'?'cover':asset.placement} details</button>)}
                {rightsTarget?.article.id===article.id&&<div className="w-full max-w-sm space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-slate-800">
                  <p className="font-bold">Review the exact saved image</p>
                  <img src={'/api/admin/media/'+encodeURIComponent(rightsTarget.asset.media_id!)} alt={rightsTarget.asset.alt_text||'Private image under review'} className="max-h-44 w-auto max-w-full object-contain"/>
                  {rightsTarget.asset.source_url&&<p className="break-all">Original source: {rightsTarget.asset.source_url}</p>}
                  <label className="block">Rights basis<select value={rightsBasis} onChange={e=>setRightsBasis(e.target.value as typeof rightsBasis)} className="block w-full rounded border p-2"><option value="">Not specified (optional)</option><option value="owned">Owned by Factsport</option><option value="licensed">Licensed</option><option value="editorial_exception">Editorial exception</option></select></label>
                  <label className="block">Rights reference<input value={rightsNote} onChange={e=>setRightsNote(e.target.value)} className="block w-full rounded border p-2"/></label>
                  <label className="block">Attribution<input value={rightsCredit} onChange={e=>setRightsCredit(e.target.value)} className="block w-full rounded border p-2"/></label>
                  <label className="block">Descriptive alt text<input value={rightsAlt} onChange={e=>setRightsAlt(e.target.value)} className="block w-full rounded border p-2"/></label>
                  <label className="block">Usage expiry (if applicable)<input type="datetime-local" value={rightsExpiry} onChange={e=>setRightsExpiry(e.target.value)} className="block w-full rounded border p-2"/></label>
                  <button type="button" disabled={isPending} onClick={()=>{const target=rightsTarget;runAction(()=>reviewRightsAndAttachMedia({articleId:article.id,assetId:target.asset.media_id!,placement:target.asset.placement,position:target.asset.position,rightsStatus:rightsBasis||'pending',rightsReference:rightsNote,attributionText:rightsCredit,altText:rightsAlt,usageExpiresAt:rightsExpiry?new Date(rightsExpiry).toISOString():undefined,existingRevisionId:article.current_revision_id!,confirmRights:true}),article.id,'Optional image details saved. The saved article text and approval are unchanged.');}} className="rounded bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-50">Save optional image details</button>
                  <button type="button" onClick={()=>setRightsTarget(null)} className="ml-2 rounded border px-3 py-2">Cancel</button>
                </div>}
                {canRelease && article.current_revision_id && article.status !== 'archived' &&
                  ['draft','in_review','approved'].includes(article.revision_status || '') && <div className="min-w-[230px] space-y-2">
                  <p className="text-xs font-bold text-slate-700">{isHumanManagedEditorial(article.origin) ? 'Human-managed article' : 'AI / imported content · human approval required'}</p>
                  <label className="flex items-start gap-2 text-xs leading-4 text-slate-600">
                    <input type="checkbox" checked={!!publicPolicyConfirmed[article.id]} onChange={e => setPublicPolicyConfirmed(current => ({ ...current, [article.id]: e.target.checked }))} className="mt-0.5" />
                    <span>I have reviewed the saved revision, checked the facts, and confirm it is suitable for public Media (no bookmaker/affiliate links, betting promotions, bonus codes, wagering CTAs or private Prediction offers).</span>
                  </label>
                  {article.revision_media?.some(asset=>asset.media_id&&!asset.remove_media&&!asset.rights_ready)&&<p className="text-xs font-bold text-amber-800">Publication blocked: an attached image is withdrawn or expired. Replace or remove it.</p>}
                  {!isHumanManagedEditorial(article.origin) && article.revision_status !== 'approved' ?
                    <button disabled={isPending || !publicPolicyConfirmed[article.id] || (form.id === article.id && hasUnsavedEditorialChanges)} onClick={() => runAction(id => approveEditorialRevision(id, article.current_revision_id!, true, reviewComment), article.id, 'Human review approved. This is not public yet. Confirm the policy and publish the saved revision.', 'approved')} className="w-full rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{article.origin==='imported'?'Review & approve legacy draft':'Review & approve AI draft'}</button> :
                    <button disabled={isPending || !publicPolicyConfirmed[article.id] || article.revision_media?.some(asset=>asset.media_id&&!asset.remove_media&&!asset.rights_ready) || (form.id === article.id && hasUnsavedEditorialChanges)} onClick={() => runAction(id => publishApprovedEditorial(id, true, article.current_revision_id!), article.id, article.origin==='imported'?'Legacy article published at its original date.':'Article published.', 'published')} className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{article.origin==='imported'?'Publish to archive':'Publish article'}</button>}
                </div>}
                {canRelease && article.current_revision_id && ['draft','in_review'].includes(article.revision_status || '') && !isHumanManagedEditorial(article.origin) && <button disabled={isPending || reviewComment.trim().length < 5} onClick={() => runAction(id => rejectEditorialRevision(id, reviewComment, article.current_revision_id!),article.id,'Changes requested. Edit and save a new revision.')} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-900">Request changes</button>}
                {canArchive && article.status !== 'archived' && <button type="button" disabled={isPending} onClick={()=>setRemoveTarget(article)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Remove post</button>}
                {canArchive&&removeTarget?.id===article.id&&<div role="group" aria-label="Confirm removal" className="w-full rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"><p>Remove this post from the public website and active newsroom? Its private revision history will be preserved.</p><div className="mt-2 flex gap-2"><button type="button" disabled={isPending} onClick={()=>runAction(archiveEditorialArticle,article.id,'Post removed from public view and archived.','archived')} className="rounded bg-red-700 px-3 py-2 font-bold text-white">Confirm removal</button><button type="button" disabled={isPending} onClick={()=>setRemoveTarget(null)} className="rounded border border-red-200 bg-white px-3 py-2 font-bold">Cancel</button></div></div>}
              </div>
            </article>
          ))}
          {filtered.length === 0 && <p className="p-10 text-center text-sm text-slate-500">No articles match this filter.</p>}
        </div>
      </section>
    </div>
  );
}
