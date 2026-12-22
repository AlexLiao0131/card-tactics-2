import test from 'node:test';
import assert from 'node:assert/strict';
import {UnitHudOverlay} from '../../js/unit-hud-overlay.js';

test('HUD only requests art for the shown inspector and reuses the decoded portrait',()=>{
  const original=globalThis.document;
  globalThis.document={baseURI:'https://example.test/game/'};
  try{
    function entry(portraitPath){
      return {portraitPath,node:{},writes:[],image:{set src(url){cursor.writes.push(url);}}};
    }
    let cursor;
    const first=entry('assets/first.webp'),second=entry('assets/second.webp');
    const ui=Object.assign(Object.create(UnitHudOverlay.prototype),{
      nodes:new Map([['a',first],['b',second]]),inspectorUnitId:null,loadIcons(){},
    });
    ui.applyVisibility();
    assert.equal(first.node.hidden,true);
    assert.deepEqual(first.writes,[]);
    ui.inspectorUnitId='a';cursor=first;
    ui.applyVisibility();ui.applyVisibility();
    assert.equal(first.node.hidden,false);
    assert.deepEqual(first.writes,['https://example.test/game/assets/first.webp']);
    assert.deepEqual(second.writes,[]);
    ui.inspectorUnitId='b';cursor=second;ui.applyVisibility();
    assert.equal(first.node.hidden,true);
    assert.deepEqual(second.writes,['https://example.test/game/assets/second.webp']);
  }finally{globalThis.document=original;}
});

test('reopening permits one retry after a terminal portrait failure, never on a frame',()=>{
  const original=globalThis.document;
  globalThis.document={baseURI:'https://example.test/game/'};
  try{
    let writes=0;
    const unit={id:'target'};
    const hud={node:{style:{removeProperty(){}}},image:{removeAttribute(){},set src(value){writes++;}},
      portraitPath:'assets/same.webp',portraitAttempts:0};
    const ui=Object.assign(Object.create(UnitHudOverlay.prototype),{
      units:[unit],nodes:new Map([[unit.id,hud]]),updateContent(){},loadIcons(){},
      releaseInspectorHud(){this.inspectorUnitId=null;},
    });
    const host={appendChild(){}};
    ui.mountInInspector(unit.id,host);
    hud.portraitFailed=true;ui.applyVisibility();ui.applyVisibility();
    assert.equal(writes,1);
    ui.mountInInspector(unit.id,host);
    assert.equal(writes,1,'same open inspector is not a reopening');
    ui.releaseInspectorHud();
    ui.mountInInspector(unit.id,host);
    assert.equal(writes,2,'explicit close and reopen permits one retry');
    hud.portraitFailed=true;ui.applyVisibility();
    ui.mountInInspector(unit.id,host);
    ui.releaseInspectorHud();
    ui.mountInInspector(unit.id,host);
    assert.equal(writes,2);
  }finally{globalThis.document=original;}
});
