import { ImageResponse } from 'next/og';
import { FootballArtworkScene } from '@/app/components/FootballArtworkScene';
import {formationRows} from './lineup-artwork.mjs';
import type {MatchPosterAssets} from './match-poster-assets';
type LineupSide={team:string;formation:string|null;players:{name:string;number:string|null}[]};
type DailyRow={home:string;away:string;league:string;kickoff:string;score:string|null;detail:string};
type DailyArtwork={day:string;timezone?:string;total:number;rows:DailyRow[]};
type ArtworkSpec={goal?:{side:'home'|'away';player:string;time:string;ownGoal:boolean};type?:string;label:string;accent:string;ink:string;scene:string;title:string;lines:string[];category:string;altText:string;lineup?:{home:LineupSide;away:LineupSide};daily?:DailyArtwork};
export function renderFactsportArtwork(spec:ArtworkSpec,assets?:MatchPosterAssets,match?:{home_team?:string;away_team?:string}){
 if(spec.lineup)return renderLineupArtwork(spec,spec.lineup,assets);
 if(assets&&match?.home_team&&match?.away_team&&!spec.daily)return renderMatchPoster(spec,assets,match.home_team,match.away_team);
 if(spec.daily)return renderDailyArtwork(spec,spec.daily);
 return new ImageResponse(
  <div style={{width:1200,height:630,display:'flex',position:'relative',overflow:'hidden',background:'linear-gradient(135deg,#050e20 0%,#10243e 65%,#091322 100%)',fontFamily:'Arial,sans-serif',color:'#fff'}}>
    <div style={{position:'absolute',right:0,top:0,display:'flex'}}><FootballArtworkScene accent={spec.accent} ink={spec.ink} scene={spec.scene} variant={spec.type}/></div>
    <div style={{position:'absolute',left:0,top:0,width:760,height:630,display:'flex',background:'linear-gradient(90deg,#071225 0%,#071225 55%,rgba(7,18,37,0) 100%)'}}/>
    <div style={{display:'flex',flexDirection:'column',justifyContent:'space-between',width:700,padding:'52px 56px'}}>
      <div style={{display:'flex',alignItems:'center',gap:20}}>
        <span style={{fontSize:25,fontWeight:900,letterSpacing:4,color:spec.accent}}>FACTSPORT</span>
        <span style={{fontSize:16,fontWeight:700,color:'#d4e4f4'}}>{spec.category}</span>
      </div>
      <div style={{display:'flex',flexDirection:'column',gap:18}}>
        <span style={{display:'flex',alignSelf:'flex-start',background:spec.ink,border:'1px solid '+spec.accent,borderRadius:9,padding:'10px 14px',fontSize:20,fontWeight:800,color:'#fff',letterSpacing:2}}>{spec.label}</span>
        <div style={{fontSize:spec.title.length>85?34:spec.title.length>54?42:52,lineHeight:1.1,fontWeight:900,display:'flex',maxWidth:590}}>{spec.title}</div>
        {spec.lines.slice(0,3).map((line,i)=><div key={i} style={{display:'flex',maxWidth:585,color:spec.accent,fontSize:spec.lines.length===1&&line.length<10?64:20,fontWeight:800,borderLeft:'3px solid '+spec.accent,paddingLeft:12}}>{line}</div>)}
      </div>
      <div style={{display:'flex',gap:20,borderTop:'1px solid #47647e',paddingTop:16,fontSize:15,fontWeight:700,color:'#d4e4f4'}}><span>factsport.com</span></div>
    </div>
  </div>,
  {width:1200,height:630}
 );
}

 
// News artwork is composed around the lead story, not a social score panel.
export function renderEditorialCover(spec:ArtworkSpec,assets:MatchPosterAssets,lead:{home_team:string;away_team:string}){
 const crest=(name:string,src:string|undefined,index:number)=><div style={{display:'flex',flexDirection:'column',alignItems:'center',width:245,gap:14}}>
   <div style={{width:204,height:204,borderRadius:102,display:'flex',alignItems:'center',justifyContent:'center',background:'linear-gradient(145deg,#ffffff,#dbe6f6)',border:'4px solid '+(index===0?spec.accent:'#dbe6f6'),boxShadow:'0 18px 35px #0009'}}>
    {src?<img src={src} width={170} height={170} style={{objectFit:'contain'}}/>:<span style={{fontSize:58,color:'#102542',fontWeight:900}}>{name.split(/\s+/).slice(0,3).map(w=>w[0]).join('').toUpperCase()}</span>}
   </div>
   <span style={{fontSize:name.length>24?20:26,fontWeight:900,textAlign:'center',lineHeight:1.15,maxWidth:245}}>{name}</span>
 </div>;
 return new ImageResponse(
 <div style={{width:1200,height:630,display:'flex',position:'relative',overflow:'hidden',flexDirection:'column',background:'#081426',color:'#fff',fontFamily:'Arial,sans-serif',padding:'38px 46px'}}>
  {assets.background?<img src={assets.background} width={1200} height={630} style={{position:'absolute',top:0,left:0,objectFit:'cover'}}/>:<div style={{position:'absolute',right:0,top:0,display:'flex'}}><FootballArtworkScene accent={spec.accent} ink={spec.ink} scene="stadium" variant={spec.type}/></div>}
  <div style={{position:'absolute',inset:0,display:'flex',background:'linear-gradient(105deg,rgba(4,12,28,.97),rgba(8,19,37,.84) 47%,rgba(4,12,28,.51))'}}/>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',paddingBottom:18,borderBottom:'1px solid #ffffff55'}}>
   <div style={{display:'flex',alignItems:'center',gap:14}}>{assets.brand?<img src={assets.brand} width={62} height={44} style={{objectFit:'contain'}}/>:null}<span style={{fontSize:24,fontWeight:900,letterSpacing:3,color:spec.accent}}>FACTSPORT</span></div>
   <span style={{fontSize:18,fontWeight:800,color:'#dcebf7'}}>{spec.label}</span>
  </div>
  <div style={{display:'flex',alignItems:'center',flex:1,gap:20}}>
   <div style={{display:'flex',flexDirection:'column',width:520,gap:22}}>
    <div style={{display:'flex',width:75,height:5,background:spec.accent}}/>
    <div style={{display:'flex',fontSize:spec.title.length>100?36:spec.title.length>65?44:54,lineHeight:1.12,fontWeight:900,maxWidth:520}}>{spec.title}</div>
    {spec.lines[0]&&<div style={{display:'flex',fontSize:22,fontWeight:800,color:spec.accent,maxWidth:510}}>{spec.lines[0]}</div>}
   </div>
   <div style={{display:'flex',alignItems:'center',justifyContent:'center',flex:1,gap:12}}>
    {crest(lead.home_team,assets.home,0)}
    {crest(lead.away_team,assets.away,1)}
   </div>
  </div>
  <div style={{display:'flex',justifyContent:'space-between',borderTop:'1px solid #ffffff55',paddingTop:16,fontSize:16,fontWeight:800}}><span>{spec.category}</span><span>factsport.com</span></div>
 </div>,{width:1200,height:630});
}

function renderMatchPoster(spec:ArtworkSpec,assets:MatchPosterAssets,home:string,away:string){
 const scoringSide=spec.goal?.side;
 const side=(name:string,crest:string|undefined,index:number)=><div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',width:338,gap:18}}>
   <div style={{width:158,height:158,borderRadius:80,background:'#edf4fd',border:'5px solid '+(scoringSide?(scoringSide===(index===0?'home':'away')?spec.accent:'#95a5b7'):(index===0?'#6bd4fc':'#ffb6a7')),display:'flex',alignItems:'center',justifyContent:'center',boxShadow:'0 16px 40px #0008'}}>
    {crest?<img src={crest} width={125} height={125} style={{objectFit:'contain'}}/>:<span style={{fontSize:48,fontWeight:900,color:'#102542'}}>{name.split(/\s+/).slice(0,3).map(w=>w[0]).join('').toUpperCase()}</span>}
   </div>
   <div style={{fontSize:name.length>30?24:name.length>21?29:35,textAlign:'center',fontWeight:900,maxWidth:332,lineHeight:1.12}}>{name}</div>
   {scoringSide===(index===0?'home':'away')&&<div style={{display:'flex',background:spec.accent,color:'#071426',fontSize:22,fontWeight:900,borderRadius:8,padding:'6px 16px'}}>GOAL</div>}
 </div>;
 return new ImageResponse(
 <div style={{width:1200,height:630,position:'relative',overflow:'hidden',display:'flex',flexDirection:'column',padding:'30px 42px',color:'#fff',fontFamily:'Arial,sans-serif',background:'#081426'}}>
  {assets.background?<img src={assets.background} width={1200} height={630} style={{position:'absolute',top:0,left:0,objectFit:'cover'}}/>:<div style={{position:'absolute',top:0,right:0,display:'flex'}}><FootballArtworkScene accent={spec.accent} ink={spec.ink} scene="stadium" variant={spec.type}/></div>}
  <div style={{position:'absolute',inset:0,display:'flex',background:'linear-gradient(180deg,rgba(4,12,28,.87),rgba(8,19,37,.54) 45%,rgba(4,12,28,.92))'}}/>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',paddingBottom:16,borderBottom:'1px solid #ffffff55'}}>
   <div style={{display:'flex',alignItems:'center',gap:12}}>{assets.brand?<img src={assets.brand} width={74} height={53} style={{objectFit:'contain'}}/>:<span style={{fontSize:24,fontWeight:900,color:'#fff'}}>FACTSPORT</span>}</div>
   <span style={{fontSize:21,fontWeight:800,color:'#e6f2fc'}}>{spec.category}</span>
   <span style={{fontSize:20,fontWeight:900,background:spec.ink,border:'2px solid '+spec.accent,borderRadius:8,padding:'9px 14px',letterSpacing:1}}>{spec.label}</span>
  </div>
  <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:22,flex:1}}>
   {side(home,assets.home,0)}
   <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',width:320}}>
    <span style={{fontSize:18,fontWeight:800,letterSpacing:4,color:spec.accent,marginBottom:16}}>{spec.lines.length?'MATCH SCORE':'MATCHDAY'}</span>
    <div style={{display:'flex',justifyContent:'center',alignItems:'center',minWidth:270,padding:'15px 22px',background:'#08182dec',border:'2px solid '+spec.accent,borderRadius:20,fontWeight:900,fontSize:spec.lines[0]?.length>9?41:68}}>{spec.lines[0]||'VS'}</div>
   </div>
   {side(away,assets.away,1)}
  </div>
  {spec.goal&&<div style={{display:'flex',justifyContent:'center',alignItems:'center',marginBottom:18,gap:12,fontSize:24,fontWeight:900,color:spec.accent}}><span>{spec.goal.side==='home'?home:away}</span>{spec.goal.player&&<span>· {spec.goal.player}{spec.goal.ownGoal?' (OG)':''}</span>}{spec.goal.time&&<span>· {spec.goal.time}</span>}</div>}
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',paddingTop:16,borderTop:'1px solid #ffffff55',fontSize:18,fontWeight:800}}><span style={{color:spec.accent}}>MATCH CENTRE</span><span>factsport.com</span></div>
 </div>,{width:1200,height:630});
}

function renderLineupArtwork(spec:ArtworkSpec,lineup:{home:LineupSide;away:LineupSide},assets?:MatchPosterAssets){
 return new ImageResponse(
  <div style={{width:1200,height:630,display:'flex',flexDirection:'column',padding:'28px 38px',background:'linear-gradient(145deg,#081426,#103c36 70%,#071724)',color:'#fff',fontFamily:'Arial,sans-serif'}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:16}}>
    <span style={{fontSize:23,fontWeight:900,letterSpacing:3,color:spec.accent}}>FACTSPORT</span>
    <span style={{fontSize:24,fontWeight:900}}>STARTING LINEUPS</span>
    <span style={{fontSize:18,color:'#c4e4d9'}}>{spec.category}</span>
   </div>
   <div style={{display:'flex',gap:18,flex:1}}>
    {[lineup.home,lineup.away].map((side,index)=>{
     const rows=formationRows(side.formation);
     const color=index===0?'#69c7fc':'#ffca85';
     return <div key={index} style={{display:'flex',flexDirection:'column',width:553,borderRadius:18,border:'1px solid #4b796e',background:'#102a32',padding:'18px 20px'}}>
       <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,borderBottom:'1px solid #496867',paddingBottom:12}}>
        <div style={{display:'flex',alignItems:'center',gap:10}}>{(index===0?assets?.home:assets?.away)?<img src={index===0?assets!.home:assets!.away} width={36} height={36} style={{objectFit:'contain'}}/>:null}<span style={{fontSize:side.team.length>30?21:25,fontWeight:900,color,maxWidth:330}}>{side.team}</span></div>
        <span style={{fontSize:17,fontWeight:800,color:'#e4f2ee'}}>{side.formation||'XI'}</span>
       </div>
       <div style={{display:'flex',flex:1,alignItems:'center',gap:14}}>
        <div style={{display:'flex',flexDirection:'column',justifyContent:'space-between',width:320,height:350}}>
         {side.players.map((player,i)=><div key={i} style={{display:'flex',alignItems:'center',gap:9}}>
          <span style={{display:'flex',alignItems:'center',justifyContent:'center',width:30,height:26,background:'#244750',borderRadius:5,color,fontWeight:900,fontSize:14}}>{player.number||'–'}</span>
          <span style={{fontSize:player.name.length>34?13:17,fontWeight:700,maxWidth:278,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{player.name}</span>
         </div>)}
        </div>
        <div style={{display:'flex',flexDirection:'column',width:160,gap:12}}>
         {rows?<><span style={{fontSize:13,color:'#d4ede4',fontWeight:700}}>Reported formation</span>
          <div style={{position:'relative',display:'flex',flexDirection:'column',justifyContent:'space-around',height:250,padding:'10px 7px',border:'2px solid #a6d7b9',borderRadius:8,background:'linear-gradient(150deg,#2e7653,#124d36)'}}>
           <div style={{position:'absolute',top:123,left:0,right:0,height:1,background:'#a6d7b9'}}/>
           <div style={{position:'absolute',top:100,left:53,width:48,height:48,border:'1px solid #a6d7b9',borderRadius:24}}/>
           {rows.slice().reverse().map((count,i)=><div key={i} style={{display:'flex',justifyContent:'space-around'}}>{Array.from({length:count},(_,j)=><div key={j} style={{width:17,height:17,borderRadius:9,background:color,border:'1px solid #fff'}}/>)}</div>)}
          </div><span style={{fontSize:12,color:'#bdd8cf'}}>Shape only · player positions not inferred</span></>:<span style={{fontSize:15,color:'#bdd8cf'}}>Formation not supplied</span>}
        </div>
       </div>
     </div>;
    })}
   </div>
   <div style={{display:'flex',justifyContent:'space-between',paddingTop:13,fontSize:14,color:'#b8d7d0',fontWeight:700}}><span>STARTING XI · SOURCE ORDER</span><span>factsport.com</span></div>
  </div>,{width:1200,height:630}
 );
}

function renderDailyArtwork(spec:ArtworkSpec,daily:DailyArtwork){
 const results=spec.label==='DAILY RESULTS';
 const columns=[daily.rows.slice(0,5),daily.rows.slice(5,10)].filter(rows=>rows.length);
 return new ImageResponse(
  <div style={{width:1200,height:630,display:'flex',position:'relative',flexDirection:'column',overflow:'hidden',background:'linear-gradient(135deg,#081325,#16344b 70%,#07121e)',fontFamily:'Arial,sans-serif',color:'#fff',padding:'27px 36px'}}>
   <div style={{position:'absolute',right:-350,top:-130,display:'flex',opacity:.13}}><FootballArtworkScene accent={spec.accent} ink={spec.ink} scene="scoreboard"/></div>
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',paddingBottom:16,borderBottom:'1px solid #557083'}}>
    <span style={{fontSize:22,fontWeight:900,letterSpacing:3,color:spec.accent}}>FACTSPORT</span>
    <span style={{fontSize:30,fontWeight:900}}>{spec.label}</span>
    <span style={{fontSize:17,fontWeight:800,color:'#c4ddec'}}>{daily.day} · {daily.timezone||'UTC'}</span>
   </div>
   <div style={{display:'flex',gap:20,flex:1,paddingTop:16,alignItems:'flex-start'}}>
    {columns.map((rows,col)=><div key={col} style={{display:'flex',flexDirection:'column',flex:1,gap:9}}>
     {rows.map((r,i)=><div key={i} style={{height:83,border:'1px solid #436579',borderRadius:10,display:'flex',flexDirection:'column',justifyContent:'center',background:'linear-gradient(120deg,#122b42,#0c2031)',padding:'9px 12px',gap:5}}>
      <span style={{fontSize:13,color:'#b7d2e2',fontWeight:700,overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}>{r.league}</span>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
       <span style={{fontSize:r.home.length>26?14:18,fontWeight:800,flex:1,overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}>{r.home}</span>
       <span style={{display:'flex',justifyContent:'center',background:spec.ink,border:'1px solid '+spec.accent,borderRadius:6,padding:'5px 8px',fontSize:17,fontWeight:900,color:spec.accent,minWidth:70}}>{results?(r.score||'—'):r.kickoff}</span>
       <span style={{fontSize:r.away.length>26?14:18,fontWeight:800,flex:1,textAlign:'right',overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}>{r.away}</span>
      </div>
      {results&&<span style={{alignSelf:'center',fontSize:11,color:r.score?'#c4e7d0':'#ffda88'}}>{r.detail}{r.detail==='Scheduled'?' '+r.kickoff+' '+(daily.timezone||'UTC'):''}</span>}
     </div>)}
    </div>)}
   </div>
   <div style={{display:'flex',justifyContent:'space-between',borderTop:'1px solid #557083',paddingTop:10,fontSize:14,fontWeight:700,color:'#c4ddec'}}><span>{daily.rows.length} of {daily.total} fixtures · {results?(daily.timezone==='WAT'?'Recorded status at publication; live scores may change':'Verified results only; pending if unconfirmed'):'Kickoff times in '+(daily.timezone||'UTC')}</span><span>Full matchday · factsport.com/matches</span></div>
  </div>,{width:1200,height:630}
 );
}
