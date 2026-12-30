/**
 * Shared Babylon bow projectile presentation. Every equipped BOW/SHOT attack
 * uses the same flight mesh. It consumes the official UNIT_ANIMATION stream;
 * it never rolls attacks, applies damage, or invents gameplay projectiles.
 * The angel's already-authored Holy Arrow Rain is deliberately left to its
 * dedicated full-area VFX to avoid drawing that special spell twice.
 */
import {SkillDatabase} from './skill-database.js';
import {TILE_SIZE,ELEVATION_HEIGHT} from './coordinate-system.js';

const SPECIALIZED=new Set(['angel_holy_arrow_rain']);
const clamp=t=>Math.max(0,Math.min(1,t));
export function isBowProjectileEvent(event){
  if(event?.type!=='UNIT_ANIMATION'||!event.skillId||SPECIALIZED.has(event.skillId))return false;
  let skill=null;
  try{skill=SkillDatabase.get(event.skillId);}catch(_error){return false;}
  // Official resolution emits the equipped weapon kind for INHERIT shots.
  return event.projectileKind==='BOW'||skill?.attackType==='SHOT'||
    skill?.projectile?.kind==='BOW_ARROW';
}
export class ArrowProjectileVfx{
  constructor(scene,{units=null}={}){
    this.scene=scene;this.units=units;this.active=[];this.seen=new Set();
    this.mapId=null;this.lastRound=null;this.materials={};
    scene.onDisposeObservable?.addOnce?.(()=>this.dispose());
  }
  material(name,rgb){
    if(this.materials[name])return this.materials[name];
    const m=new BABYLON.StandardMaterial(`bow-projectile-${name}`,this.scene);
    m.diffuseColor=new BABYLON.Color3(...rgb);m.emissiveColor=new BABYLON.Color3(...rgb).scale(.12);
    m.specularColor=BABYLON.Color3.Black();m.backFaceCulling=false;
    this.materials[name]=m;return m;
  }
  mesh(root,mesh,mat){
    mesh.parent=root;mesh.material=mat;mesh.isPickable=false;
    mesh.receiveShadows=false;mesh.metadata={castShadow:false};return mesh;
  }
  createArrow(token){
    const root=new BABYLON.TransformNode(`bow-arrow-flight-${token}`,this.scene);
    const shaft=this.mesh(root,BABYLON.MeshBuilder.CreateCylinder(`bow-shaft-${token}`,{
      height:.63,diameter:.022,tessellation:5},this.scene),this.material('wood',[.43,.30,.17]));
    shaft.rotation.x=Math.PI/2;
    const tip=this.mesh(root,BABYLON.MeshBuilder.CreateCylinder(`bow-tip-${token}`,{
      height:.14,diameterTop:0,diameterBottom:.07,tessellation:5},this.scene),this.material('metal',[.74,.79,.76]));
    tip.rotation.x=Math.PI/2;tip.position.z=.385;
    for(const side of [-1,1]){
      const feather=this.mesh(root,BABYLON.MeshBuilder.CreateBox(`bow-fletch-${side}-${token}`,{
        width:.065,height:.008,depth:.15},this.scene),this.material('feather',[.77,.76,.63]));
      feather.position.set(side*.035,0,-.26);feather.rotation.z=side*.28;
    }
    root.setEnabled(false);return root;
  }
  unit(snapshot,id){return (snapshot?.units||[]).find(u=>String(u.id)===String(id));}
  bowOrigin(unit){
    const entry=this.units?.entries?.get(unit.id)||this.units?.entries?.get(String(unit.id));
    const bow=entry?.figureParts?.bow;
    if(bow?.getAbsolutePosition){
      bow.computeWorldMatrix?.(true);const point=bow.getAbsolutePosition();
      if(point&&[point.x,point.y,point.z].every(Number.isFinite))return point.clone();
    }
    return new BABYLON.Vector3(Number(unit.x)*TILE_SIZE,
      Number(unit.renderZ??unit.z??0)*ELEVATION_HEIGHT+1.15,Number(unit.y)*TILE_SIZE);
  }
  impact(snapshot,x,y){
    const victim=(snapshot?.units||[]).find(u=>u.x===x&&u.y===y);
    const tile=(snapshot?.map?.tiles||[]).find(t=>t.x===x&&t.y===y);
    const level=Number(victim?.renderZ??victim?.z??tile?.elevation??0)*ELEVATION_HEIGHT;
    return new BABYLON.Vector3(x*TILE_SIZE,level+(victim?1.0:.16),y*TILE_SIZE);
  }
  sync(snapshot,events=[]){
    const mapId=snapshot?.map?.id??null,round=Number(snapshot?.round||0);
    if(this.mapId!==null&&(mapId!==this.mapId||round<this.lastRound))this.clear();
    this.mapId=mapId;this.lastRound=round;
    const now=performance.now();
    for(const event of events||[]){
      if(event?.type==='OBJECT_THROW'&&event.objectType==='BOULDER'){
        const unit=this.unit(snapshot,event.unitId),x=Number(event.targetX),y=Number(event.targetY);
        if(!unit||event.targetX==null||event.targetY==null||!Number.isFinite(x)||!Number.isFinite(y))continue;
        const token=`${mapId}:${event.sequence}:${event.unitId}:boulder`;if(this.seen.has(token))continue;
        this.seen.add(token);if(this.seen.size>160)this.seen.delete(this.seen.values().next().value);
        const f=unit.footprint||{},from=new BABYLON.Vector3((Number(event.x)+(Number(f.width||1)-1)/2)*TILE_SIZE,Number(unit.renderZ??unit.z??0)*ELEVATION_HEIGHT+2.1,(Number(event.y)+(Number(f.height||1)-1)/2)*TILE_SIZE),to=this.impact(snapshot,x,y);
        const root=new BABYLON.TransformNode(`boulder-flight-${token}`,this.scene);
        const stone=this.mesh(root,BABYLON.MeshBuilder.CreateSphere(`boulder-${token}`,{diameter:.95,segments:5},this.scene),this.material('stone',[.43,.42,.37]));stone.scaling.set(1.0,.83,.92);
        const actual=events.find(a=>a.type==='UNIT_ANIMATION'&&String(a.unitId)===String(event.unitId)&&a.presentationObject?.type==='BOULDER'&&String(a.presentationObject.id)===String(event.objectId)&&a.presentationObject.impact==='THROW');
        // Module dispatch may provide only OBJECT_THROW. Its linkage was
        // stamped by UnitAnimationEngine from the real consumed-object action.
        const action=actual??(Number.isSafeInteger(event.actionSequence)&&event.skillId?{type:'UNIT_ANIMATION',unitId:event.unitId,sequence:event.actionSequence,skillId:event.skillId,presentationContactProgress:event.presentationContactProgress}:null);
        const entry=this.units?.entries?.get(unit.id),model=entry?.rosterPilot,route=model?.spec?.heldObject?.skills?.[action?.skillId];
        const measured=!!(action&&model?.status==='loaded'&&route&&model.groups?.has(route));
        root.setEnabled(false);this.active.push({root,from,to,started:now+180,duration:Math.max(430,Math.min(950,420+BABYLON.Vector3.Distance(from,to)*50)),sourceId:String(unit.id),targetX:x,targetY:y,boulder:true,event:action??null,
          release:measured?{kind:'heldObject',entry,key:unit.id,sequence:action.sequence,objectId:event.objectId,contact:action.presentationContactProgress??1}:null});continue;
      }
      if(!isBowProjectileEvent(event))continue;
      const sourceIds=!event.volleyPerSource&&Array.isArray(event.projectileSources)&&event.projectileSources.length
        ?event.projectileSources:[event.unitId];
      for(let index=0;index<sourceIds.length;index++){
        const id=sourceIds[index],unit=this.unit(snapshot,id);
        if(!unit)continue; // Never reveal a hidden opposing archer.
        const skill=SkillDatabase.get(event.skillId);
        const fan=skill?.fanShot&&Array.isArray(event.fanTargetCells)?
          event.fanTargetCells.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)):null;
        const triple=skill?.hitCount===3;
        const targets=fan?.length?fan:(triple?Array.from({length:Math.min(3,Math.max(0,Number(event.performedContacts??skill.hitCount)))},()=>({x:event.targetX,y:event.targetY})):
          [{x:event.targetX,y:event.targetY}]);
        const from=skill?.backstep?new BABYLON.Vector3(Number(event.x)*TILE_SIZE,
          Number(event.z??unit.renderZ??unit.z??0)*ELEVATION_HEIGHT+1.15,
          Number(event.y)*TILE_SIZE):this.bowOrigin(unit);
        const entry=this.units?.entries?.get(unit.id)||this.units?.entries?.get(String(unit.id));
        const measuredRelease=String(id)===String(event.unitId)&&
          this.units?.rosterPilot?.bowReleaseRoute(entry,event);
        const tokenBase=`${mapId}:${event.sequence}:${id}:${index}`;
        if(this.seen.has(tokenBase))continue;
        this.seen.add(tokenBase);if(this.seen.size>160)this.seen.delete(this.seen.values().next().value);
        for(let shotIndex=0;shotIndex<targets.length;shotIndex++){
          const x=Number(targets[shotIndex].x),y=Number(targets[shotIndex].y);
          if(!Number.isFinite(x)||!Number.isFinite(y))continue;
          const token=`${tokenBase}:${shotIndex}`;
          const to=this.impact(snapshot,x,y);
          const distance=BABYLON.Vector3.Distance(from,to);
          const duration=Math.max(290,Math.min(710,300+distance*32));
          // Single burst fan; sequential rapid fire is separated by each draw.
          const delay=triple?shotIndex*150:fan?shotIndex*12:index*24;
          this.active.push({root:this.createArrow(token),from:from.clone(),to,
            started:now+delay,duration,sourceId:String(id),targetX:x,targetY:y,
            release:measuredRelease?{entry,key:unit.id,sequence:event.sequence,shotIndex,delay}:null});
        }
      }
    }
    while(this.active.length>32){const old=this.active.shift();old.root.dispose?.(false,false);}
  }
  // Used by shared fire-arrow impact synchronization. Preserve the existing
  // public contract when replacing the original arrow flight implementation.
  impactPending({x,y,sourceId}={}){
    const source=sourceId==null?null:String(sourceId);
    return this.active.some(a=>a.release&&a.targetX===x&&a.targetY===y&&
      (source===null||a.sourceId===source));
  }
  impactTime({x,y,sourceId}={}){
    const source=sourceId==null?null:String(sourceId);
    const entries=this.active.filter(a=>a.targetX===x&&a.targetY===y&&
      (source===null||a.sourceId===source));
    const times=entries.filter(a=>!a.release).map(a=>a.started+a.duration);
    return times.length?Math.min(...times):null;
  }
  updateFrame(now=performance.now()){
    for(let i=this.active.length-1;i>=0;i--){
      const a=this.active[i];
      if(a.release){
        const {entry,key,sequence,delay}=a.release;
        // Never launch a queued effect for an actor no longer visible.
        if(entry.rosterPilot?.disposed||this.units.entries.get(key)!==entry){
          a.root.dispose?.(false,false);this.active.splice(i,1);continue;
        }
        if(a.release.kind==='heldObject'){
          const capture=entry.rosterPilot?.heldObjectReleaseSample,active=this.units.activeAnimations.get(key);
          const same=active?.event?.sequence===sequence,queued=this.units.animationQueues.get(key)?.some(event=>event.sequence===sequence);
          if(capture?.sequence!==sequence||String(capture.objectId)!==String(a.release.objectId)){
            if(same||queued)continue;
            // No native release after a cancelled/hidden receipt: do not launch a stale rock.
            a.root.dispose?.(false,false);this.active.splice(i,1);continue;
          }
          if(capture.point)a.from.copyFrom(capture.point);
          a.started=now;if(same)a.duration=Math.max(1,active.startedAt+active.duration*a.release.contact-now);
          a.release=null;
        }else{
        const captured=this.units?.rosterPilot?.bowReleaseCapture(entry,a.release);
        if(!captured){
          // Keep established flight when its original motion was interrupted.
          const current=this.units.activeAnimations.get(key)?.event?.sequence;
          const queued=this.units.animationQueues.get(key)?.some(event=>event.sequence===sequence);
          if(current===sequence||queued)continue;
          a.started=now+delay;
        }else{
          a.started=Math.max(now,captured.time);
          if(captured.point){
            a.from.copyFrom(captured.point);a.measuredNock=true;
            const distance=BABYLON.Vector3.Distance(a.from,a.to);
            a.duration=Math.max(290,Math.min(710,300+distance*32));
          }
        }
        a.release=null;
        }
      }
      const p=(now-a.started)/a.duration;
      if(p<0)continue;
      if(p>=1){a.root.dispose?.(false,false);this.active.splice(i,1);continue;}
      const t=clamp(p),from=a.from,to=a.to;
      const control=from.add(to).scale(.5);
      control.y=Math.max(from.y,to.y)+(a.boulder?Math.min(3.6,1+BABYLON.Vector3.Distance(from,to)*.25):Math.min(1.2,.24+BABYLON.Vector3.Distance(from,to)*.13));
      const curve=u=>BABYLON.Vector3.Lerp(BABYLON.Vector3.Lerp(from,control,u),BABYLON.Vector3.Lerp(control,to,u),u);
      const pos=curve(t),ahead=curve(Math.min(1,t+.018));
      a.root.setEnabled(true);a.root.position.copyFrom(pos);
      if(a.boulder)a.root.rotation.set(t*8,t*3,t*4);
      else{
        a.root.lookAt(ahead);
        // Flight mesh is centered on a .63-unit shaft; put its rear, not
        // its center, at the measured nock and preserve the old end point.
        if(a.measuredNock)a.root.position.addInPlace(ahead.subtract(pos).normalize().scale(.315*(1-t)));
      }
    }
  }
  clear(){for(const entry of this.active)entry.root.dispose?.(false,false);this.active.length=0;this.seen.clear();}
  dispose(){this.clear();for(const mat of Object.values(this.materials))mat.dispose?.();}
  diagnostics(){return{active:this.active.length,materials:Object.keys(this.materials).length};}
}
