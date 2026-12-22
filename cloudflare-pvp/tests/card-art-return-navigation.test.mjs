import test from 'node:test';
import assert from 'node:assert/strict';
import {CardHandUI} from '../../js/card-hand-ui.js';
import '../../js/card-database.js';
import '../../js/character-database.js';
import '../../js/visual-database.js';

test('ordinary troop hand and preview use managed images with the existing gradient wrappers',()=>{
  const id='imperial_heavy_guard_card', regions=new Map();
  const ui=Object.assign(Object.create(CardHandUI.prototype),{runtime:{getCardState:()=>({zones:{hand:[id],deck:[]},crystals:10}),
    getPhase:()=> 'CARD_PHASE',getPendingCard:()=>null,canPlayCard:()=>true},
    host:{classList:{toggle(){}}}, regions:new Map([['details',{querySelector:()=>null}]]),
    previewId:id,mulligan:new Set(),ensureRegions(){},upgradePreviewArt(){},
    syncRegion(k,v){regions.set(k,v)},syncHand(v){regions.set('hand',v)}});
  CardHandUI.prototype.render.call(ui);
  assert.match(regions.get('hand'),/class="fan-art"><img class="battle-card-art-image" src="[^"]*imperial_heavy_guard\.png"/);
  assert.match(regions.get('preview'),/class="preview-art"><img class="battle-card-art-image" src="[^"]*imperial_heavy_guard\.png"/);
  assert.doesNotMatch(regions.get('hand'),/background-image:url/);
  assert.doesNotMatch(regions.get('preview'),/hero-info-overlay/);
});
