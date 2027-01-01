/**
 * Shared, presentation-only Babylon primitives for the three original heroes.
 * Does not read or mutate gameplay state, move units, compute hits, or tick buffs.
 * Material reuse, capped active effects, and the native renderer frame clock
 * keep this viable on mobile Safari. Every target derives from a visible
 * authoritative snapshot or a delivered official presentation event.
 */
import {TILE_SIZE,ELEVATION_HEIGHT} from './coordinate-system.js';
import {getSceneGraphicsProfile} from './graphics-profile.js';

export const VFX_TILE=TILE_SIZE;
export const VFX_TAU=Math.PI*2;
export const vfxClamp=value=>Math.max(0,Math.min(1,Number(value)||0));
export const vfxSmooth=value=>{const t=vfxClamp(value);return t*t*(3-2*t)};
export const vfxLerp=(a,b,t)=>a+(b-a)*t;
export const vfxVec=(x,y,z)=>new BABYLON.Vector3(x,y,z);

export class HeroCombatVfxBase{
  constructor(scene,{name,colors,maxActive=7}={}){
    this.scene=scene;
    this.name=name;
    this.maxActive=maxActive;
    this.active=[];
    this.auras=new Map();
    this.seen=new Set();
    this.lastMapId=null;
    this.lastRound=null;
    this.materials={};
    for(const [key,[rgb,alpha]] of Object.entries(colors||{})){
      // Keep dormant effects out of the scene until a visible effect first uses the color.
      Object.defineProperty(this.materials,key,{configurable:true,get:()=>{
        const material=new BABYLON.StandardMaterial(`${name}-${key}`,scene);
        material.diffuseColor=new BABYLON.Color3(...rgb);
        material.emissiveColor=new BABYLON.Color3(...rgb);
        material.alpha=alpha;
        material.disableLighting=true;
        material.backFaceCulling=false;
        material.disableDepthWrite=true;
        if(BABYLON.Engine?.ALPHA_ADD!==undefined)material.alphaMode=BABYLON.Engine.ALPHA_ADD;
        Object.defineProperty(this.materials,key,{value:material,enumerable:true,configurable:true});
        return material;
      }});
    }
    scene.onDisposeObservable?.addOnce?.(()=>this.dispose());
  }
  node(name,position){
    const root=new BABYLON.TransformNode(`${this.name}-${name}`,this.scene);
    if(position)root.position.copyFrom(position);
    return root;
  }
  mesh(root,name,type,params,material){
    const mesh=BABYLON.MeshBuilder[type](`${this.name}-${name}`,params,this.scene);
    mesh.parent=root;
    mesh.material=this.materials[material];
    mesh.isPickable=false;
    mesh.receiveShadows=false;
    mesh.metadata={castShadow:false};
    return mesh;
  }
  ring(root,name,diameter,material,segments=12){
    return this.mesh(root,name,'CreateTorus',{diameter,thickness:.055,tessellation:segments},material);
  }
  orb(root,name,diameter,material){
    return this.mesh(root,name,'CreateSphere',{diameter,segments:8},material);
  }
  shard(root,name,material,height=.30){
    return this.mesh(root,name,'CreateBox',{width:.09,height,depth:.065},material);
  }
  tube(root,name,points,material,radius=.065){
    return this.mesh(root,name,'CreateTube',{path:points,radius,tessellation:6,updatable:false},material);
  }
  findUnit(snapshot,id){
    return (snapshot?.units||[]).find(u=>String(u.id)===String(id))||null;
  }
  terrainY(snapshot,x,y){
    const tile=(snapshot?.map?.tiles||[]).find(t=>t.x===x&&t.y===y);
    return Number(tile?.elevation??0)*ELEVATION_HEIGHT;
  }
  unitY(unit){return Number(unit?.renderZ??unit?.z??0)*ELEVATION_HEIGHT;}
  point(snapshot,x,y,above=.8){
    const unit=(snapshot?.units||[]).find(u=>u.alive!==false&&u.x===x&&u.y===y);
    return vfxVec(Number(x)*TILE_SIZE,
      (unit?this.unitY(unit):this.terrainY(snapshot,x,y))+above,
      Number(y)*TILE_SIZE);
  }
  unitPoint(unit,above=.85){
    return vfxVec(Number(unit.x)*TILE_SIZE,this.unitY(unit)+above,Number(unit.y)*TILE_SIZE);
  }
  prepare(snapshot){
    const mapId=snapshot?.map?.id??null;
    const round=Number(snapshot?.round??0);
    if(this.lastRound!==null&&(this.lastMapId!==mapId||round<this.lastRound))this.clear();
    this.lastMapId=mapId;
    this.lastRound=round;
  }
  /** Reject actors and unit targets removed by the official seat visibility projection. */
  acceptEvent(snapshot,event,ids,{type='UNIT_ANIMATION'}={}){
    if(event?.type!==type||(ids&&!ids.includes(event.skillId))||
       !Number.isFinite(event.x)||!Number.isFinite(event.y)||
       !Number.isFinite(event.targetX)||!Number.isFinite(event.targetY))return false;
    if(!this.findUnit(snapshot,event.unitId))return false;
    if(event.targetId!=null&&event.targetKind!=='MAP'&&
       !this.findUnit(snapshot,event.targetId)&&event.targetDefeated!==true)return false;
    const key=`${this.lastMapId}:${event.sequence}:${event.unitId}:${event.skillId}`;
    if(this.seen.has(key))return false;
    this.seen.add(key);
    if(this.seen.size>192)this.seen.delete(this.seen.values().next().value);
    return true;
  }
  createEffect(kind,event,snapshot,now,duration){
    const from=this.point(snapshot,event.x,event.y,1.05);
    const to=this.point(snapshot,event.targetX,event.targetY,.82);
    const root=this.node(`${kind}-${event.sequence}`,to);
    const effect={root,kind,from,to,started:now,duration,event};
    this.active.push(effect);
    while(this.active.length>this.maxActive)this.removeEffect(this.active.shift());
    return effect;
  }
  removeEffect(effect){effect?.root?.dispose?.(false,false);}
  status(key,unit,create){
    let fx=this.auras.get(key);
    if(!fx){fx=create();this.auras.set(key,fx);}
    fx.root.position.copyFrom(this.unitPoint(unit,fx.above??.75));
    return fx;
  }
  pruneStatuses(wanted){
    for(const [id,fx] of this.auras){
      if(!wanted.has(id)){fx.root.dispose?.(false,false);this.auras.delete(id);}
    }
  }
  // UnitRenderer advances first. A thrown weapon starts only from its own
  // shown action receipt, at the same sampled native attachment origin.
  advancePendingThrowRelease(now){
    for(let i=this.active.length-1;i>=0;i--){
      const fx=this.active[i];if(!fx.pendingRelease)continue;
      const id=fx.event.unitId,entry=this.units?.entries?.get(id);
      const active=this.units?.activeAnimations?.get(id);
      const same=active?.event?.sequence===fx.event.sequence;
      const queued=this.units?.animationQueues?.get(id)?.some(e=>e.sequence===fx.event.sequence);
      const capture=entry?.rosterPilot?.throwReleaseSample;
      if(!entry||(!same&&!queued&&capture?.sequence!==fx.event.sequence)){
        this.removeEffect(fx);this.active.splice(i,1);continue;
      }
      if(capture?.sequence!==fx.event.sequence&&(!same||now<active.startedAt+active.duration*.5)){
        fx.started=now;continue;
      }
      if(capture?.sequence===fx.event.sequence&&capture.point)fx.from.copyFrom(capture.point);
      fx.pendingRelease=false;fx.started=now;
      // Arrive at the explicit presentation contact, otherwise retain the
      // prior trident behavior through action completion. Damage state is
      // already committed by the authoritative game; only visual timing moves.
      if(same)fx.duration=Math.max(1,active.startedAt+active.duration*(fx.event.presentationContactProgress??1)-now);
      fx.root.setEnabled(true);
    }
  }
  updateFrame(now=performance.now()){
    for(let i=this.active.length-1;i>=0;i--){
      const fx=this.active[i],elapsed=Math.max(0,now-fx.started);
      if(elapsed>=fx.duration){this.removeEffect(fx);this.active.splice(i,1);continue;}
      this.updateEffect(fx,elapsed,vfxClamp(elapsed/fx.duration));
    }
    this.updateAuras(now);
  }
  updateEffect(_fx,_elapsed,_progress){}
  updateAuras(_now){}
  clear(){
    for(const fx of this.active)this.removeEffect(fx);
    this.active.length=0;
    for(const fx of this.auras.values())fx.root.dispose?.(false,false);
    this.auras.clear();this.seen.clear();
  }
  dispose(){
    this.clear();
    for(const material of Object.values(this.materials))material.dispose?.();
  }
  diagnostics(){return{active:this.active.length,auras:this.auras.size,
    materials:Object.keys(this.materials).length};}
}

// One scene-wide spell burst budget. A source animation replaces one burst,
// not its gameplay event. Additive black contributes no light. Only one
// authored atlas is resident at a time; existing weather-texture fallback
// remains available while an atlas loads or if it fails.
export class SharedMagicParticlePool{
  constructor(scene,texture){this.scene=scene;this.texture=texture;this.slots=[];this.atlas=null;
    const profile=getSceneGraphicsProfile(scene);this.maxSystems=profile.magicParticleSystems;this.capacity=profile.magicParticlesPerSystem;
    this.quality=profile.id;this.frameSize=profile.id==='high'?256:128;
    this.decoded=null;this.decodeWanted=null;this.decodeFailedId=null;this.disposed=false;
  }
  get available(){return !!(this.texture&&BABYLON.ParticleSystem);}
  // Keep at most one decoded sheet for an actually visible caster whose
  // recipe opts in. No second GPU texture or unbounded atlas preload.
  syncDecodedSource(recipe){
    const cfg=recipe?.atlas;
    const desired=cfg?.retainDecoded===true?cfg.id:null;
    if(this.decodeWanted!==desired)this.decodeFailedId=null;
    this.decodeWanted=desired;
    const old=this.decoded;
    if(old&&old.id!==desired&&this.atlas?.decoded!==old)this.releaseDecoded();
    if(!desired||this.disposed||this.decoded||this.decodeFailedId===desired||typeof globalThis.createImageBitmap!=='function'||typeof globalThis.fetch!=='function'||typeof globalThis.AbortController!=='function')return;
    const cache={id:desired,bitmap:null,controller:new AbortController()};
    this.decoded=cache;
    const url='assets/vfx/source/'+desired+'-'+this.quality+'.webp';
    fetch(url,{cache:'force-cache',credentials:'same-origin',signal:cache.controller.signal})
      .then(r=>{if(!r.ok)throw Error('SOURCE_ATLAS_FETCH');return r.blob()})
      .then(blob=>createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'}))
      .then(bitmap=>{
        // Exact packed 8x8 is the approved single-sheet bounded cache.
        if(this.disposed||this.decoded!==cache||bitmap.width!==8*this.frameSize||bitmap.height!==8*this.frameSize){
          bitmap.close();if(this.decoded===cache){this.decodeFailedId=desired;this.releaseDecoded();}return;
        }
        cache.bitmap=bitmap;
      }).catch(()=>{if(this.decoded===cache){this.decodeFailedId=desired;this.releaseDecoded();}});
  }
  releaseDecoded(){
    const c=this.decoded;if(!c)return;
    this.decoded=null;c.controller?.abort();c.bitmap?.close();
  }
  prepare(recipe){
    const cfg=recipe?.atlas;if(!cfg||!BABYLON.SpriteManager||!BABYLON.Sprite)return;
    if(this.atlas?.id===cfg.id)return;
    if(this.slots.some(s=>s.sprite))return;
    this.atlas?.manager?.dispose();this.atlas=null;
    if(this.decoded&&this.decoded.id!==this.decodeWanted)this.releaseDecoded();
    const url='assets/vfx/source/'+cfg.id+'-'+this.quality+'.webp';
    let manager=null,decoded=null;
    try{
      decoded=this.decoded?.id===cfg.id&&this.decoded.bitmap?this.decoded:null;
      manager=new BABYLON.SpriteManager('source-spell-'+cfg.id,
        decoded?'':url,this.maxSystems,this.frameSize,this.scene);
      if(decoded){
        // SpriteManager's normal texture uses no mipmaps, invertY=false,
        // trilinear sampling. Supply the identical decoded source to its
        // public Texture property so preparation need not wait for decoding.
        manager.texture=new BABYLON.Texture(url,this.scene,true,false,BABYLON.Texture.TRILINEAR_SAMPLINGMODE,null,null,decoded.bitmap);
      }
      manager.blendMode=cfg.blend==='alpha'?BABYLON.Engine.ALPHA_COMBINE:BABYLON.Engine.ALPHA_ADD;
        if(cfg.blend==='alpha'&&manager.texture)manager.texture.hasAlpha=true;
      manager.disableDepthWrite=true;manager.isPickable=false;
      this.atlas={id:cfg.id,manager,decoded};
    }catch(_error){manager?.dispose?.();this.atlas={id:cfg.id,manager:null};}
  }
  // A visible cast may give an already requested source atlas a short visual grace period.
  // Never wait on another active atlas, a failed manager, or an unavailable burst slot.
  sourcePending(recipe){
    const a=this.atlas,cfg=recipe?.atlas;
    return !!(this.available&&cfg&&a?.id===cfg.id&&a.manager?.texture&&!a.manager.texture.isReady()&&
      (this.slots.length<this.maxSystems||this.slots.some(s=>!s.busy)));
  }
  start(recipe,point){
    if(!this.available||!recipe||!point)return null;
    let slot=this.slots.find(s=>!s.busy);
    if(!slot&&this.slots.length<this.maxSystems){
      slot={system:null,sprite:null,busy:false};this.slots.push(slot);
    }
    if(!slot)return null;
    this.prepare(recipe);
    const a=this.atlas,cfg=recipe.atlas;
    if(cfg&&a?.id===cfg.id&&a.manager?.texture?.isReady()){
      try{
        const sprite=new BABYLON.Sprite('source-spell-'+cfg.id,a.manager);
        sprite.position.copyFrom(point);sprite.width=cfg.size;sprite.height=cfg.size;
        sprite.cellIndex=cfg.firstFrame??0;sprite.isPickable=false;
        slot.sprite=sprite;slot.firstFrame=cfg.firstFrame??0;slot.frames=cfg.frames;slot.busy=true;
        if(Number.isFinite(cfg.groundAnchor)){slot.groundPoint=point.clone();slot.groundAnchor=cfg.groundAnchor;this.placeGroundSprite(slot);}
        return slot;
      }catch(_error){slot.sprite?.dispose();slot.sprite=null;}
    }
    if(recipe.noFallback)return null; // do not show an inaccurate flash if the contact sheet is unavailable
    if(!slot.system){
      const system=new BABYLON.ParticleSystem('magic-spell-sparkle-'+this.slots.indexOf(slot),this.capacity,this.scene);
      system.particleTexture=this.texture;system.emitRate=0;
      system.minEmitBox=new BABYLON.Vector3(-.15,-.10,-.15);
      system.maxEmitBox=new BABYLON.Vector3(.15,.10,.15);
      system.minSize=.07;system.maxSize=.16;
      system.minLifeTime=.20;system.maxLifeTime=.36;
      system.minEmitPower=.4;system.maxEmitPower=1;
      system.updateSpeed=.018;
      system.blendMode=BABYLON.ParticleSystem.BLENDMODE_ADD;
      slot.system=system;
    }
    const s=slot.system,[r,g,b]=recipe.rgb;
    s.emitter=point.clone();
    s.direction1=new BABYLON.Vector3(-.7,recipe.lift,-.7);
    s.direction2=new BABYLON.Vector3(.7,recipe.lift+.4,.7);
    s.color1=new BABYLON.Color4(r,g,b,.95);
    s.color2=new BABYLON.Color4(1,1,1,.94);
    s.colorDead=new BABYLON.Color4(r,g,b,0);
    s.manualEmitCount=this.capacity;slot.busy=true;
    s.start();return slot;
  }
  // Source ground anchor is measured in sprite UV (0=top, 1=bottom).
  // A billboard faces the camera: shift along its actual vertical axis so
  // the authored contact pixel stays on the canonical terrain impact point.
  placeGroundSprite(slot){
    if(!slot?.sprite||!slot.groundPoint)return;
    const unit=slot.cameraUp??(slot.cameraUp=new BABYLON.Vector3(0,1,0));
    const world=slot.worldUp??(slot.worldUp=new BABYLON.Vector3(0,1,0));
    const camera=this.scene.activeCamera;
    if(camera?.getDirectionToRef)camera.getDirectionToRef(unit,world);else world.set(0,1,0);
    const offset=(slot.groundAnchor-.5)*slot.sprite.height,point=slot.groundPoint;
    slot.sprite.position.set(point.x+world.x*offset,point.y+world.y*offset,point.z+world.z*offset);
  }
  advance(slot,progress){
    if(!slot?.sprite)return;
    this.placeGroundSprite(slot);
    slot.sprite.cellIndex=slot.firstFrame+Math.min(slot.frames-1,Math.floor(vfxClamp(progress)*slot.frames));
  }
  release(slot){
    if(!slot?.busy)return;
    if(slot.sprite){slot.sprite.dispose();slot.sprite=null;slot.groundPoint=null;slot.groundAnchor=null;}
    else if(slot.system){slot.system.stop();slot.system.reset();}
    slot.busy=false;
  }
  dispose(){
    for(const slot of this.slots){
      this.release(slot);
      slot.system?.dispose(false); // weather owns the borrowed texture
    }
    this.atlas?.manager?.dispose();this.atlas=null;this.slots=[];this.disposed=true;this.decodeWanted=null;this.releaseDecoded();
  }
  diagnostics(){const systems=this.slots.filter(s=>s.system).length;
    return{particleSystems:systems,activeParticleSystems:this.slots.filter(s=>s.busy&&!s.sprite).length,
      particleCapacity:systems*this.capacity,activeBursts:this.slots.filter(s=>s.busy).length,
      activeAtlasSprites:this.slots.filter(s=>s.sprite).length,sourceAtlas:this.atlas?.manager?this.atlas.id:null,
      decodedSource:this.decoded?.bitmap?this.decoded.id:null,decodedBytes:this.decoded?.bitmap?this.decoded.bitmap.width*this.decoded.bitmap.height*4:0}}
}
