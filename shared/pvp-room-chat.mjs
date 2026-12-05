// Room chat never applies gameplay actions; explicit co-op orders set an AI preference only.
export const PVP_ROOM_CHAT_VERSION = 1;
export const PVP_ROOM_CHAT_MAX_LENGTH = 160;
export const PVP_ROOM_STICKERS = Object.freeze({
  livia_charge:'我先上！',
  livia_quake:'快撤，要震地了！',
  livia_nice:'漂亮！',
  livia_lava:'又踩岩漿了…',
  livia_granny:'我阿嬤都比你厲害'
});
export function pvpRoomStickerLabel(id){
  return typeof id==='string'&&Object.hasOwn(PVP_ROOM_STICKERS,id)?PVP_ROOM_STICKERS[id]:null;
}
export function normalizePvpRoomChat(text) {
  if (typeof text !== 'string' || text.length > PVP_ROOM_CHAT_MAX_LENGTH) return null;
  return text.replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').trim() || null;
}

// Only printable, bounded machine codes may enter a system diagnostic row.
export function roomCommandErrorCode(value) {
  return typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value)
    ? value : 'MATCH_COMMAND_FAILED';
}

// Reserved syntax. Ordinary messages are not parsed as commands.
export const COOP_CHAT_ORDERS=Object.freeze({
  '跟我':'FOLLOW','守住':'HOLD','自由行動':'AUTO'
});
export function readCoopChatOrder(text){
  if(!/^\/ai(?:\s|$)/i.test(text))return undefined;
  const label=text.slice(3).trim();
  return Object.hasOwn(COOP_CHAT_ORDERS,label)?COOP_CHAT_ORDERS[label]:null;
}
