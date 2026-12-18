import {ophiBackpiece} from './baked-backpiece.mjs';
import {LOADOUTS} from './loadout-database.js';
import {VISUALS} from './visual-database.js';
import {createReferenceLivia} from './lab/reference-model.js';
export function getOphiProfile(){
 const kit=LOADOUTS.ophi_default,visual=VISUALS.characters.ophi_default.battle;
 if(kit.characterId!=='ophi'||kit.armorId!=='elf_light_armor'||kit.weaponIds.elven_bow!=='ophi_elven_bow'||Object.keys(kit.weaponIds).length!==1||kit.equipmentIds.length||!visual.figure.longHair||visual.figure.braid||visual.figure.sideSword||!visual.figure.quiver||!visual.figure.bow||!visual.figure.pointedEars)throw Error('Ophi authoritative data changed: recheck preview choices');
 return {kit,visual};
}
export async function createOphi(scene,_progress,{hidden=false,rigidBattleCape=false}={}){
 const {kit,visual}=getOphiProfile();
 return createReferenceLivia(scene,undefined,{hidden,bakedBackpiece:rigidBattleCape?ophiBackpiece():null,rangerProfile:{character:'ophi',figure:visual.figure,kit}});
}
