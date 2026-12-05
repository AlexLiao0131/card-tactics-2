// Public aggregate buckets, not a player, session or match identity.
export const SOLO_USAGE_MODES=Object.freeze({
  SOLO_CAMPAIGN:'單機｜劇情',SOLO_AI:'單機｜內建 AI',SOLO_GEMINI:'單機｜Gemini',SOLO_VOLCANO:'單機｜火山混戰'
});
export const SOLO_USAGE_MAX_CHARACTERS=64;
export const SOLO_USAGE_QUANTUM_SECONDS=15;
export const SOLO_USAGE_MAX_SECONDS=120;
export const SOLO_USAGE_PATH='/v1/analytics/solo';
