import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync,readFileSync} from 'node:fs';
import '../../js/character-database.js';
import {CardDatabase} from '../../js/card-database.js';
import {VisualDatabase} from '../../js/visual-database.js';
import {heroCardFace,spellCardFace,CardHandUI} from '../../js/card-hand-ui.js';
const file=cardId=>VisualDatabase.characterCardScenery(CardDatabase.get(cardId));
const suffix=name=>'/'+name+'.webp';
test('canonical character-card IDs select personal scenery first, then shared factions',()=>{
  const cases={livia_card:'livia-snow-forest',seraphina_card:'seraphina-gothic-castle',
    ophi_card:'elf-forest',reina_card:'elf-forest',elf_guard_card:'elf-forest',ophi_eagle_card:'elf-forest',
    leon_card:'imperial-capital',imperial_cavalry_card:'imperial-capital',imperial_mage_card:'imperial-capital',kahn_card:'hunter-frontier',demon_succubus_card:'demon-rift'};
  for(const [id,theme] of Object.entries(cases))assert.ok(file(id)?.endsWith(suffix(theme)),id);
  for(const id of ['moon_goddess_blessing_card','thunderstorm_card','unknown'])assert.equal(file(id),null,id);
  assert.equal(VisualDatabase.characterCardScenery({id:'ophi_card',type:'CHARACTER',characterId:'livia',faction:'IMPERIAL'}),null);
  assert.ok(VisualDatabase.characterCardScenery({...CardDatabase.get('ophi_card'),faction:'IMPERIAL'}).endsWith(suffix('elf-forest')));
});
test('every theme is a shared bounded WebP rather than an embedded full-size asset',()=>{
  const themes=new Set(['livia_card','seraphina_card','ophi_card','leon_card'].map(file));
  assert.equal(themes.size,4);
  let size=0;
  for(const path of themes){
    const url=new URL('../../'+path,import.meta.url);
    const bytes=statSync(url).size;size+=bytes;
    assert.ok(bytes<=52*1024,path);
    const content=readFileSync(url);
    assert.equal(content.subarray(0,4).toString(),'RIFF');
    assert.equal(content.subarray(8,12).toString(),'WEBP');
  }
  assert.ok(size<=175*1024);
});
test('all card surfaces keep parchment and use inert scenic metadata behind the portrait; spells and missing art do not',()=>{
  for(const variant of ['hand','preview','collection','pack']){
    const markup=heroCardFace(CardDatabase.get('livia_card'),{variant});
    const scene=markup.match(/<img class="hero-card__scene"[^>]*>/)?.[0];
    assert.ok(scene?.includes('livia-snow-forest.webp'));
    assert.match(scene,/fetchpriority="low"/);
    assert.doesNotMatch(scene,/\bsrc=/);
    assert.ok(markup.indexOf('hero-card__background')<markup.indexOf('hero-card__scene'));
    assert.ok(markup.indexOf('hero-card__scene')<markup.indexOf('hero-card__figure'));
    assert.ok(markup.indexOf('hero-card__figure')<markup.indexOf('hero-card__frame'));
  }
  assert.doesNotMatch(spellCardFace(CardDatabase.get('thunderstorm_card')),/data-card-scene/);
  assert.doesNotMatch(heroCardFace(CardDatabase.get('campaign_deran_card')),/data-card-scene/);
});
test('a themed imperial unit adds scenery to its existing managed art layout',()=>{
  const id='imperial_mage_card',result=new Map();
  const ui=Object.assign(Object.create(CardHandUI.prototype),{runtime:{getCardState:()=>({zones:{hand:[id],deck:[]},crystals:10}),getPhase:()=> 'CARD_PHASE',
    getPendingCard:()=>null,canPlayCard:()=>true},
    host:{classList:{toggle(){}}},regions:new Map([['details',{querySelector:()=>null}]]),mulligan:new Set(),previewId:id,
    upgradePreviewArt(){},ensureRegions(){},syncRegion(key,markup){result.set(key,markup);},syncHand(markup){result.set('hand',markup);}
  });
  CardHandUI.prototype.render.call(ui);
  for (const variant of ['hand','preview']) {
    const markup=result.get(variant);
    assert.match(markup,new RegExp(`hero-card--${variant}`));
    const scene=markup.match(/<img class="hero-card__scene"[^>]*>/)?.[0];
    assert.ok(scene?.includes('imperial-capital.webp'));
    assert.match(scene,/fetchpriority="low"/);
    assert.doesNotMatch(scene,/\bsrc=/);
    assert.match(markup,/class="hero-card__figure" src="[^"]*imperial_mage\.png"/);
    assert.equal((markup.match(/class="hero-card__figure"/g)||[]).length,1);
    assert.equal((markup.match(/class="hero-card__frame"/g)||[]).length,1);
    assert.ok(markup.indexOf('hero-card__background')<markup.indexOf('hero-card__scene'));
    assert.ok(markup.indexOf('hero-card__scene')<markup.indexOf('hero-card__figure'));
    assert.ok(markup.indexOf('hero-card__figure')<markup.indexOf('hero-card__frame'));
    assert.doesNotMatch(markup,/class="(?:fan-art|preview-art)"/);
  }
});
