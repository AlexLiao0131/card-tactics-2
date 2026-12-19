
import test from 'node:test';
import assert from 'node:assert/strict';
import {RosterRenderPilot as Pilot} from '../../js/roster-render-pilot.js';
import {UnitRenderer} from '../../js/unit-renderer.js';
const tick=()=>new Promise(r=>setImmediate(r));
function pilot(mobile=true,id='performance',tiles=704){
 const p=Object.assign(Object.create(Pilot.prototype),{enabled:true,mobileFogCache:mobile,
  graphicsProfile:{id},pending:[],running:0,weatherModelAttaches:[]});
 p.configureMapLoadPressure(tiles);return p;
}
test('mobile XL waits for draw, handles a failed import and stages one new attachment before the next import',async()=>{
 const p=pilot(),seen=[];
 const a=p.schedule(()=>{seen.push('a');throw Error('test failure');}).catch(()=>{});
 const b=p.schedule(()=>seen.push('b')).then(()=>p.stageWeatherModelAttach(()=>seen.push('attach b')));
 const c=p.schedule(()=>seen.push('c'));
 await tick();assert.deepEqual(seen,[]);
 p.finishWeatherModelFrame();await a;await tick();assert.deepEqual(seen,['a']);
 p.finishWeatherModelFrame();await tick();assert.deepEqual(seen,['a','b']);
 p.finishWeatherModelFrame();await b;await tick();assert.deepEqual(seen,['a','b','attach b']);
 p.finishWeatherModelFrame();await c;assert.deepEqual(seen,['a','b','attach b','c']);
});
for(const [m,id,n] of [[false,'performance',704],[true,'high',704],[true,'performance',280]])
test('preserve two standard loader slots '+[m,id,n].join('/'),async()=>{
 const p=pilot(m,id,n);let started=0,done=[];
 const jobs=Array.from({length:3},()=>p.schedule(()=>{started++;return new Promise(r=>done.push(r));}));
 await tick();assert.equal(started,2);done.splice(0).forEach(r=>r());
 await tick();assert.equal(started,3);done.splice(0).forEach(r=>r());await Promise.all(jobs);
});
test('early retirement keeps visible units and queued death animation',()=>{
 const entries=new Map([['los',{}],['death',{}],['visible',{}]]),removed=[],hidden=[];
 UnitRenderer.prototype.retireInvisibleEntries.call({entries,hasDeathPending:id=>id==='death',
  hideGroundMarker:entry=>hidden.push(entry),disposeEntry:id=>{removed.push(id);entries.delete(id);}},new Set(['visible']));
 assert.deepEqual(removed,['los']);assert.deepEqual(hidden,[entries.get('death')]);assert.ok(entries.has('visible'));
});
