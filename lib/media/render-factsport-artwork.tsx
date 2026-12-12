import { ImageResponse } from 'next/og';
import { FootballArtworkScene } from '@/app/components/FootballArtworkScene';
type ArtworkSpec={label:string;accent:string;ink:string;scene:string;title:string;lines:string[];category:string;altText:string};
export function renderFactsportArtwork(spec:ArtworkSpec){
 return new ImageResponse(
  <div style={{width:1200,height:630,display:'flex',position:'relative',overflow:'hidden',background:'linear-gradient(135deg,#050e20 0%,#10243e 65%,#091322 100%)',fontFamily:'Arial,sans-serif',color:'#fff'}}>
    <div style={{position:'absolute',right:0,top:0,display:'flex'}}><FootballArtworkScene accent={spec.accent} ink={spec.ink} scene={spec.scene}/></div>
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
      <div style={{display:'flex',gap:20,borderTop:'1px solid #47647e',paddingTop:16,fontSize:15,fontWeight:700,color:'#d4e4f4'}}><span>ORIGINAL EDITORIAL ILLUSTRATION</span><span>factsport.com</span></div>
    </div>
  </div>,
  {width:1200,height:630}
 );
}
