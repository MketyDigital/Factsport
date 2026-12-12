// Bounded GIF89a encoder with a fixed RGB332 palette. Literal LZW codes are
// reset before the code width grows; no external codec or unbounded dictionary.
// Motion affects only the illustration region, not the headline or score.
export const MOTION_WIDTH=600, MOTION_HEIGHT=315, MOTION_FRAMES=6;
export function encodeArtworkMotion(rgba,width=MOTION_WIDTH,height=MOTION_HEIGHT){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>MOTION_WIDTH||height>MOTION_HEIGHT||
    !(rgba instanceof Uint8Array)||rgba.length!==width*height*4)throw Error('invalid_motion_pixels');
 const out=[];
 const word=n=>out.push(n&255,(n>>8)&255);
 const ascii=s=>{for(const c of s)out.push(c.charCodeAt(0));};
 ascii('GIF89a');word(width);word(height);out.push(0xf7,0,0);
 for(let i=0;i<256;i++)out.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),Math.round((i&3)*255/3));
 out.push(0x21,0xff,11);ascii('NETSCAPE2.0');out.push(3,1,0,0,0);
 const phases=[0,0.4,0.8,1,0.65,0.25];
 for(const phase of phases){
  out.push(0x21,0xf9,4,4);word(28);out.push(0,0);
  out.push(0x2c);word(0);word(0);word(width);word(height);out.push(0,8);
  let bits=0,used=0,block=[];
  const flush=()=>{if(block.length){out.push(block.length,...block);block=[];}};
  const emit=byte=>{block.push(byte);if(block.length===255)flush();};
  const code=n=>{bits|=n<<used;used+=9;while(used>=8){emit(bits&255);bits>>>=8;used-=8;}};
  for(let i=0;i<width*height;i++){
   if(i%200===0)code(256);
   const x=(i%width)/width,y=Math.floor(i/width)/height;
   const mask=Math.max(0,(x-.61)/.39);
   const light=Math.max(0,1-Math.abs(y-(.23+phase*.51))/.28)*mask*18;
   const j=i*4,alpha=rgba[j+3]/255;
   const r=Math.min(255,rgba[j]*alpha+light*.5),g=Math.min(255,rgba[j+1]*alpha+light*.9),b=Math.min(255,rgba[j+2]*alpha+light);
   code(((Math.round(r*7/255)&7)<<5)|((Math.round(g*7/255)&7)<<2)|(Math.round(b*3/255)&3));
  }
  code(257);if(used)emit(bits&255);flush();out.push(0);
 }
 out.push(0x3b);
 return Uint8Array.from(out);
}
