import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mechanics as L,control,state} from './shared-mechanics-fixture.mjs';

const grid=()=>({tiles:Array.from({length:25},(_,i)=>({x:i%5,y:Math.floor(i/5),terrain:'PLAIN',elevation:0}))});

test('a distortion cast in round 5 remains through two COMPLETE later rounds',()=>{
  const map=grid();
  const count=L.createDistortion(map,'P',[{x:2,y:2}],5);
  assert.equal(count,1);
  assert.equal(map.spatialDistortions[0].fromRound,5);
  assert.equal(map.spatialDistortions[0].expireRound,8);
  for(const round of [5,6,7]){
    L.onRoundStart({map,units:[],round,random:()=>.99});
    assert.equal(map.spatialDistortions.length,1,`round ${round} retains the field`);
  }
  L.onRoundStart({map,units:[],round:8,random:()=>.99});
  assert.equal(map.spatialDistortions.length,0,'expires at start of round 8');
});

test('the spatial distortion round boundary is exclusive and shared by contact tests',()=>{
  const map=grid();
  L.createDistortion(map,'P',[{x:2,y:2}],5);
  const enemy=()=>({id:'enemy',alive:true,team:'E',character:{id:'enemy'},x:2,y:2});
  const friend=()=>({id:'friend',alive:true,team:'P',character:{id:'friend'},x:2,y:2});
  globalThis.TacticalEngine={
    tile:(world,x,y)=>world.tiles.find(t=>t.x===x&&t.y===y)||null,
    canOccupyTerrain:()=>true,isBlockedByObject:()=>false,canTraverseElevation:()=>true
  };
  // At round N+2 the field still redirects a legally landing enemy.
  const e=enemy();
  assert.equal(L.onEnterTile(map,[],e,7,{random:()=>0}).distorted,true);
  assert.notDeepEqual([e.x,e.y],[2,2]);
  assert.equal(L.onEnterTile(map,[],friend(),7,{random:()=>0}).distorted,false);
  assert.equal(map.spatialDistortions[0].expireRound>7,true);
  // At round N+3 the same entry no longer has a field to trigger.
  assert.equal(L.onEnterTile(map,[],enemy(),8,{random:()=>0}).distorted,false);
});

test("the duality crystal preserves the formal colors and limits the blend to intermediate values",()=>{
  const css=fs.readFileSync(new URL('../../css/unit-hud.css',import.meta.url),'utf8');
  const liquid=css.match(/\.unit-hud-duality-liquid \{([^}]+)\}/)?.[1]||'';
  const fill=css.match(/\[data-resource="duality"\] \.unit-hud-fill \{([^}]+)\}/)?.[1]||'';
  const meniscus=css.match(/\[data-duality-level="mixed"\] \.unit-hud-fill::before \{([^}]+)\}/)?.[1]||'';
  assert.match(liquid,/background:var\(--resource-track-color,#2459df\)/);
  assert.match(fill,/background:var\(--resource-color,#8429c8\)/);
  assert.match(fill,/inset:0 0 0 auto/);
  assert.match(meniscus,/width:min\(12px,100%\)/);
  assert.doesNotMatch(css.slice(css.indexOf('/* One faceted crystal')), /animation:|transition:|backdrop-filter:/);
});
