// Stable editorial hashtag vocabulary. Exact team identity only, not fuzzy city matches.
// Common football tags are not a claim that every fixture tag is officially endorsed.
// Sources: club/competition channels; unknown teams use descriptive name tags.
import {sameTeamIdentity,foldTeamName} from '../ingestion/factsport-team-identity.mjs';
const teams=[
 ['Manchester United','MUN','MUFC'],['Manchester City','MCI','ManCity'],['Liverpool','LIV','LFC'],['Arsenal','ARS','AFC','COYG'],['Chelsea','CHE','CFC'],['Tottenham Hotspur','TOT','THFC','COYS'],['Newcastle United','NEW','NUFC'],['Aston Villa','AVL','AVFC'],['West Ham United','WHU','WHUFC','COYI'],['Everton','EVE','EFC'],['Brighton','BHA','BHAFC'],['Crystal Palace','CRY','CPFC'],['Wolverhampton Wanderers','WOL','Wolves'],['Nottingham Forest','NFO','NFFC'],['Fulham','FUL','FFC'],['Brentford','BRE','BrentfordFC'],['Bournemouth','BOU','AFCB'],['Sunderland','SUN','SAFC'],['Leeds United','LEE','LUFC'],['Burnley','BUR','BurnleyFC'],['Leicester City','LEI','LCFC'],['Ipswich Town','IPS','ITFC'],['Southampton','SOU','SaintsFC'],['Sheffield United','SHU','SUFC'],
 ['Real Madrid','RMA','RealMadrid','HalaMadrid'],['Barcelona','BAR','FCBarcelona','ForcaBarca'],['Atletico Madrid','ATM','Atleti'],['Athletic Club','ATH','AthleticClub'],['Real Sociedad','RSO','RealSociedad'],['Real Betis','BET','RealBetis'],['Sevilla','SEV','SevillaFC'],['Valencia','VAL','ValenciaCF'],['Villarreal','VIL','VillarrealCF'],['Girona','GIR','GironaFC'],['Celta Vigo','CEL','RCCelta'],['Espanyol','ESP','RCDE'],['Osasuna','OSA','Osasuna'],['Getafe','GET','GetafeCF'],['Rayo Vallecano','RAY','RayoVallecano'],
 ['Bayern Munich','BAY','FCBayern','MiaSanMia'],['Borussia Dortmund','BVB','BVB'],['Bayer Leverkusen','B04','Bayer04'],['RB Leipzig','RBL','RBLeipzig'],['Eintracht Frankfurt','SGE','SGE'],['VfB Stuttgart','VFB','VfB'],['Borussia Monchengladbach','BMG','Borussia'],['Union Berlin','FCU','fcunion'],['Freiburg','SCF','SCF'],['Mainz 05','M05','Mainz05'],['Werder Bremen','SVW','Werder'],['Wolfsburg','WOB','VfLWolfsburg'],
 ['Juventus','JUV','Juventus','ForzaJuve'],['Inter Milan','INT','Inter','ForzaInter'],['AC Milan','MIL','ACMilan','SempreMilan'],['Napoli','NAP','SSCNapoli','ForzaNapoli'],['Roma','ROM','ASRoma'],['Lazio','LAZ','SSLazio'],['Atalanta','ATA','Atalanta'],['Fiorentina','FIO','ForzaViola'],['Bologna','BOL','BolognaFC'],['Torino','TOR','TorinoFC'],['Como','COM','Como1907'],
 ['Paris Saint-Germain','PSG','PSG','IciCestParis'],['Marseille','OM','OM'],['Lyon','OL','OL'],['Monaco','ASM','ASMonaco'],['Lille','LOSC','LOSC'],['Nice','OGCN','OGCNice'],['Rennes','SRFC','StadeRennais'],['Lens','RCL','RCLens'],
 ['Benfica','SLB','SLBenfica'],['Porto','FCP','FCPorto'],['Sporting CP','SCP','SportingCP'],['Braga','SCB','SCBraga'],['Ajax','AJA','Ajax'],['PSV','PSV','PSV'],['Feyenoord','FEY','Feyenoord'],['Celtic','CEL','CelticFC'],['Rangers','RAN','RangersFC'],['Galatasaray','GS','Galatasaray'],['Fenerbahce','FB','Fenerbahce'],
 ['Nigeria','NGA','SuperEagles'],['England','ENG','ThreeLions'],['France','FRA','FiersdetreBleus'],['Spain','ESP','VamosEspana'],['Germany','GER','DFBTeam'],['Portugal','POR','Portugal'],['Argentina','ARG','Argentina'],['Brazil','BRA','SelecaoBrasileira'],['Italy','ITA','Azzurri'],['Netherlands','NED','Oranje'],['Morocco','MAR','AtlasLions'],['Ghana','GHA','BlackStars'],['Senegal','SEN','Senegal'],['Egypt','EGY','Egypt'],['United States','USA','USMNT']
];
const leagues={
 'premier league':['PL','PremierLeague'],'champions league':['UCL'],'uefa champions league':['UCL'],'europa league':['UEL'],'europa conference league':['UECL'],'uefa conference league':['UECL'],'la liga':['LALIGAEASPORTS','LaLiga'],'bundesliga':['Bundesliga'],'serie a':['SerieA'],'ligue 1':['Ligue1'],'primeira liga':['LigaPortugal'],'eredivisie':['Eredivisie'],'fa cup':['FACup'],'carabao cup':['CarabaoCup'],'copa del rey':['CopaDelRey'],'coppa italia':['CoppaItalia'],'coupe de france':['CoupeDeFrance'],'dfb pokal':['DFBPokal'],'world cup':['FIFAWorldCup'],'euros':['EURO'],'copa america':['CopaAmerica'],'afcon':['AFCON'],'uefa nations league':['NationsLeague'],'campeonato brasileiro série a':['Brasileirao'],'international friendlies':['InternationalFootball']
};
const tag=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}_]/gu,'').slice(0,35);
const team=v=>teams.find(r=>sameTeamIdentity(r[0],v));
const unique=xs=>{const seen=new Set();return xs.filter(v=>v&&!seen.has(v.toLowerCase())&&seen.add(v.toLowerCase()));};
export function matchHashtagGroups(match){
 const home=team(match.home_team),away=team(match.away_team);
 const competition=leagues[foldTeamName(match.league)]||[tag(match.league)];
 const pair=home&&away&&home[1]!==away[1]?home[1]+away[1]:tag(match.home_team+'Vs'+match.away_team);
 return {primary:unique([home?.[2]||tag(match.home_team),away?.[2]||tag(match.away_team),competition[0],pair]).map(x=>'#'+x),extra:unique([...(home?.slice(3)||[]),...(away?.slice(3)||[]),...competition.slice(1),'Football','Factsport']).map(x=>'#'+x)};
}
// Conservative raw length, retaining complete tokens and the canonical URL.
// Core tags always precede extras. Existing custom tags remain intact.
export function appendMatchHashtags(copy,match,limit=250){
 // A template can already contain every required tag but still exceed the limit.
 if(copy.length>limit)return null;
 const {primary,extra}=matchHashtagGroups(match);
 const present=new Set((copy.match(/#[\p{L}\p{N}_]+/gu)||[]).map(t=>t.toLowerCase()));
 let text=copy;
 for(const t of unique([...primary,...extra])){
  if(present.has(t.toLowerCase()))continue;
  if(text.length+1+t.length>limit){if(primary.includes(t))return null;continue;}
  text+=(text===copy?'\n':' ')+t;present.add(t.toLowerCase());
 }
 return text;
}
