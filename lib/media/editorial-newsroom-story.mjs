import {buildAiEvidenceCatalog,validateAiEditorialBody} from './ai-editorial-jobs.mjs';
import {localTimeMarkdown} from './daily-editorial.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const internal=/\b(?:draft generation|review draft|editorial review required|source snapshot|evidence catalog|claim references|as an ai|language model|verified in factsport records|recorded football context|data supplied|provided data|original editorial illustration|at the time of draft)\b/i;
const escapeText=v=>String(v).replace(/[\r\n\t]+/g,' ').replace(/[\\\x60*_[\]{}()#+.!|<>~&]/g,'\\$&').trim();
function publicText(value,min,max){
 if(typeof value!=='string')throw Error('ai_editorial_output_content_invalid');
 const text=value.trim();
 if(text.length<min||text.length>max||/[\r\n<>]|https?:\/\/|\[[^\]]+\]\(/i.test(text)||internal.test(text))throw Error('ai_editorial_output_content_invalid');
 return text;
}
export function validateNewsroomStory(content,facts,task,{daily=false}={}){
 if(typeof content!=='string'||content.length>32000)throw Error('ai_editorial_output_invalid');
 let value;
 const trimmed=content.trim(),fenced=/^\x60\x60\x60(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60\x60\x60$/i.exec(trimmed);
 try{value=JSON.parse(fenced?fenced[1]:trimmed);}catch{throw Error('ai_editorial_output_not_json');}
 if(!value||typeof value!=='object'||Object.keys(value).sort().join(',')!=='headline,headlineRefs,paragraphs'||!Array.isArray(value.headlineRefs)||value.headlineRefs.length<2||value.headlineRefs.length>8||new Set(value.headlineRefs).size!==value.headlineRefs.length)throw Error('ai_editorial_output_schema_invalid');
 const title=publicText(value.headline,18,130);
 if(/^(?:morning football preview|evening football roundup|verified football results|football preview|football roundup|match preview|match analysis)\s*[:–—-]?\s*(?:\d|$)/i.test(title)||/^\d{4}-\d{2}-\d{2}/.test(title))throw Error('ai_editorial_output_content_invalid');
 const catalog=buildAiEvidenceCatalog(facts);
 const headlineClaims=value.headlineRefs.map(ref=>{
  if(!Number.isSafeInteger(ref)||ref<1||ref>catalog.length)throw Error('ai_editorial_claim_field_invalid');
  const {sourceId,path,value}=catalog[ref-1];return {sourceId,path,value};
 });
 const lead=facts.find(f=>['home_team','away_team'].every(path=>headlineClaims.some(c=>c.sourceId===f.id&&c.path===path)));
 if(!lead||!UUID.test(lead.id))throw Error('ai_editorial_claim_coverage_invalid');
 // Prefer a real team name in the headline, allowing familiar club name tokens
 // rather than requiring the provider's full legal name.
 const normalize=v=>String(v).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
 const tokens=[lead.home_team,lead.away_team].flatMap(name=>normalize(name).split(/[^\p{L}\p{N}]+/u)).filter(w=>w.length>=3&&!['club','football','city','united','sport','team','real','athletic'].includes(w));
 const words=normalize(title).split(/[^\p{L}\p{N}]+/u);
 if(!tokens.some(t=>words.includes(t))&&![lead.home_team,lead.away_team].some(n=>normalize(title).includes(normalize(n))))throw Error('ai_editorial_output_content_invalid');
 const validated=validateAiEditorialBody(JSON.stringify({paragraphs:value.paragraphs}),facts,task,true);
 const paragraphs=validated.bodyMarkdown.split('\n\n').map((text,i)=>{
  publicText(text,20,3000);
  const ids=Array.from(new Set(validated.claimSourceRefs[i].claims.map(c=>c.sourceId)));
  if(ids.length!==1)throw Error('ai_editorial_claim_coverage_invalid');
  return {text,id:ids[0]};
 });
 for(const f of facts){
  const paths=new Set(validated.claimSourceRefs.flatMap(p=>p.claims).filter(c=>c.sourceId===f.id).map(c=>c.path));
  if(!UUID.test(f.id)||!paragraphs.some(p=>p.id===f.id)||!['home_team','away_team'].every(p=>paths.has(p)))throw Error('ai_editorial_claim_coverage_invalid');
 }
 if(paragraphs[0]?.id!==lead.id)throw Error('ai_editorial_claim_coverage_invalid');
 // Daily stories must contain actual context, not just a schedule or score list.
 if(daily){
  const meaningful=p=>/^(stats\.|match_events\.|context\.(home_recent|away_recent|head_to_head|home_standing|away_standing|competition_progression)\.)/.test(p);
  for(const f of facts){
   const text=paragraphs.filter(p=>p.id===f.id).map(p=>p.text).join(' ');
   const supported=catalog.some(c=>c.sourceId===f.id&&meaningful(c.path));
   const used=validated.claimSourceRefs.some(r=>r.claims.some(c=>c.sourceId===f.id&&meaningful(c.path)));
   if(text.split(/\s+/).length<45||!/[.!?]\s+\p{Lu}/u.test(text)||supported&&!used)throw Error('ai_editorial_output_content_invalid');
  }
  if(!validated.claimSourceRefs.some(r=>r.claims.some(c=>meaningful(c.path))))throw Error('ai_editorial_output_content_invalid');
 }
 const byId=new Map(facts.map(f=>[f.id,f]));
 const linked=new Set();
 let lastMatchId;
 const completedMatches=new Set();
 const bodyMarkdown=paragraphs.map(p=>{
  if(lastMatchId!==p.id){
   if(completedMatches.has(p.id))throw Error('ai_editorial_claim_coverage_invalid');
   if(lastMatchId)completedMatches.add(lastMatchId);
   lastMatchId=p.id;
  }
  if(linked.has(p.id))return escapeText(p.text);
  linked.add(p.id);
  const f=byId.get(p.id);
  // Canonical match UUID only, never model-generated URLs.
  const label=escapeText(f.home_team)+' vs '+escapeText(f.away_team);
  const kickoff=!daily&&task==='editorial-preview'&&['SCHEDULED','TIMED','NS','PRE_MATCH'].includes(f.status)&&Number.isFinite(Date.parse(f.match_date))?' Kick-off is scheduled for '+localTimeMarkdown(f.match_date)+'.':'';
  return escapeText(p.text)+kickoff+' ['+(daily?'Match details: ':'Match centre: ')+label+'](/match/'+p.id+').';
 }).join('\n\n');
 const excerpt=paragraphs[0].text.slice(0,240).replace(/\s+\S*$/,'').trim()||paragraphs[0].text.slice(0,240);
 return {title,excerpt,bodyMarkdown,claimSourceRefs:validated.claimSourceRefs,headlineClaims,leadMatchId:lead.id};
}
