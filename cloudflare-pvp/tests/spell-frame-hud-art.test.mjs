import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS,CardDatabase} from '../../js/card-database.js';
import '../../js/character-database.js';
import {VisualDatabase} from '../../js/visual-database.js';
import {CardHandUI,spellCardFace} from '../../js/card-hand-ui.js';

function render(ids,previewId,{remote=false,detailsOpen=false}={}){
  const state={zones:{hand:ids,deck:[]},crystals:10};
  const regions=new Map();
  const flags=new Set();
  const ui=Object.assign(Object.create(CardHandUI.prototype),{runtime:{getCardState:()=>state,getPhase:()=> 'CARD_PHASE',getPendingCard:()=>null,canPlayCard:()=>true},
    remoteCards:remote?{phase:'CARD_PHASE',handIds:ids,deckCount:0,opponentHandCount:0,canAct:true,playableCardIds:new Set(ids)}:null,
    host:{classList:{toggle(name,on){on?flags.add(name):flags.delete(name);}}},
    regions:new Map([['details',{querySelector:()=>null}]]),mulligan:new Set(),previewId,detailsOpen,
    upgradePreviewArt(){},
    ensureRegions(){},syncRegion(name,markup){regions.set(name,markup);},
    syncHand(markup){regions.set('hand',markup);}
  });
  CardHandUI.prototype.render.call(ui);
  return {regions,flags};
}

test('all 24 illustrated spells share the retro card in battle hand, enlarged preview and collection',()=>{
  const spells=Object.values(CARDS).filter(card=>card.type==='SPELL'&&VisualDatabase.card(card.id)?.art);
  assert.ok(spells.length>=24);
  for(const spell of spells){
    for(const remote of [false,true]){
      const {regions,flags}=render([spell.id],spell.id,{remote,detailsOpen:true});
      assert.ok(flags.has('hero-preview-open'));
      for(const variant of ['hand','preview']){
        const markup=regions.get(variant);
        assert.match(markup,new RegExp('hero-card--'+variant+' hero-card--spell'));
        assert.match(markup,/class="hero-card__frame"/);
        assert.ok(markup.includes(VisualDatabase.card(spell.id).art));
        assert.doesNotMatch(markup,/class="(?:fan-art|preview-art)"/);
      }
      assert.match(regions.get('preview'),/id="openSpellCardInfo"/);
      assert.match(regions.get('preview'),/id="confirmCardUse"/);
      assert.match(regions.get('preview'),/id="cancelCardPreview"/);
      assert.match(regions.get('details'),/class="hero-info-intro">[^<]+/);
    }
    assert.match(spellCardFace(spell),/hero-card--collection hero-card--spell/);
  }
});

test('a spell without registered art keeps the readable text-card fallback',()=>{
  const id='test_unillustrated_spell';
  CARDS[id]={id,type:'SPELL',name:'A spell',description:'Its effect',cost:1};
  try{
    const {regions,flags}=render([id],id);
    assert.ok(!flags.has('hero-preview-open'));
    assert.match(regions.get('preview'),/class="preview-card-face"/);
    assert.match(regions.get('preview'),/Its effect/);
    assert.doesNotMatch(regions.get('preview'),/hero-card__frame/);
  }finally{delete CARDS[id];}
});

test('HUD selects registered unit, companion and hero card artwork at HUD tier, not magic art',()=>{
  for(const id of ['demon_succubus','imperial_mage','church_bishop','ophi_eagle','sea_tide_mage','kahn']){
    const card=CardDatabase.get(id+'_card');
    assert.equal(card.characterId,id);
    const source=VisualDatabase.card(card.id)?.art||VisualDatabase.characterCardArt(id);
    assert.ok(source,id);
    assert.equal(VisualDatabase.characterHudPortrait(id),VisualDatabase.artworkUrl(source,'hud'));
  }
  assert.equal(VisualDatabase.characterHudPortrait('thunderstorm'),null);
  assert.equal(VisualDatabase.characterHudPortrait(null),null);
  assert.equal(VisualDatabase.characterHudPortrait('unknown'),null);
});

test('framed preview starts with the exact ready hand URL only when supplied; full tier stays the upgrade',()=>{
  const documentBefore=globalThis.document,visualBefore=globalThis.VisualDatabase;
  globalThis.document={baseURI:'https://example.test/game/'};
  globalThis.VisualDatabase={...VisualDatabase,artworkUrl:(source,tier)=>source?'assets/'+tier+'.webp':source};
  try{
    const spell=CardDatabase.get('thunderstorm_card');
    const readyArt='https://example.test/game/assets/card.webp';
    const attrs=spellCardFace(spell,{variant:'preview',readyArt});
    assert.match(attrs,/src="https:\/\/example\.test\/game\/assets\/card\.webp"/);
    assert.match(attrs,/data-preview-upgrade="assets\/preview\.webp"/);
    const cold=spellCardFace(spell,{variant:'preview'});
    assert.match(cold,/src="assets\/preview\.webp"/);
    assert.doesNotMatch(cold,/data-preview-upgrade/);
    const same=spellCardFace(spell,{variant:'preview',readyArt:'https://example.test/game/assets/preview.webp'});
    assert.doesNotMatch(same,/data-preview-upgrade/);
  }finally{
    globalThis.document=documentBefore;
    globalThis.VisualDatabase=visualBefore;
  }
});
