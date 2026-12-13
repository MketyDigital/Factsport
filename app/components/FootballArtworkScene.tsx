import type { CSSProperties } from 'react';

// Original 2.5D vector stadium / football / tactical scene. Every pixel is
// rendered locally; no external image fetches, badges or real-player likenesses.
export function FootballArtworkScene({accent,ink,scene,variant,idPrefix='fsart',style}: {accent:string;ink:string;scene:string;variant?:string;idPrefix?:string;style?:CSSProperties}) {
 const p=idPrefix.replace(/[^a-zA-Z0-9_-]/g,'');
 const goalScene=variant==='goal'||variant==='penalty';
 const transferScene=variant==='transfer';
 const liveScene=variant==='live'||variant==='kickoff';
 return <svg aria-hidden="true" width="620" height="630" viewBox="0 0 620 630" style={style}>
   <defs>
     <linearGradient id={p+'floor'} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor={ink}/><stop offset="100%" stopColor="#071324"/></linearGradient>
     <radialGradient id={p+'orb'} cx="32%" cy="25%" r="75%"><stop offset="0%" stopColor="#ffffff"/><stop offset="36%" stopColor="#e0efff"/><stop offset="78%" stopColor="#7391ad"/><stop offset="100%" stopColor="#152d4b"/></radialGradient>
     <linearGradient id={p+'beam'} x1="0%" y1="0%" x2="100%" y2="100%"><stop stopColor={accent} stopOpacity=".55"/><stop offset="100%" stopColor={accent} stopOpacity="0"/></linearGradient>
   </defs>
   <path d="M 30 0 L 620 0 L 620 630 L 140 630 Z" fill={ink} opacity=".28"/>
   <path d="M 140 0 L 510 630 L 600 630 L 245 0 Z" fill={'url(#'+p+'beam)'} opacity=".5"/>
   <path d="M 450 0 L 240 630 L 295 630 L 535 0 Z" fill={'url(#'+p+'beam)'} opacity=".35"/>
   {/* Perspective stadium tiers and floodlights: original geometric illustration. */}
   <g fill="none" stroke={accent}>
     {[0,1,2,3].map(i=><path key={i} d={`M ${95+i*13} ${166+i*27} Q 355 ${18+i*39} 620 ${152+i*27}`} strokeOpacity={.13+i*.035} strokeWidth={10-i}/>)}
     <path d="M 115 171 L 115 88 L 182 65 L 182 148 M 516 135 L 516 63 L 584 83 L 584 162" strokeOpacity=".4" strokeWidth="3"/>
   </g>
   <g fill="#e1f4ff" opacity=".82">{[0,1,2,3].map(i=><g key={i}><rect x={119+i*15} y={87-i*4} width="10" height="8" rx="2"/><rect x={521+i*15} y={66+i*4} width="10" height="8" rx="2"/></g>)}</g>
   {liveScene&&<g fill="none" stroke={accent} strokeOpacity=".5" strokeWidth="2"><path d="M 440 98 L 464 112 L 440 126 M 468 98 L 492 112 L 468 126 M 496 98 L 520 112 L 496 126"/><circle cx="548" cy="112" r="7" fill={accent}/><circle cx="548" cy="112" r="15"/></g>}
   <ellipse cx="353" cy="340" rx="260" ry="186" fill="none" stroke={accent} strokeOpacity=".24" strokeWidth="3" transform="rotate(-14 353 340)"/>
   <ellipse cx="353" cy="340" rx="280" ry="206" fill="none" stroke="#c9e7ff" strokeOpacity=".12" strokeWidth="2" transform="rotate(-14 353 340)"/>
   <path d="M 100 475 L 420 373 L 609 482 L 286 608 Z" fill="#071223"/>
   <path d="M 100 455 L 420 353 L 609 462 L 286 588 Z" fill={'url(#'+p+'floor)'} stroke={accent} strokeWidth="3"/>
   <path d="M 100 455 L 100 475 L 286 608 L 286 588 Z M 286 588 L 609 462 L 609 482 L 286 608 Z" fill="#091e32" stroke={accent} strokeOpacity=".4"/>
   <g fill="none" stroke="#dbfff5" strokeOpacity=".65" strokeWidth="2">
     <path d="M 134 454 L 416 366 L 574 462 L 286 574 Z M 211 510 L 494 416"/>
     <ellipse cx="353" cy="467" rx="56" ry="24" transform="rotate(-18 353 467)"/>
     <path d="M 178 440 L 224 477 L 174 494 M 530 440 L 479 460 L 521 493"/>
   </g>
   {scene==='tactics'?<g>
     <path d="M 185 214 L 500 136 L 561 350 L 238 432 Z" fill="#0b2934" stroke={accent} strokeWidth="3"/>
     <path d="M 207 229 L 483 160 L 534 334 L 252 405 Z M 345 196 L 393 370" fill="none" stroke="#b9fff2" strokeWidth="2"/>
     <path d="M 253 296 L 325 250 L 430 275 L 471 215 M 295 350 L 389 320 L 470 360" fill="none" stroke={accent} strokeWidth="3" strokeDasharray="8 7"/>
     {[ [253,296],[325,250],[430,275],[471,215],[295,350],[389,320],[470,360] ].map(([x,y],i)=><circle key={i} cx={x} cy={y} r="12" fill={i%2===0?accent:'#e8efff'} stroke="#0a2435" strokeWidth="3"/>)}
   </g>:scene==='scoreboard'?<g>
     <path d="M 156 218 L 474 137 L 515 223 L 195 311 Z" fill="#1a314c" stroke={accent} strokeWidth="3"/>
     <path d="M 186 323 L 505 242 L 542 329 L 223 416 Z" fill="#132a45" stroke={accent} strokeWidth="3"/>
     <path d="M 217 429 L 542 349 L 580 437 L 254 516 Z" fill="#10233e" stroke={accent} strokeWidth="3"/>
     {[0,1,2].map(i=><g key={i} transform={'translate('+i*30+' '+i*105+')'}><path d="M 210 246 L 394 200" stroke={accent} strokeWidth="8" strokeLinecap="round"/><path d="M 229 265 L 353 233" stroke="#c5d7ee" strokeOpacity=".6" strokeWidth="5" strokeLinecap="round"/><circle cx="451" cy="199" r="15" fill={accent}/></g>)}
   </g>:<g>
     {goalScene&&<g fill="none">
       <path d="M 248 174 L 523 105 L 583 153 L 583 350 L 310 430 L 248 376 Z" fill="#0a2637" fillOpacity=".68" stroke={accent} strokeOpacity=".5" strokeWidth="2"/>
       <path d="M 248 174 L 523 105 L 523 306 L 248 376 Z M 523 105 L 583 153 L 583 350 L 523 306" stroke="#e8f6ff" strokeWidth="5" strokeLinejoin="round"/>
       {[1,2,3,4,5,6].map(i=><g key={i} stroke="#d5edff" strokeOpacity=".32" strokeWidth="1.5"><path d={`M ${248+i*39} ${174-i*9.8} L ${248+i*39} ${376-i*10}`}/><path d={`M 248 ${174+i*28} L 523 ${105+i*28} L 583 ${153+i*28}`}/></g>)}
       {variant==='penalty'?<ellipse cx="355" cy="480" rx="37" ry="11" stroke={accent} strokeWidth="3" strokeDasharray="6 5"/>:<path d="M 176 390 Q 235 251 344 252 M 189 412 Q 250 285 344 272" stroke={accent} strokeOpacity=".8" strokeWidth="5" strokeLinecap="round"/>}
     </g>}
     {transferScene&&<g>
       <path d="M 162 154 L 325 117 L 355 218 L 192 255 Z M 416 312 L 579 275 L 609 376 L 446 413 Z" fill="#112d46" stroke={accent} strokeWidth="2"/>
       <path d="M 177 185 L 286 161 M 278 143 L 304 157 L 287 181 M 575 340 L 468 365 M 476 342 L 450 369 L 482 380" fill="none" stroke={accent} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
     </g>}
     <ellipse cx="358" cy="452" rx="113" ry="25" fill="#000b1a" opacity=".7"/>
     <circle cx="357" cy="277" r="126" fill={'url(#'+p+'orb)'} stroke="#ebf7ff" strokeWidth="2"/>
     <path d="M 357 228 L 405 263 L 387 319 L 327 319 L 309 263 Z" fill="#173552" stroke="#36536c" strokeWidth="2"/>
     <path d="M 357 228 L 339 161 M 405 263 L 474 233 M 387 319 L 432 374 M 327 319 L 280 374 M 309 263 L 245 235" fill="none" stroke="#34516b" strokeWidth="4"/>
     <path d="M 339 161 L 392 156 L 419 183 L 357 228 Z M 474 233 L 482 291 L 451 329 L 405 263 Z M 432 374 L 384 401 L 347 381 L 387 319 Z M 280 374 L 235 320 L 230 274 L 309 263 L 327 319 Z" fill="#24425d" opacity=".85"/>
     <path d="M 250 184 Q 338 118 418 173" stroke="#fff" strokeWidth="7" strokeOpacity=".65" fill="none" strokeLinecap="round"/>
   </g>}
   {[0,1,2,3,4,5].map(i=><circle key={i} cx={100+i*91} cy={65+(i%2)*35} r="4" fill={accent} opacity=".8"/>)}
 </svg>;
}
