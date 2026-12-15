import test from 'node:test';
import assert from 'node:assert/strict';
import {resourceAppearance,RESOURCE_PROFILES} from '../../js/resource-profile-database.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {UnitHudOverlay} from '../../js/unit-hud-overlay.js';
import {heroCardFace} from '../../js/card-hand-ui.js';
import '../../js/skill-database.js';
const unit=(key)=>({id:'u',alive:true,team:'P',name:'測試',character:{id:'test',resourceRules:{mana:true,[key]:{label:key,max:100,initial:75}},attributes:{int:10,wil:10}},resources:{},hp:100,maxHp:100});
test('Sanity color survives live shared runtime snapshot, without writing presentation metadata into gameplay state',()=>{
  const u=unit('sanity');UnitRuntimeEngine.syncResources(u,{initialize:true});
  const before=JSON.stringify(u.resources);
  assert.equal(UnitRuntimeEngine.resourceSnapshot(u).sanity.color,'#8D5BD6');
  assert.equal(JSON.stringify(u.resources),before);
  UnitRuntimeEngine.changeResource(u,'sanity',-25);
  assert.equal(UnitRuntimeEngine.resourceSnapshot(u).sanity.value,50);
  assert.equal(UnitRuntimeEngine.resourceSnapshot(u).sanity.color,'#8D5BD6');
});
function element(){return {dataset:{},children:[],style:{setProperty(k,v){this[k]=v}},classList:{toggle(){}},replaceChildren(){this.children=[]},append(...nodes){this.children.push(...nodes)},appendChild(n){this.children.push(n)},setAttribute(){},removeAttribute(){}};}
test('actual HUD update uses canonical color even for legacy PvP payload without color; unknown stays neutral',()=>{
  const prior=globalThis.document;globalThis.document={createElement:element,baseURI:'https://example.test/'};
  try{
    const hud=Object.fromEntries(['name','hp','fill','manaRow','manaTrack','mana','manaFill','resourceBox','equipment','statuses','statusSection','node','image','fallback'].map(k=>[k,element()]));
    const u={id:'legacy',team:'E',name:'測試',hp:100,maxHp:100,resources:{sanity:{value:75,max:100,label:'Sanity'},rage:{value:20,max:100,color:'#8D5BD6'},unknown:{value:10,max:100},reputation:{value:10,max:100},duality:{value:50,max:100}}};
    UnitHudOverlay.prototype.updateContent.call({},hud,u);
    const byKey=Object.fromEntries(hud.resourceBox.children.map(n=>[n.dataset.resource,n]));
    for(const key of Object.keys(u.resources))assert.equal(byKey[key].style['--resource-color'],resourceAppearance(key).color);
    assert.equal(byKey.sanity.style['--resource-color'],'#8D5BD6');
    assert.equal(byKey.rage.style['--resource-color'],'#C53838');
    assert.equal(byKey.duality.style['--resource-track-color'],'#2459DF');
    assert.equal(byKey.reputation.children[1].children[0].style.boxShadow,'0 0 7px #EC4899');
  }finally{globalThis.document=prior;}
});
test('shared HUD renders one faceted duality crystal at the true fill while keeping the value legible',()=>{
  const prior=globalThis.document;globalThis.document={createElement:element,baseURI:'https://example.test/'};
  try{
    const hud=Object.fromEntries(['name','hp','fill','manaRow','manaTrack','mana','manaFill','resourceBox','equipment','statuses','statusSection','node','image','fallback'].map(k=>[k,element()]));
    for(const [value,max,level,width] of [[50,100,'mixed','50%'],[0,100,'blue','0%'],[100,100,'purple','100%'],[1,4,'mixed','25%']]){
      const u={...unit('duality'),resources:{duality:{value,max,label:'雙極'}}};
      const before=JSON.stringify(u);
      UnitHudOverlay.prototype.updateContent.call({},hud,u);
      const [crystal]=hud.resourceBox.children;
      const [label,track]=crystal.children;
      const [liquid]=track.children;
      assert.equal(crystal.dataset.dualityLevel,level);
      assert.equal(label.textContent,`水晶掛墜 ${value}/${max}`);
      assert.equal(liquid.className,'unit-hud-duality-liquid');
      assert.equal(track.children.length,1);
      assert.equal(liquid.children[0].style.width,width);
      assert.equal(JSON.stringify(u),before);
    }
  }finally{globalThis.document=prior;}
});
test('hero card faces show only artwork, name and cost; details retain official resource values and colors',()=>{
  const old=globalThis.CHARACTERS;globalThis.CHARACTERS={test:{id:'test',name:'測試',combat:{hp:100},skills:[],passives:[],resourceRules:{sanity:{label:'Sanity',max:100,initial:100},faith:{label:'信仰',max:100,initial:50}}}};
  try{
    const card={id:'test_card',characterId:'test',name:'測試',type:'CHARACTER',unitType:'HERO',cost:1,card:'assets/images/cards/heroes/test-fixture.png'};
    for(const variant of ['hand','preview','collection','pack']){
      const face=heroCardFace(card,{variant});
      assert.deepEqual([...face.matchAll(/class="(hero-card__[a-z]+)"/g)].map(match=>match[1]),
        ['hero-card__background','hero-card__art','hero-card__missing','hero-card__figure','hero-card__frame','hero-card__cost','hero-card__name']);
      assert.match(face,/src="assets\/images\/cards\/heroes\/test-fixture\.png"/);
      assert.match(face,/hero-card__cost[^>]*>1<\/span>/);
      assert.match(face,/hero-card__name[^>]*>測試<\/span>/);
      assert.doesNotMatch(face,/data-resource=|--resource-card-color|Sanity|信仰|\bHP\b|\bMP\b/);
    }
    const fallback=heroCardFace({...card,card:undefined});
    assert.match(fallback,/hero-card--missing-art/);
    assert.match(fallback,/hero-card__missing/);
    assert.doesNotMatch(fallback,/hero-card__figure|<img\b/);
    const detail=globalThis.CardTacticsHeroCard.detail(card);
    assert.match(detail,/data-resource="sanity" style="--resource-card-color:#8D5BD6"><span>Sanity<\/span><strong>100\/100<\/strong>/);
    assert.match(detail,/data-resource="faith" style="--resource-card-color:#B78318"><span>信仰<\/span><strong>50\/100<\/strong>/);
    assert.match(detail,/<span>HP<\/span><strong>100<\/strong>/);
  }finally{globalThis.CHARACTERS=old;}
});
