// Independent slots prevent partial Telegram fan-out from coupling unrelated
// destinations. The legacy general group remains available as an exclusive mode.
export const independentTelegramKey=key=>typeof key==='string'&&/^tg_public_[1-5]$/.test(key);
export function telegramDestinationSettings(key,raw){
 const ids=typeof raw==='string'?raw.split(',').map(x=>x.trim()).filter(Boolean):[];
 if(ids.length>5||new Set(ids.map(x=>x.toLowerCase())).size!==ids.length||ids.some(x=>!/^(?:-?\d{1,20}|@[A-Za-z0-9_]{5,32})$/.test(x)))return null;
 if(independentTelegramKey(key)&&(ids.length>1||ids.some(x=>!/^-[1-9]\d{1,19}$/.test(x))))return null;
 return ids.length?{chat_ids:ids}:{};
}
export function telegramRoutingConflict(key,settings,enabled,others){
 if(!enabled)return false;
 const ids=settings?.chat_ids;
 if(!Array.isArray(ids)||!ids.length)return true;
 for(const row of others){
  if(row.channel_key===key||row.provider!=='telegram'||row.is_enabled!==true)continue;
  // Numeric and username aliases may refer to the same Telegram group.
  // Never enable legacy group and independent slots simultaneously.
  if(independentTelegramKey(key)!==independentTelegramKey(row.channel_key))return true;
  if(!Array.isArray(row.settings?.chat_ids)||row.settings.chat_ids.some(x=>ids.some(y=>String(x).toLowerCase()===String(y).toLowerCase())))return true;
 }
 return false;
}
