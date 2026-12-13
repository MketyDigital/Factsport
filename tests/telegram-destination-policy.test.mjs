import test from 'node:test';
import assert from 'node:assert/strict';
import {telegramDestinationSettings,telegramRoutingConflict} from '../lib/media/telegram-destination-policy.mjs';
const row=(key,id)=>({channel_key:key,provider:'telegram',is_enabled:true,settings:{chat_ids:[id]}});
test('independent Telegram slots accept one negative numeric chat ID only',()=>{
 assert.deepEqual(telegramDestinationSettings('tg_public_1','-1001234567890'),{chat_ids:['-1001234567890']});
 for(const invalid of ['@channelname','12345','-1001,-1002','-00123'])assert.equal(telegramDestinationSettings('tg_public_1',invalid),null);
 assert.equal(telegramDestinationSettings('tg_general','@channelname,@CHANNELNAME'),null);
 assert.deepEqual(telegramDestinationSettings('tg_general','@channelname,-100123'),{chat_ids:['@channelname','-100123']});
});
test('independent routes cannot overlap or coexist with legacy group mode',()=>{
 const settings={chat_ids:['-1001']};
 assert.equal(telegramRoutingConflict('tg_public_1',settings,true,[row('tg_public_2','-1001')]),true);
 assert.equal(telegramRoutingConflict('tg_public_1',settings,true,[row('tg_public_2','-1002')]),false);
 assert.equal(telegramRoutingConflict('tg_public_1',settings,true,[row('tg_general','@aliasname')]),true);
 assert.equal(telegramRoutingConflict('tg_general',settings,true,[row('tg_public_2','-1002')]),true);
 assert.equal(telegramRoutingConflict('tg_public_1',settings,false,[row('tg_general','@aliasname')]),false);
});
