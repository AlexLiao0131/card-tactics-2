// Reference stage previews keep their own weapon cue. Battle-only reactions
// retain the last visibly sampled grip instead of hiding or inventing gear.
const retainedReactions=new Set(['Dodge','Hurt','Death']);
export function referenceWeapon(motion,authoredWeapon,previous,battle){
 return battle&&authoredWeapon==='none'&&retainedReactions.has(motion)?previous:authoredWeapon;
}
