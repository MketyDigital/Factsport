import type { CSSProperties } from 'react';

// Original 2.5D vector stadium / football / tactical scene. Every pixel is
// rendered locally; no external image fetches, badges or real-player likenesses.
export function FootballArtworkScene({accent,ink,scene,idPrefix='fsart',style}: {accent:string;ink:string;scene:string;idPrefix?:string;style?:CSSProperties}) {
 const p=idPrefix.replace(/[^a-zA-Z0-9_-]/g,'');
 return <svg aria-hidden="true" width="620" height="630" viewBox="0 0 620 630" style={style}>
   <defs>
     <linearGradient id={p+'floor'} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor={ink}/><stop offset="100%" stopColor="#071324"/></linearGradient>
     <radialGradient id={p+'orb'} cx="32%" cy="25%" r="75%"><stop offset="0%" stopColor="#ffffff"/><stop offset="36%" stopColor="#e0efff"/><stop offset="78%" stopColor="#7391ad"/><stop offset="100%" stopColor="#152d4b"/></radialGradient>
     <linearGradient id={p+'beam'} x1="0%" y1="0%" x2="100%" y2="100%"><stop stopColor={accent} stopOpacity=".55"/><stop offset="100%" stopColor={accent} stopOpacity="0"/></linearGradient>
   </defs>
   <path d="M 30 0 L 620 0 L 620 630 L 140 630 Z" fill={ink} opacity=".28"/>
   <path d="M 140 0 L 510 630 L 600 630 L 245 0 Z" fill={'url(#'+p+'beam)'} opacity=".5"/>
   <path d="M 450 0 L 240 630 L 295 630 L 535 0 Z" fill={'url(#'+p+'beam)'} opacity=".35"/>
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
