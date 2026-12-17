// Syntax validation only; no proof of mailbox ownership or deliverability.
export function normalizeChatEmail(value) {
 if(typeof value!=='string')return null;
 const email=value.trim();
 if(email.length>254)return null;
 const parts=email.split('@');
 if(parts.length!==2)return null;
 const [local,domain]=parts;
 if(!local||local.length>64||!/^([A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local))return null;
 const labels=domain.split('.');
 if(labels.length<2||!labels.every(label=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))||!/[A-Za-z]/.test(labels.at(-1)))return null;
 return local+'@'+domain.toLowerCase();
}
