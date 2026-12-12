// Ported from legacy app/api/matchmaker/route.ts at 9296ec8a32cde49262e226b0ff01ba1d7815eb13, with
// selected identity-safe variations from app/lib/teamAliases.ts and observed
// provider reconciliation receipts. Search nicknames, ambiguous one-word city
// names, women's national aliases and loose substring filters are NOT identity.
// Each group is an explicit equivalence class; conflicting keys fail closed.
const GROUPS = [
  ["racing santander","santander","real racing club","racing de santander"],
  [
    "manchester united",
    "manchester utd",
    "man utd",
    "man united",
    "manchester united fc"
  ],
  [
    "manchester city",
    "man city",
    "man. city"
  ],
  [
    "tottenham hotspur",
    "spurs",
    "tottenham"
  ],
  [
    "wolverhampton wanderers",
    "wolves",
    "wolverhampton"
  ],
  [
    "nottingham forest",
    "nottm forest",
    "nottingham"
  ],
  [
    "sheffield united",
    "sheff utd"
  ],
  [
    "brighton",
    "brighton hove albion",
    "brighton hove",
    "brighton & hove albion",
    "brighton and hove albion"
  ],
  [
    "west ham",
    "west ham united"
  ],
  [
    "newcastle",
    "newcastle united",
    "newcastle utd"
  ],
  [
    "leicester",
    "leicester city"
  ],
  [
    "sunderland",
    "sunderland"
  ],
  [
    "fulham",
    "fulham"
  ],
  [
    "crystal palace",
    "crystal palace"
  ],
  [
    "liverpool",
    "liverpool"
  ],
  [
    "luton",
    "luton town"
  ],
  [
    "atletico madrid",
    "atleti",
    "atletico de madrid"
  ],
  [
    "real sociedad",
    "sociedad"
  ],
  [
    "real betis",
    "betis"
  ],
  [
    "athletic club",
    "athletic",
    "athletic bilbao"
  ],
  [
    "ca osasuna",
    "osasuna"
  ],
  [
    "rayo vallecano",
    "vallecano"
  ],
  [
    "celta vigo",
    "celta"
  ],
  [
    "espanyol",
    "espanyol barcelona"
  ],
  [
    "barcelona",
    "barcelona",
    "barca",
    "barça",
    "fc barcelona"
  ],
  [
    "levante",
    "levante"
  ],
  [
    "fc cologne",
    "1 koln",
    "koln",
    "cologne",
    "1. fc koln",
    "1 fc koln",
    "fc koln"
  ],
  [
    "bayern munich",
    "bayern",
    "bayern munchen"
  ],
  [
    "borussia dortmund",
    "bvb",
    "dortmund"
  ],
  [
    "borussia monchengladbach",
    "gladbach",
    "mgladbach",
    "borussia mgladbach",
    "m'gladbach",
    "monchengladbach"
  ],
  [
    "bayer leverkusen",
    "leverkusen",
    "bayer 04 leverkusen",
    "bayer 04"
  ],
  [
    "rb leipzig",
    "leipzig",
    "rasenballsport leipzig"
  ],
  [
    "eintracht frankfurt",
    "frankfurt"
  ],
  [
    "vfb stuttgart",
    "stuttgart"
  ],
  [
    "mainz 05",
    "mainz"
  ],
  [
    "tsg hoffenheim",
    "hoff",
    "hoffenheim"
  ],
  [
    "fc union berlin",
    "union berlin",
    "1. fc union berlin"
  ],
  [
    "sc freiburg",
    "freiburg"
  ],
  [
    "heidenheim",
    "1 fc heidenheim 1846",
    "heidenheim 1846",
    "1. fc heidenheim 1846"
  ],
  [
    "darmstadt",
    "sv darmstadt 98",
    "darmstadt 98"
  ],
  [
    "bochum",
    "vfl bochum 1848"
  ],
  [
    "augsburg",
    "fc augsburg"
  ],
  [
    "sankt pauli",
    "st pauli",
    "fc st pauli"
  ],
  [
    "juventus",
    "juve"
  ],
  [
    "inter milan",
    "inter",
    "internazionale"
  ],
  [
    "ac milan",
    "milan"
  ],
  [
    "as roma",
    "roma"
  ],
  [
    "ss lazio",
    "lazio"
  ],
  [
    "ssc napoli",
    "napoli"
  ],
  [
    "verona",
    "hellas verona"
  ],
  [
    "cagliari",
    "cagliari"
  ],
  [
    "genoa",
    "genoa",
    "genoa cfc"
  ],
  [
    "torino",
    "torino",
    "torino fc"
  ],
  [
    "lecce",
    "lecce",
    "us lecce"
  ],
  [
    "como",
    "como 1907"
  ],
  [
    "atalanta",
    "atalanta bc"
  ],
  [
    "monza",
    "ac monza"
  ],
  [
    "sassuolo",
    "us sassuolo"
  ],
  [
    "frosinone",
    "frosinone calcio"
  ],
  [
    "salernitana",
    "us salernitana 1919"
  ],
  [
    "acf fiorentina",
    "fiorentina"
  ],
  [
    "empoli",
    "empoli fc"
  ],
  [
    "bologna",
    "bologna fc"
  ],
  [
    "udinese",
    "udinese calcio"
  ],
  [
    "paris saint germain",
    "psg",
    "paris sg",
    "paris saint-germain"
  ],
  [
    "marseille",
    "om",
    "olympique de marseille"
  ],
  [
    "lyon",
    "ol",
    "olympique lyonnais",
    "olympique lyon"
  ],
  [
    "paris fc",
    "paris fc"
  ],
  [
    "auxerre",
    "auxerre"
  ],
  [
    "rennes",
    "stade rennais"
  ],
  [
    "clermont",
    "clermont foot 63",
    "clermont foot"
  ],
  [
    "toulouse",
    "toulouse fc"
  ],
  [
    "le havre",
    "le havre ac"
  ],
  [
    "montpellier",
    "mhsc",
    "montpellier hsc"
  ],
  [
    "saint etienne",
    "st etienne",
    "asse"
  ],
  [
    "lille",
    "lille osc"
  ],
  [
    "nice",
    "ogc nice"
  ],
  [
    "sporting cp",
    "sporting",
    "sporting lisbon",
    "sporting clube de portugal"
  ],
  [
    "fc porto",
    "porto"
  ],
  [
    "sl benfica",
    "benfica"
  ],
  [
    "copenhagen",
    "fc copenhagen"
  ],
  [
    "shakhtar",
    "shakhtar donetsk",
    "shaktar",
    "shaktar donetsk"
  ],
  [
    "galatasaray",
    "galatasaray sk"
  ],
  [
    "fenerbahce",
    "fenerbahce sk"
  ],
  [
    "fc salzburg",
    "red bull salzburg"
  ],
  [
    "slavia prague",
    "slavia praha"
  ],
  [
    "afc ajax",
    "ajax"
  ],
  [
    "psv eindhoven",
    "psv"
  ],
  [
    "celtic",
    "celtic fc"
  ],
  [
    "rangers",
    "rangers fc"
  ],
  [
    "united states",
    "usa",
    "usmnt"
  ],
  [
    "south korea",
    "korea republic"
  ],
  [
    "bosnia and herzegovina",
    "bosnia"
  ],
  [
    "congo dr",
    "dr congo"
  ],
  [
    "ivory coast",
    "cote divoire",
    "cote d'ivoire",
    "côte d'ivoire"
  ],
  [
    "brazil",
    "brasil"
  ],
  [
    "spain",
    "espana",
    "españa"
  ],
  [
    "italy",
    "italia"
  ],
  [
    "germany",
    "deutschland"
  ],
  [
    "netherlands",
    "holland"
  ],
  [
    "croatia",
    "hrvatska"
  ],
  [
    "turkey",
    "turkiye",
    "türkiye"
  ],
  [
    "czech republic",
    "czechia"
  ],
  [
    "ireland",
    "republic of ireland"
  ],
  [
    "canada",
    "canmnt"
  ],
  [
    "paderborn",
    "sc paderborn",
    "sc paderborn 07",
    "paderborn 07"
  ],
  [
    "elversberg",
    "sv elversberg"
  ],
  [
    "slovan bratislava",
    "sl bratislava",
    "sl. bratislava"
  ],
  [
    "benfica",
    "sl benfica"
  ]
];
const DANGER = new Set(["manchester","man","sheffield","bristol","dundee","nottingham","madrid","milan","london","atletico","athletic","real","sporting","racing","dynamo","dinamo","red","bull","aston","crystal","west","borussia","olympique","boca","river","inter","lokomotiv","united","us","national","club","new","south","north","east","st","san","santa","sao","paris","le","la","los","de","el","en","fc","korea","congo"]);
export function foldTeamName(value) {
  if(typeof value!=='string'||!value.trim()||value.length>180)return '';
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[’'"]/g,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}
const aliases=new Map(), conflicts=new Set(), known=new Set();
for(const group of GROUPS){
  const canonical=foldTeamName(group[0]);
  known.add(canonical);
  for(const raw of group){
    const key=foldTeamName(raw);
    if(aliases.has(key)&&aliases.get(key)!==canonical) conflicts.add(key);
    else aliases.set(key,canonical);
  }
}
for(const key of conflicts) aliases.delete(key);
// Club designators only at boundaries. Do not strip founding years, gender,
// academy, reserve, city-disambiguating words, or national team markers.
function stripClubAffix(key) {
  if(key==='paris fc'||key==='paris')return key;
  return key.replace(/^(?:(?:fc|cf|afc|sc|sv|rc|fk|vfl|fsv|tsg|ssc|rcd|ud|as|us|osc|ac|sk) )+/,'')
    .replace(/(?: (?:fc|cf|afc|sc|sv|rc|fk|osc|ac|sk))+$/,'').trim();
}
export function canonicalTeamName(value){
  const key=foldTeamName(value);
  if(!key||conflicts.has(key))return null;
  if(aliases.has(key))return aliases.get(key);
  const core=stripClubAffix(key);
  if(!core||conflicts.has(core)||DANGER.has(core)&&core!==key)return key;
  return aliases.get(core)||core;
}
function category(name){
  const tokens=foldTeamName(name).split(' ');
  return tokens.filter(t=>/^(?:women|womens|ladies|female|uswnt|canwnt|reserves?|ii|iii|b|u\d{1,2}|under\d{1,2}|academy|esports)$/.test(t)).sort().join('|');
}
export function sameTeamIdentity(a,b){
  const x=canonicalTeamName(a),y=canonicalTeamName(b);
  return Boolean(x&&y&&x===y&&category(a)===category(b));
}
export function teamNameSimilarity(a,b){
  const x=canonicalTeamName(a)||'',y=canonicalTeamName(b)||'';
  if(!x||!y)return 0;
  let row=Array.from({length:y.length+1},(_,i)=>i);
  for(let i=1;i<=x.length;i++){
    const next=[i];
    for(let j=1;j<=y.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(x[i-1]!==y[j-1]));
    row=next;
  }
  return 1-row[y.length]/Math.max(x.length,y.length);
}
// Legacy containment/similarity/token rules are candidate discovery only.
// Never infer identity from a shared city, nickname or one-sided match.
export function teamReviewEvidence(a,b){
  if(sameTeamIdentity(a,b))return {strong:true,score:1,exact:true};
  const x=canonicalTeamName(a),y=canonicalTeamName(b);
  if(!x||!y||category(a)!==category(b)||DANGER.has(x)||DANGER.has(y)||(known.has(x)&&known.has(y)))return {strong:false,score:0,exact:false};
  const score=teamNameSimilarity(a,b);
  const xt=x.split(' ').filter(t=>t.length>=4&&!DANGER.has(t)),yt=y.split(' ').filter(t=>t.length>=4&&!DANGER.has(t));
  const tokenEqual=xt.length>0&&xt.length===yt.length&&xt.every(t=>yt.includes(t));
  const contains=(x.length>=5&&y.includes(x))||(y.length>=5&&x.includes(y));
  // City/derby words alone never qualify, even with a high edit score.
  const cityConflict=['manchester','madrid','milan','london','sheffield','paris','borussia'].some(word=>x.split(' ').includes(word)&&y.split(' ').includes(word)&&!tokenEqual);
  return {strong:!cityConflict&&(score>0.8||contains||tokenEqual),score,exact:false};
}

// Bounded exact SQL candidate list; never use social search wildcards.
// The caller must still validate each returned row with sameTeamIdentity.
/** @param {string} name @returns {string[]} */
export function historicalTeamNameVariants(name){
  const key=canonicalTeamName(name);
  if(!key)return [];
  const raw=[name,key,...GROUPS.filter(g=>canonicalTeamName(g[0])===key).flat()];
  const variants=new Set();
  for(const value of raw){
    for(const base of [value.trim().toLowerCase(),foldTeamName(value)]){
      if(!base)continue;
      for(const candidate of [base,...['fc','cf','afc','sc','sv','ac','as','rc','ud','ssc','vfb','vfl'].flatMap(affix=>[affix+' '+base,base+' '+affix])]){
        if(sameTeamIdentity(name,candidate))variants.add(candidate);
      }
    }
  }
  return [...variants].slice(0,300);
}
