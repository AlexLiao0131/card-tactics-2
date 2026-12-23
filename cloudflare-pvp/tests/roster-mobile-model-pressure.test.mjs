import test from 'node:test';
import assert from 'node:assert/strict';
import {RosterRenderPilot as Pilot} from '../../js/roster-render-pilot.js';
const flush=()=>new Promise(r=>setImmediate(r));
function loader(t,{mobile=true,profile='performance',astc=false,serial=false,fail=[],policy='mobile'}={}){
 const calls=[],disposed=[];
 const before=globalThis.BABYLON; t.after(()=>globalThis.BABYLON=before);
 globalThis.BABYLON={SceneLoader:{async LoadAssetContainerAsync(base,file){calls.push(file);if(fail.includes(file))throw Error('fixture failure: '+file);return {file,textures:[],dispose(){disposed.push(file);}};}}};
 const p=Object.assign(Object.create(Pilot.prototype),{mobileFogCache:mobile,graphicsProfile:{id:profile},bakedNative:true,compressedTexturePolicy:policy,failedCompressedRoster:new Set(),scene:{getEngine:()=>({getCaps:()=>({astc})})},pending:[],running:0,weatherModelAttaches:[],weatherModelBatch:serial,mobileLargeMapSerial:serial});
 return {p,calls,disposed};
}
test('mobile RGBA failure never escalates to a desktop model',async t=>{
 const f=loader(t,{fail:['elf_ranger-mobile512-rgba.glb']});
 await assert.rejects(f.p.loadRosterAsset('elf_ranger'),/fixture failure/);
 assert.deepEqual(f.calls,['elf_ranger-mobile512-rgba.glb']);
});
test('desktop still loads the original route',async t=>{
 const f=loader(t,{mobile:false,profile:'quality',policy:'desktop'});
 assert.equal((await f.p.loadRosterAsset('elf_ranger')).file,'elf_ranger.glb');
});
test('mobile XL rejected ASTC candidate is disposed before next completed draw',async t=>{
 const f=loader(t,{astc:true,serial:true}); const promise=f.p.loadRosterAsset('elf_ranger');
 await flush();assert.deepEqual(f.calls,['elf_ranger-mobile512.glb']);assert.deepEqual(f.disposed,f.calls);
 assert.equal(f.p.weatherModelAttaches.length,1);f.p.finishWeatherModelFrame();
 assert.equal((await promise).file,'elf_ranger-mobile512-rgba.glb');
});
test('integrated mobile candidate uses same draw boundary',async t=>{
 const f=loader(t,{astc:true,serial:true}); const promise=f.p.loadRosterAsset('livia');
 await flush();assert.deepEqual(f.calls,['livia-integrated-mobile512.glb']);f.p.finishWeatherModelFrame();
 assert.equal((await promise).file,'livia-integrated-mobile512-rgba.glb');
});
test('retired actor does not start fallback after draw',async t=>{
 const f=loader(t,{astc:true,serial:true});let needed=true;const promise=f.p.loadRosterAsset('elf_ranger',()=>needed);
 await flush();needed=false;f.p.finishWeatherModelFrame();await assert.rejects(promise,/No current actor/);
 assert.equal(f.calls.length,1);
});
test('context recovery holds candidate fallback until completed draw',async t=>{
 const f=loader(t,{astc:true,serial:true});const promise=f.p.loadRosterAsset('elf_ranger');
 await flush();f.p.holdingNewModelLoads=true;f.p.finishWeatherModelFrame();await flush();assert.equal(f.calls.length,1);
 f.p.holdingNewModelLoads=false;f.p.finishWeatherModelFrame();await promise;assert.equal(f.calls.length,2);
});
function node(parent=null,mesh=false){
 const n={parent,children:[],disposed:false,visibility:1,isVisible:true,getTotalVertices:()=>mesh?12:0,isDisposed(){return this.disposed;},getDescendants(){return this.children.flatMap(c=>[c,...c.getDescendants(false)]);},dispose(rec,mat){assert.equal(mat,false);this.disposed=true;for(const c of [...this.children])c.dispose(false,false);if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}};
 if(parent)parent.children.push(n);return n;
}
const v=()=>({x:0,y:0,z:0,copyFrom(o){Object.assign(this,o)},set(x,y,z){Object.assign(this,{x,y,z})},setAll(x){this.set(x,x,x)}});
function actor({serial=true}={}){
 const root=Object.assign(node(),{position:v(),rotation:v(),scaling:v()}),overlay=node(root),unit={id:'u',characterId:'elf_ranger'},seen=[];
 const k={id:'elf_ranger',status:'loaded',spec:{idle:'idle',skills:{known:'attack'}},groups:new Map(['idle','attack'].map(n=>[n,{from:0,to:100,samples:0,start(){},pause(){},stop(){},goToFrame(){this.samples++;}}])),geometry:[{visibility:1}],source:[],slot:{position:v(),rotation:v(),scaling:v(),setEnabled(x){this.enabled=x}},scale:1,ground:0};
 const entry={root,meshes:[],figureParts:{},kind:'FIGURE',legacyBodyDeferred:true,rosterPilot:k,lastUnit:unit,baseScale:1,height:1,facingMarker:{root:{position:v()}}};
 const owner={animationQueues:new Map(),materializeDeferredBody(e){const pivot=node(root),body=node(pivot,true);e.figureParts={body:pivot};e.meshes=[body];e.legacyBodyDeferred=false;seen.push(body);},visualPoseResetParts:()=>[]};
 const p=Object.assign(Object.create(Pilot.prototype),{mobileLargeMapSerial:serial,owner});
 p.finishDeployRead=()=>{};p.bowReleaseRoute=()=>null;
 let seq=0;const go=(state,progress=.1,extra={})=>{const event={state,unitId:unit.id,type:'UNIT_ANIMATION',sequence:++seq,...extra};p.tick(entry,unit,state,progress,event,state==='IDLE'?null:event,seq*100);};
 return {p,entry,k,unit,overlay,seen,go};
}
test('originally deferred legacy body is retired when mapped idle resumes',()=>{
 const x=actor();x.go('ATTACK',.1,{skillId:'unsupported'});assert.equal(x.seen.length,1);assert.equal(x.k.show,false);
 x.go('IDLE');assert.equal(x.k.show,true);assert.equal(x.entry.legacyBodyDeferred,true);assert.equal(x.seen[0].disposed,true);assert.equal(x.overlay.disposed,false);assert.deepEqual(x.k.source,[]);
});
test('queued followup holds legacy until the action sequence ends',()=>{
 const x=actor();x.go('ATTACK',.1,{skillId:'unsupported'});x.p.owner.animationQueues.set('u',[{}]);x.go('IDLE');assert.equal(x.seen[0].disposed,false);
 x.p.owner.animationQueues.delete('u');x.go('IDLE');assert.equal(x.seen[0].disposed,true);
});
test('unknown attachment prevents legacy retirement',()=>{
 const x=actor();x.go('ATTACK',.1,{skillId:'unsupported'});const attached=node(x.entry.figureParts.body);x.go('IDLE');assert.equal(attached.disposed,false);assert.equal(x.seen[0].disposed,false);
});
test('actual unsupported skill still has legacy body, even after previous release',()=>{
 const x=actor();x.go('ATTACK',.1,{skillId:'unsupported'});x.go('IDLE');x.k.show=false;x.k.active=null;
 x.go('ATTACK',.1,{skillId:'unsupported'});assert.equal(x.seen.length,2);assert.equal(x.k.show,false);
});
test('late mapped action retains loaded body and does not allocate legacy',()=>{
 const x=actor();x.go('ATTACK',.5,{skillId:'known'});assert.equal(x.k.show,true);assert.equal(x.seen.length,0);assert.equal(x.k.clipName,'idle');
});
test('mapped attack still uses authored clip',()=>{
 const x=actor();x.go('ATTACK',.1,{skillId:'known'});assert.equal(x.k.clipName,'attack');assert.equal(x.seen.length,0);
});
test('preview and held items preserve legacy path',()=>{
 for(const opts of [{preview:true},{held:true}]){const x=actor();if(opts.held)x.unit.heldObjectType='STONE';x.go('ATTACK',.5,{skillId:'known',preview:opts.preview});assert.equal(x.k.show,false);assert.equal(x.seen.length,1);}
});
test('non XL retains its original legacy lifetime',()=>{
 const x=actor({serial:false});x.go('ATTACK',.1,{skillId:'unsupported'});x.go('IDLE');assert.equal(x.seen[0].disposed,false);
});
test('identical held sample is not evaluated twice on mobile XL',()=>{
 const x=actor();x.go('ATTACK',.5,{skillId:'known'});const clip=x.k.active;assert.equal(clip.samples,1);
 x.go('ATTACK',.5,{skillId:'known'}); // existing holdingPrevious route
 x.go('ATTACK',.5,{skillId:'known'});assert.equal(clip.samples,1);
});
test('terminal model failure releases template lease before legacy body allocation, and waits through recovery',async()=>{
 const x=actor();const p=x.p,entry=x.entry,unit=x.unit;const seen=[];
 p.enabled=true;p.bakedNative=true;p.cache=new Map();p.pending=[];p.weatherModelAttaches=[];p.weatherModelBatch=true;p.graphicsProfile={id:'performance'};p.mobileFogCache=true;p.running=0;
 p.owner.entries=new Map([[unit.id,entry]]);
 const rec={users:0,settled:true,promise:Promise.reject(Error('invalid model'))};p.cache.set('elf_ranger',rec);p.assetRecord=()=>rec;
 const materialize=p.owner.materializeDeferredBody;p.owner.materializeDeferredBody=e=>{seen.push('legacy');assert.equal(rec.users,0);assert.equal(p.cache.has('elf_ranger'),false);materialize(e);};
 p.holdingNewModelLoads=true;p.create(entry,unit);await flush();assert.equal(entry.rosterPilot.status,'fallback');assert.deepEqual(seen,[]);assert.equal(rec.users,0);
 p.finishWeatherModelFrame();await flush();assert.deepEqual(seen,[]);
 p.holdingNewModelLoads=false;p.finishWeatherModelFrame();await flush();assert.deepEqual(seen,['legacy']);assert.equal(entry.legacyBodyDeferred,false);
});
test('removed actor cannot be resurrected by delayed legacy fallback',async()=>{
 const x=actor();const p=x.p,entry=x.entry,unit=x.unit;
 p.enabled=true;p.bakedNative=true;p.cache=new Map();p.pending=[];p.weatherModelAttaches=[];p.weatherModelBatch=true;p.graphicsProfile={id:'performance'};p.mobileFogCache=true;p.running=0;
 p.owner.entries=new Map([[unit.id,entry]]);const rec={users:0,settled:true,promise:Promise.reject(Error('invalid model'))};p.cache.set('elf_ranger',rec);p.assetRecord=()=>rec;
 p.create(entry,unit);await flush();p.owner.entries.delete(unit.id);p.drop(entry,true);p.finishWeatherModelFrame();await flush();assert.equal(x.seen.length,0);
});

test('opted-in elf attack preserves loaded mobile body even when no dedicated motion exists',()=>{
 const x=actor();x.k.spec.keepModelOnUnsupportedCombat=true;
 x.go('ATTACK',.1,{skillId:'elf_bear_maul'});
 assert.equal(x.k.show,true);assert.equal(x.k.clipName,'idle');assert.equal(x.seen.length,0);
 x.go('IDLE');assert.equal(x.seen.length,0);
});
test('bear mobile-only RGBA candidate never escalates to a desktop GLB',async t=>{
 const f=loader(t,{fail:['elf_shapeshifter_bear-mobile512-rgba.glb']});
 await assert.rejects(f.p.loadRosterAsset('elf_shapeshifter_bear'),/fixture failure/);
 assert.deepEqual(f.calls,['elf_shapeshifter_bear-mobile512-rgba.glb']);
});
