// Explicit JSON text transport avoids PostgreSQL array OID/type-discovery
// differences. Reject unknown or malformed roles rather than substring matching.
const KNOWN_ROLES = new Set(['writer','editor','publisher','social_manager','media_admin']);

/** @param {unknown} value @returns {string[]|null} */
export function decodeMediaRoles(value) {
  if(typeof value!=='string')return null;
  try{
    const roles=JSON.parse(value);
    if(!Array.isArray(roles)||roles.length>KNOWN_ROLES.size||
       roles.some(role=>typeof role!=='string'||!KNOWN_ROLES.has(role))||
       new Set(roles).size!==roles.length)return null;
    return roles;
  }catch{return null;}
}

/** @param {string[]} roles */
export function canReleaseEditorial(roles) {
  return Array.isArray(roles)&&roles.some(role=>['editor','publisher','media_admin'].includes(role));
}
