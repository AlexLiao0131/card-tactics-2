// Room chat is transport-only, never an authoritative gameplay command.
export const PVP_ROOM_CHAT_VERSION = 1;
export const PVP_ROOM_CHAT_MAX_LENGTH = 160;
export function normalizePvpRoomChat(text) {
  if (typeof text !== 'string' || text.length > PVP_ROOM_CHAT_MAX_LENGTH) return null;
  return text.replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').trim() || null;
}

// Only printable, bounded machine codes may enter a system diagnostic row.
export function roomCommandErrorCode(value) {
  return typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value)
    ? value : 'MATCH_COMMAND_FAILED';
}
