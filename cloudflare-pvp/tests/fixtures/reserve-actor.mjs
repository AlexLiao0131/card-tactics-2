import assert from 'node:assert/strict';
import {withCanonicalEngines} from '../../src/pvp-engine-context.mjs';
export function addReserve(game,team,id=`reserve_${team}`){
 const map=game.battlefield.map;
 const point=game.battlefield.deploymentPoints.find(p=>p.owner===(team==='P'?'PLAYER':'ENEMY'));
 const pos=point?.area.find(t=>globalThis.TERRAINS[map.tiles.find(x=>x.x===t.x&&x.y===t.y)?.terrain]?.passable&&!game.units.some(u=>u.alive&&u.x===t.x&&u.y===t.y));
 assert.ok(pos,'reserve at own legal free deployment tile');
 return withCanonicalEngines(game,e=>{const unit=e.unitRuntime.create({id,team,characterId:'imperial_swordsman',x:pos.x,y:pos.y,map,cores:game.battlefield.cores});
 assert.ok(unit);delete unit._runtimeMap;unit.moved=false;unit.acted=false;unit.waited=false;game.units.push(unit);return unit;});
}
