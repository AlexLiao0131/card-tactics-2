import test from 'node:test';
import assert from 'node:assert/strict';
import '../../js/character-database.js';
import '../../js/visual-database.js';
import '../../js/unit-animation-engine.js';
import {UnitRenderer} from '../../js/unit-renderer.js';
import {TacticalEngine} from '../../js/tactical-engine.js';

test('mounted assets have explicit shared visual height independent of collision or footprint',()=>{
  const r=Object.create(UnitRenderer.prototype);
  for(const [id,expected] of Object.entries({imperial_cavalry:2.4,church_heavy_knight:2.4,beast_centaur_archer:2.45,beast_centaur_axe:2.45})){
    const character=CHARACTERS[id];
    const u={character,characterId:id,visualId:character.visualId,collisionHeight:0};
    const d=r.battleVisual(u);
    assert.equal(d.kind,'CAPSULE');
    assert.equal(d.height,expected);
    assert.equal(r.capsuleVisualHeight(u,d),expected);
    assert.equal(r.capsuleVisualHeight({...u,collisionHeight:1},d),expected);
    assert.deepEqual(TacticalEngine.footprintOf(u),{width:1,height:1});
    assert.equal(character.collision,undefined);
    assert.equal(d.animations,undefined); // retain committed animation timings/routes
  }
  assert.equal(r.battleVisual({visualId:CHARACTERS.imperial_swordsman.visualId}).height,1.74);
  assert.equal(r.capsuleVisualHeight({collisionHeight:1.2}),1.2);
  assert.equal(r.capsuleVisualHeight({collisionHeight:0}),1.6);
});
