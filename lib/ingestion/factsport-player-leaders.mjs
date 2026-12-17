import {COMPETITION_STATISTICS} from '../media/competition-statistics.mjs';
import {approvedCrestSource} from '../media/team-crest-source.mjs';
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
const text=(x,n=150)=>typeof x==='string'&&x.trim()&&x.trim().length<=n?x.trim():null;
const id=x=>/^\d{1,15}$/.test(String(x??''))?String(x):null;
const optionalCount=(athlete,name)=>{
 const items=Array.isArray(athlete.statistics)?athlete.statistics.filter(s=>s?.name===name):[];
 if(items.length!==1||!count(items[0].value))return null;
 return items[0].value;
};
// Independent leaderboard lists: absent rank membership is not a zero.
// Provider identifiers are namespaced; never join players on names alone.
export function normalizeEspnPlayerLeaders(payload,code){
 if(!Object.hasOwn(COMPETITION_STATISTICS,code||''))return null;
 const [league,slug]=COMPETITION_STATISTICS[code];
 const season=String(payload?.season?.year??'');
 if(payload?.league?.slug!==slug||!/^20\d{2}$/.test(season)||!Array.isArray(payload?.stats)||payload.stats.length>20)return null;
 const categories=['goalsLeaders','assistsLeaders'].map(name=>payload.stats.filter(s=>s?.name===name));
 if(categories.some(c=>c.length!==1))return null;
 const players=new Map();
 for(const [index,category] of categories.entries()){
  const stat=index===0?'goals':'assists',entries=category[0].leaders;
  if(!Array.isArray(entries)||!entries.length||entries.length>100)return null;
  const seen=new Set();
  for(const item of entries){
   const a=item?.athlete,t=a?.team,pid=id(a?.id),tid=id(t?.id),name=text(a?.displayName),team=text(t?.displayName||t?.name);
   if(!pid||!tid||!name||!team||!count(item.value)||seen.has(pid))return null;
   seen.add(pid);
   let row=players.get(pid);
   if(!row){
    row={league_code:code,league_name:league,season,player_id:'espn:'+pid,player_name:name,team_id:'espn:'+tid,team_name:team,team_short_name:text(t.abbreviation,100),team_crest:(Array.isArray(t.logos)?t.logos:[]).map(l=>approvedCrestSource(l?.href)).find(Boolean)||null,goals:null,assists:null,appearances:optionalCount(a,'appearances'),minutes_played:optionalCount(a,'minutesPlayed'),source:'espn'};
    players.set(pid,row);
   }else{
    if(row.team_id!=='espn:'+tid||row.player_name!==name)return null;
    for(const [field,provider] of [['appearances','appearances'],['minutes_played','minutesPlayed']]){
     const value=optionalCount(a,provider);
     if(value!==null&&row[field]!==null&&row[field]!==value)return null;
     if(row[field]===null)row[field]=value;
    }
   }
   row[stat]=item.value;
  }
 }
 const rows=[...players.values()];
 if(!rows.some(r=>r.goals>0)||!rows.some(r=>r.assists>0))return null;
 return {leagueCode:code,leagueName:league,season,rows,source:'espn'};
}
