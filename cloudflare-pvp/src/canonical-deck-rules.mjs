/**
 * PvP deck intake uses the EXACT existing browser card database and deck rules.
 * Wrangler bundles these files from the repository root during deployment;
 * there is no second copy in cloudflare-pvp or shared/.
 *
 * Do not import browser UI or the tactical-game runtime into Workers.
 */
import { CARDS, CardDatabase } from '../../js/card-database.js';
import { DeckEngine } from '../../js/deck-engine.js';

export function validateOfficialDeck(rawCards) {
  // Network input safety only: do not permit inherited object keys such as
  // '__proto__' to be treated as real cards by a plain-object database lookup.
  const invalid=(reason,details={})=>({valid:false,error:'INVALID_DECK',reason,...details});
  if(!Array.isArray(rawCards)||rawCards.length!==DeckEngine.BATTLE_DECK_SIZE)return invalid('DECK_SIZE',{required:DeckEngine.BATTLE_DECK_SIZE});
  for(let index=0;index<rawCards.length;index++){
    const id=rawCards[index];
    if(typeof id!=='string'||!id.length||id.length>100)return invalid('BAD_CARD_ID',{index});
    if(!Object.hasOwn(CARDS,id))return invalid('UNKNOWN_CARD',{index,cardId:id});
    if(!CardDatabase.canPersist(CardDatabase.get(id)))return invalid('CARD_NOT_COLLECTIBLE',{index,cardId:id});
  }
  const result = DeckEngine.validate(rawCards);
  if (!result.valid) return invalid('DUPLICATE_OR_INVALID_CARD');
  return {valid:true, cards:result.deck};
}
