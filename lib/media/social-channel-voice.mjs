// Channel-specific copy styles. No AI, provider calls or change to routing.
// Compare prose without shared URLs, hashtags, punctuation or case.
export function socialProseKey(text){
 return String(text??'').normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+/gu,' ').replace(/#[\p{L}\p{N}_]+/gu,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}
const voices={
 buf_x1:{news:'Football update',daily:'Matchday update',match:'Match update'},
 buf_x2:{news:'In focus',daily:'Around the grounds',match:'From the match centre'},
 fb1:{news:'From the Factsport desk',daily:'Your football matchday',match:'From the pitch'},
 fb2:{news:'The football story',daily:'Football across the leagues',match:'On the pitch'},
 buf_fb1:{news:'Football news',daily:'The matchday guide',match:'Football latest'},
 buf_fb2:{news:'The latest from football',daily:'Your fixtures and scores',match:'Match centre report'},
 tg_public_1:{news:'News briefing',daily:'Today in football',match:'Live bulletin'},
 tg_public_2:{news:'Football reading',daily:'Scores and schedule',match:'Match bulletin'},
 tg_general:{news:'Football bulletin',daily:'Football schedule',match:'Football bulletin'},
 make1:{news:'Football desk update',daily:'Matchday digest',match:'Match report'},
 make2:{news:'Football desk report',daily:'Football digest',match:'Match dispatch'},
};
export function socialVoice(channelKey,kind){
 return Object.hasOwn(voices,channelKey)?voices[channelKey][kind]||'':'';
}
export function matchChannelHeadline(channelKey,{type,home,away,score,pre,secondHalf,headline}){
 if(channelKey==='buf_x1')return headline;
 if(channelKey==='buf_x2'){
  if(type==='lineups')return 'The teams are in: '+home+' vs '+away+' — both starting XIs';
  if(type==='kickoff')return secondHalf?'Back under way: '+home+(score?' '+score+' ':' vs ')+away:'Under way: '+home+' vs '+away;
  const labels={goals:'Score update',fulltime:'Final score',halftime:'At the break',var_overturn:'Score revised',penalty_awarded:'Penalty decision'};
  return (labels[type]||'Match update')+' — '+home+(pre||!score?' vs ':' '+score+' ')+away;
 }
 const lead=socialVoice(channelKey,'match');
 return lead?lead+' — '+headline:headline;
}
export function channelDailyHeading(channelKey,title){
 const lead=socialVoice(channelKey,'daily');
 return lead?lead+' — '+title:title;
}
