// Reviewed exact senior-club crest sources for provider coverage gaps.
// Sources inspected 2026-12-16. No generic external URL proxy or guessed IDs.
// These HTTPS raster URLs are rendered directly by the existing teamCrestUrl.
import {sameTeamIdentity} from './factsport-team-identity.mjs';
const CLUBS=Object.freeze([
 {name:'Reus FC Reddis',url:'https://reusfcreddis.com/wp-content/uploads/2025/09/escudo-reus-fc-reddis-150x150.webp',source:'https://reusfcreddis.com/'},
 {name:'Sant Andreu',url:'https://www.futbol-regional.es/media/historico/escudos/12282.png',source:'https://www.futbol-regional.es/sociedad.php?jer=B&sec=j&soc=18497'},
 {name:'Arosa',url:'https://futbol-regional.es/media/historico/escudos/34366.png',source:'https://futbol-regional.es/sociedad.php?jer=A&soc=10096'},
 {name:'CE Europa',url:'https://www.futbol-regional.es/media/historico/escudos/33351.png',source:'https://www.futbol-regional.es/sociedad.php?jer=A&soc=10023'},
 {name:'Zamora CF',url:'https://www.zamoracf.es/wp-content/uploads/2017/10/cropped-ESCUDO-ZAMORA-CF-1.png',source:'https://www.zamoracf.es/historia-del-club/'},
 {name:'Antequera CF',url:'https://antequeraclubdefutbol.com/wp-content/uploads/2024/08/logo-antequera-cf.png',source:'https://antequeraclubdefutbol.com/'},
 {name:'Real Ávila',url:'https://www.futbol-regional.es/media/historico/escudos/34406.png',source:'https://www.futbol-regional.es/sociedad.php?jer=B&soc=11527'}
]);
export function reviewedCupCrestUrl(value){
 return typeof value==='string'&&CLUBS.some(c=>c.url===value)?value:null;
}
export function reviewedCupCrest(fixture,side){
 if(fixture?.league!=='Copa del Rey'||!['home','away'].includes(side))return null;
 const matches=CLUBS.filter(c=>sameTeamIdentity(fixture[side+'_team'],c.name));
 return matches.length===1?matches[0].url:null;
}
export function withReviewedCupCrests(fixture,evidence){
 if(!evidence)return null; // Require exact linked-event identity first.
 return Object.fromEntries(['home','away'].map(side=>[side,[...new Set([...evidence[side],reviewedCupCrest(fixture,side)].filter(Boolean))]]));
}
