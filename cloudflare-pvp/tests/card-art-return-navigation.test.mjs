import test from 'node:test';
import assert from 'node:assert/strict';
import {CardHandUI} from '../../js/card-hand-ui.js';
import '../../js/card-database.js';
import '../../js/character-database.js';
import '../../js/visual-database.js';

test('ordinary troop hand and preview use managed images with the shared framed surface',()=>{
  const id='imperial_heavy_guard_card', regions=new Map();
  const ui=Object.assign(Object.create(CardHandUI.prototype),{runtime:{getCardState:()=>({zones:{hand:[id],deck:[]},crystals:10}),
    getPhase:()=> 'CARD_PHASE',getPendingCard:()=>null,canPlayCard:()=>true},
    host:{classList:{toggle(){}}}, regions:new Map([['details',{querySelector:()=>null}]]),
    previewId:id,mulligan:new Set(),ensureRegions(){},upgradePreviewArt(){},
    syncRegion(k,v){regions.set(k,v)},syncHand(v){regions.set('hand',v)}});
  CardHandUI.prototype.render.call(ui);
  for (const variant of ['hand','preview']) {
    const markup=regions.get(variant);
    assert.match(markup,new RegExp(`hero-card--${variant}`));
    assert.match(markup,/class="hero-card__figure" src="[^"]*imperial_heavy_guard\.png"/);
    assert.equal((markup.match(/class="hero-card__figure"/g)||[]).length,1);
    assert.equal((markup.match(/class="hero-card__frame"/g)||[]).length,1);
    assert.ok(markup.indexOf('hero-card__background')<markup.indexOf('hero-card__figure'));
    assert.ok(markup.indexOf('hero-card__figure')<markup.indexOf('hero-card__frame'));
    assert.doesNotMatch(markup,/class="(?:fan-art|preview-art)"/);
  }
  assert.doesNotMatch(regions.get('hand'),/background-image:url/);
  assert.doesNotMatch(regions.get('preview'),/hero-info-overlay/);
});
