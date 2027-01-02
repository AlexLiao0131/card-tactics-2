import { RosterRenderPilot, SCENE_OVERLAY_ROLE } from "./roster-render-pilot.js";
import { TILE_SIZE,ELEVATION_HEIGHT,UNIT_VISUAL_HEIGHT } from "./coordinate-system.js";
import {motionBeat,isWaveSweep,isForcedDisplacement} from "./roster-battle-routes.js";

const DEFAULT_BATTLE_VISUAL=Object.freeze({kind:"CAPSULE"});
const FACING_ANGLE=Object.freeze({S:0,E:Math.PI/2,N:Math.PI,W:-Math.PI/2});
const FACING_VECTOR=Object.freeze({N:{x:0,z:-1},E:{x:1,z:0},S:{x:0,z:1},W:{x:-1,z:0}});
const DEBUG_MIN_DURATION=Object.freeze({WALK:360,ATTACK:620,CAST:760,HURT:520,DODGE:520,PARRY:520,BLOCK:520,DEATH:1050});
// Display geometry only. All HP, team, footprint and position data come from
// the authorized snapshot and existing facing marker. No gameplay parameters.
const GROUND_RING=Object.freeze({segments:48,lift:.045,outer:[.334,.36],hp:[.255,.31]});
const GROUND_RING_COLORS=Object.freeze({PLAYER:[.32,.68,1],ENEMY:[.95,.12,.12],NEUTRAL:[.88,.72,.30],
  HEALTHY:[.22,.86,.44],WARNING:[.98,.76,.20],DANGER:[.95,.22,.22],TRACK:[.075,.085,.095]});

function normalizeFacing(value){
  const facing=String(value||"S").toUpperCase();
  return Object.hasOwn(FACING_ANGLE,facing)?facing:"S";
}

function facingFromDelta(dx,dy,fallback="S"){
  if(!dx&&!dy)return normalizeFacing(fallback);
  if(Math.abs(dx)>Math.abs(dy))return dx>0?"E":"W";
  return dy>0?"S":"N";
}

function lerp(a,b,t){return Number(a||0)+(Number(b||0)-Number(a||0))*t;}
function clamp01(value){return Math.max(0,Math.min(1,Number(value||0)));}
const vadd=(a,b)=>a.map((x,i)=>x+b[i]),vsub=(a,b)=>a.map((x,i)=>x-b[i]),vmul=(a,k)=>a.map(x=>x*k),vdot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0),vlen=a=>Math.hypot(...a),vunit=a=>vmul(a,1/(vlen(a)||1));
// Analytic two-link elbow: preserve the actual lengths of both limb segments.
// All values are in the figure's own coordinate space, not world/grid units.
export function solveGripElbow(shoulder,target,upperLength,lowerLength,pole){
  const delta=vsub(target,shoulder),length=vlen(delta),axis=length>1e-9?vunit(delta):[0,-1,0];
  const d=Math.max(Math.abs(upperLength-lowerLength)+1e-7,Math.min(upperLength+lowerLength-1e-7,length));
  let bend=vsub(pole,vmul(axis,vdot(pole,axis)));
  if(vlen(bend)<1e-8){const spare=Math.abs(axis[0])<.9?[1,0,0]:[0,0,1];bend=vsub(spare,vmul(axis,vdot(spare,axis)));}
  const along=(upperLength**2-lowerLength**2+d*d)/(2*d),height=Math.sqrt(Math.max(0,upperLength**2-along**2));
  return {elbow:vadd(shoulder,vadd(vmul(axis,along),vmul(vunit(bend),height))),hand:vadd(shoulder,vmul(axis,d))};
}
export function fitGripTranslation(primary,secondary,shoulderR,shoulderL,reachR,reachL){
  // Project the shared weapon translation into the intersection of the two
  // reach spheres. Both sockets move together; the hilt never stretches.
  const offset=vsub(secondary,primary),c1=shoulderR,c2=vsub(shoulderL,offset);
  const r1=Math.max(0,reachR-1e-5),r2=Math.max(0,reachL-1e-5);
  let point=primary.slice();
  for(let i=0;i<12;i++)for(const [center,r] of [[c1,r1],[c2,r2]]){
    const d=vsub(point,center),n=vlen(d);if(n>r)point=vadd(center,vmul(d,r/n));
  }
  if(vlen(vsub(point,c1))>r1+1e-6||vlen(vsub(point,c2))>r2+1e-6){
    const d=vsub(c2,c1),n=vlen(d);
    if(n<=r1+r2&&n>0)point=vadd(c1,vmul(d,Math.max(0,n-r2)/n));
  }
  return vsub(point,primary);
}
// The same dimensions are consumed by the hilt mesh and the two grip anchors.
function twoHandHilt(figure){
  if(!figure.twoHanded)return null;
  if(figure.fieldGreatsword)return {center:[.275,1.18,.075],length:.29,tilt:-.04,long:true};
  if(figure.arenaGreatsword)return {center:[.275,1.17,.075],length:.30,tilt:-.04,long:true};
  if(figure.greatsword)return {center:[.275,1.145,.075],length:.25,tilt:-.04,long:true};
  if(figure.blessedGreatsword)return {center:[.307,.775,.07],length:.355,tilt:0,long:false};
  return null;
}
function hiltSocket(hilt,sign){return vadd(hilt.center,vmul([-Math.sin(hilt.tilt),Math.cos(hilt.tilt),0],sign*hilt.length/4));}
export {motionBeat};

// Articulated aquatic visual builder. The only live unit registry, root,
// event queue and disposal owner is UnitRenderer; this helper owns materials.
class AquaticMonsterRig{
  constructor(scene,units){
    this.scene=scene;this.units=units;this.materials=[];
    this.initialized=false;this.seenGrabContacts=new Set();this.visibleUnitIds=new Set();
    this.surfaceTiles=new Map();this.offsets=new Map();this.mapId=null;
    scene.onDisposeObservable?.addOnce?.(()=>{this.restoreOffsets();for(const m of this.materials)m.dispose();});
  }
  ensureMaterials(){
    if(this.initialized)return;
    this.initialized=true;
    const scene=this.scene;
    const tint=(name,base,glow=null,alpha=1)=>{
      const m=new BABYLON.StandardMaterial('neutral-lurker-'+name,scene);
      m.diffuseColor=new BABYLON.Color3(...base);
      m.specularColor=new BABYLON.Color3(.26,.35,.38);
      if(glow)m.emissiveColor=new BABYLON.Color3(...glow);
      m.alpha=alpha;m.backFaceCulling=false;this.materials.push(m);return m;
    };
    this.skin=tint('skin',[.19,.18,.30],[.028,.021,.050]);
    // Slightly brighter mantle makes the surfaced head readable in night/fog
    // without altering the established dark-purple tentacle materials.
    this.mantleSkin=tint('mantle',[.29,.25,.41],[.075,.055,.088]);
    this.underside=tint('underside',[.39,.27,.43],[.045,.025,.052]);
    this.sucker=tint('suckers',[.63,.43,.57]);
    this.eye=tint('eye',[.88,.69,.29],[.62,.33,.07]);
    this.ripple=tint('ripple',[.23,.60,.73],[.16,.45,.60],.43);
    this.foam=tint('foam',[.73,.93,.92],[.31,.45,.48],.55);
  }
  part(parent,name,shape,options,material,unitId,{pick=true}={}){
    const mesh=BABYLON.MeshBuilder[shape](name,options,this.scene);
    mesh.parent=parent;mesh.material=material;
    mesh.isPickable=pick;
    mesh.metadata={kind:'unit',unitId,castShadow:false,waterLurker:true};
    mesh.receiveShadows=false;
    return mesh;
  }
  build(unit){
    this.ensureMaterials();
    const id=String(unit.id),root=new BABYLON.TransformNode('neutral-water-lurker-'+id,this.scene);
    root.metadata={kind:'unit',unitId:id,waterLurker:true,visualKind:'AQUATIC_MONSTER'};
    root.rotation.y=FACING_ANGLE[normalizeFacing(unit.facing)];
    // The old mantle was entirely below the water surface (-.72 tiles) and
    // could never be seen. A body rig now rises into a readable OCTOPUS head:
    // surface = upper half visible; dive = head and face genuinely submerged.
    const headRig=new BABYLON.TransformNode('lurker-head-rig-'+id,this.scene);
    headRig.parent=root;
    const head=this.part(headRig,'lurker-raised-mantle-'+id,'CreateSphere',
      {diameter:1,segments:24},this.mantleSkin,id);
    head.scaling.set(TILE_SIZE*1.52,1.25*TILE_SIZE,TILE_SIZE*1.38);
    head.position.y=-.17*TILE_SIZE;
    const face=this.part(headRig,'lurker-face-'+id,'CreateSphere',
      {diameter:1,segments:18},this.underside,id);
    face.scaling.set(TILE_SIZE*.95,TILE_SIZE*.62,TILE_SIZE*.86);
    face.position.set(0,-.30*TILE_SIZE,.37*TILE_SIZE);
    const brow=this.part(headRig,'lurker-brow-'+id,'CreateSphere',
      {diameter:1,segments:14},this.skin,id,{pick:false});
    brow.scaling.set(.91*TILE_SIZE,.19*TILE_SIZE,.28*TILE_SIZE);
    brow.position.set(0,.08*TILE_SIZE,.55*TILE_SIZE);
    const beak=this.part(headRig,'lurker-beak-'+id,'CreateSphere',
      {diameter:1,segments:12},this.skin,id,{pick:false});
    beak.scaling.set(.23*TILE_SIZE,.29*TILE_SIZE,.22*TILE_SIZE);
    beak.position.set(0,-.51*TILE_SIZE,.78*TILE_SIZE);
    const base=this.part(root,'lurker-underbody-'+id,'CreateSphere',
      {diameter:1,segments:18},this.underside,id);
    base.scaling.set(TILE_SIZE*1.48,.58*TILE_SIZE,TILE_SIZE*1.39);
    base.position.y=-.77*TILE_SIZE;
    const siphons=[];
    for(const side of [-1,1]){
      const siphon=this.part(headRig,'lurker-siphon-'+id+'-'+side,'CreateCylinder',
        {height:TILE_SIZE*.35,diameterTop:TILE_SIZE*.12,diameterBottom:TILE_SIZE*.23,tessellation:12},
        this.underside,id,{pick:false});
      siphon.position.set(side*.56*TILE_SIZE,-.40*TILE_SIZE,.15*TILE_SIZE);
      siphon.rotation.z=side*.50;siphons.push(siphon);
    }
    const arms=[];
    const number=5;
    for(let n=0;n<number;n++){
      const angle=n*Math.PI*2/number+.36;
      const joint=new BABYLON.TransformNode('lurker-arm-pivot-'+id+'-'+n,this.scene);
      joint.parent=root;
      const spread=n%2===0?.72:.93;
      joint.position.set(Math.cos(angle)*spread*TILE_SIZE,-.24*TILE_SIZE,
        Math.sin(angle)*spread*TILE_SIZE);
      joint.rotation.y=angle;
      const pivots=[];let parent=joint;
      for(let j=0;j<5;j++){
        const length=TILE_SIZE*(j===0?.38:j===1?.35:j===2?.30:.25);
        const width=TILE_SIZE*(.18-j*.027);
        const pivot=new BABYLON.TransformNode('lurker-joint-'+id+'-'+n+'-'+j,this.scene);
        pivot.parent=parent;
        if(j>0)pivot.position.y=TILE_SIZE*(j===1?.38:j===2?.35:j===3?.30:.25);
        const segment=this.part(pivot,'lurker-tentacle-'+id+'-'+n+'-'+j,'CreateCylinder',
          {height:length,diameterTop:width*.72,diameterBottom:width,tessellation:9},this.skin,id);
        segment.position.y=length/2;
        if(j<4){
          const pad=this.part(pivot,'lurker-sucker-'+id+'-'+n+'-'+j,'CreateSphere',
            {diameter:1,segments:7},this.sucker,id,{pick:false});
          pad.scaling.set(width*.62,length*.25,width*.29);
          pad.position.set(0,length*.57,width*.40);
        }
        pivots.push(pivot);parent=pivot;
      }
      const ring=this.part(root,'lurker-water-ring-'+id+'-'+n,'CreateTorus',
        {diameter:TILE_SIZE*.76,thickness:.025*TILE_SIZE,tessellation:24},this.ripple,id,{pick:false});
      ring.rotation.x=Math.PI/2;
      ring.position.set(joint.position.x,.018,joint.position.z);
      const spray=this.part(root,'lurker-foam-'+id+'-'+n,'CreateTorus',
        {diameter:TILE_SIZE*.43,thickness:.020*TILE_SIZE,tessellation:20},this.foam,id,{pick:false});
      spray.rotation.x=Math.PI/2;
      spray.position.set(joint.position.x,.028,joint.position.z);
      arms.push({joint,pivots,ring,spray,n});
    }
    const eyes=[];
    for(const side of [-1,1]){
      const socket=this.part(headRig,'lurker-eye-socket-'+id+'-'+side,'CreateSphere',
        {diameter:.31*TILE_SIZE,segments:14},this.skin,id,{pick:false});
      socket.scaling.set(.85,1,.70);
      socket.position.set(side*.29*TILE_SIZE,.01*TILE_SIZE,.66*TILE_SIZE);
      const e=this.part(headRig,'lurker-glowing-eye-'+id+'-'+side,'CreateSphere',
        {diameter:.19*TILE_SIZE,segments:14},this.eye,id);
      e.position.set(side*.29*TILE_SIZE,.04*TILE_SIZE,.79*TILE_SIZE);
      const pupil=this.part(headRig,'lurker-pupil-'+id+'-'+side,'CreateSphere',
        {diameter:.068*TILE_SIZE,segments:8},this.skin,id,{pick:false});
      pupil.position.set(side*.29*TILE_SIZE,.04*TILE_SIZE,.885*TILE_SIZE);
      eyes.push(e);
    }
    // The third ORIGINAL arm becomes the grappling arm during a real PULL.
    // Its curved replacement is built only once per visible monster and only
    // moved by node transforms per frame. Real Babylon meshes are instanced:
    // no Tube/MeshBuilder geometry rebuild in the animation loop.
    const gripRig=new BABYLON.TransformNode('lurker-grip-rig-'+id,this.scene);
    gripRig.parent=root;gripRig.setEnabled(false);
    const links=[],pads=[];
    const stem=this.part(gripRig,'lurker-grip-stem-'+id,'CreateCylinder',
      {height:1,diameterTop:1,diameterBottom:1,tessellation:8},this.skin,id,{pick:false});
    const sucker=this.part(gripRig,'lurker-grip-sucker-'+id,'CreateSphere',
      {diameter:1,segments:7},this.sucker,id,{pick:false});
    for(let i=0;i<22;i++){
      const link=i===0?stem:stem.createInstance?.('lurker-grip-link-'+id+'-'+i)||
        this.part(gripRig,'lurker-grip-link-'+id+'-'+i,'CreateCylinder',
          {height:1,diameterTop:1,diameterBottom:1,tessellation:8},this.skin,id,{pick:false});
      link.parent=gripRig;link.isPickable=false;link.metadata={kind:'unit',unitId:id,waterLurker:true,castShadow:false,presentationRole:SCENE_OVERLAY_ROLE};
      if(!link.rotationQuaternion&&BABYLON.Quaternion)link.rotationQuaternion=new BABYLON.Quaternion(0,0,0,1);
      links.push(link);
    }
    for(let i=0;i<8;i++){
      const pad=i===0?sucker:sucker.createInstance?.('lurker-grip-pad-'+id+'-'+i)||
        this.part(gripRig,'lurker-grip-pad-'+id+'-'+i,'CreateSphere',
          {diameter:1,segments:7},this.sucker,id,{pick:false});
      pad.parent=gripRig;pad.isPickable=false;pad.metadata={kind:'unit',unitId:id,waterLurker:true,castShadow:false,presentationRole:SCENE_OVERLAY_ROLE};
      pads.push(pad);
    }
    return{root,arms,head,headRig,face,base,eyes,id,unitId:id,
      gripRig,gripLinks:links,gripPads:pads,pendingGrabs:[],grab:null,
      phase:arms.map((_,i)=>i*1.43),state:'IDLE',diveBlend:0,targetDive:0,
      lastPoseTime:null,targetYaw:root.rotation.y,kind:'AQUATIC_MONSTER',height:1.25*TILE_SIZE,
      width:1.52*TILE_SIZE,meshes:root.getChildMeshes(),lift:0};
  }
  // Result-derived pairing: ATTACK + a subsequent, actual FORCED_MOVE for
  // the same visible target, toward this 2x2 monster. A miss, resisted PULL,
  // collision without movement, or a hidden target has no such pairing.
  queueOfficialGrabs(events){
    const actions=(events||[]).filter(e=>e?.type==='UNIT_ANIMATION'&&
      e.state==='ATTACK'&&e.skillId==='water_tentacle'&&e.targetId&&
      this.units.entries.get(String(e.unitId))?.kind==='AQUATIC_MONSTER');
    const moves=(events||[]).filter(e=>e?.type==='UNIT_ANIMATION'&&
      e.state==='WALK'&&e.kind==='FORCED_MOVE'&&Array.isArray(e.path)&&e.path.length>1);
    for(const action of actions){
      const fx=this.units.entries.get(String(action.unitId));
      if(!fx||!this.visibleUnitIds.has(String(action.targetId)))continue;
      const before=move=>move.path[0],after=move=>move.path.at(-1);
      const center={x:Number(action.x??fx.lastUnit.x)+(Number(fx.lastUnit.footprint?.width||2)-1)/2,
        y:Number(action.y??fx.lastUnit.y)+(Number(fx.lastUnit.footprint?.height||2)-1)/2};
      const distance=point=>Math.hypot(Number(point.x)-center.x,Number(point.y)-center.y);
      const move=moves.find(e=>String(e.unitId)===String(action.targetId)&&
        Number(e.sequence)>Number(action.sequence)&&
        e.path.every(pt=>Number.isFinite(Number(pt.x))&&Number.isFinite(Number(pt.y)))&&
        distance(after(e))+.001<distance(before(e)));
      if(!move)continue;
      const key=`${this.mapId}:${String(action.unitId)}:${String(action.sequence)}:${String(move.sequence)}`;
      if(this.seenGrabContacts.has(key))continue;
      this.seenGrabContacts.add(key);
      // A single monster has one physical grip appendage. Subsequent attacks
      // queue rather than overwriting a currently rendered victim.
      fx.pendingGrabs.push({action,move,targetId:String(action.targetId),startedAt:null});
      if(fx.pendingGrabs.length>3)fx.pendingGrabs.shift();
    }
    while(this.seenGrabContacts.size>128)this.seenGrabContacts.delete(this.seenGrabContacts.values().next().value);
  }
  // This is a VIEW-only overlay on UnitRenderer's existing interpolated root.
  // The next UnitRenderer.updateFrame resets its base pose, so lift/struggle
  // never mutates the unit x/y/z, movement path, collision or saved snapshot.
  targetRenderEntry(id){return this.units?.entries?.get(String(id))||this.units?.entries?.get(id)||null}
  restoreOffsets(){
    for(const [entry,pose] of this.offsets){
      if(!entry.root.isDisposed?.()){entry.root.position.y=pose.y;entry.root.rotation.z=pose.z;}
    }
    this.offsets.clear();
  }
  release(fx){fx.grab=null;fx.gripRig.setEnabled(false);fx.arms[Math.floor(fx.arms.length/2)].joint.setEnabled(true);}
  matchingMove(fx,grab){
    const target=this.targetRenderEntry(grab.targetId),active=this.units.activeAnimations.get(grab.targetId);
    if(!target||!this.visibleUnitIds.has(grab.targetId)||target.lastUnit?.selected||target.lastUnit?.alive===false||
       !this.visibleUnitIds.has(fx.id)||fx.lastUnit?.alive===false)return null;
    return active?.event?.state==='WALK'&&active.event.kind==='FORCED_MOVE'&&
      active.event.sequence===grab.move.sequence?active:null;
  }
  startVisibleGrab(fx){
    if(fx.grab||!fx.pendingGrabs.length)return;
    while(fx.pendingGrabs.length){
      const next=fx.pendingGrabs[0],target=this.targetRenderEntry(next.targetId);
      if(!target||!this.visibleUnitIds.has(next.targetId)||target.lastUnit?.selected||!this.visibleUnitIds.has(fx.id)){
        fx.pendingGrabs.shift();continue;
      }
      const active=this.matchingMove(fx,next);
      if(active){fx.grab=next;fx.pendingGrabs.shift();return;}
      const queued=this.units.animationQueues.get(next.targetId)||[];
      if(queued.some(e=>e.sequence===next.move.sequence&&e.kind==='FORCED_MOVE'))return;
      fx.pendingGrabs.shift();
    }
  }
  // Position and rotate a cached cylinder so its local +Y follows a segment.
  // Quaternion(UP->direction) avoids Euler gimbal flips around the victim.
  poseGripLink(mesh,a,b,width){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,len=Math.hypot(dx,dy,dz);
    if(len<.00001){mesh.setEnabled(false);return}
    mesh.setEnabled(true);
    mesh.position.set((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
    mesh.scaling.set(width,len+width*.18,width);
    const vx=dz/len,vz=-dx/len,w=1+dy/len;
    if(mesh.rotationQuaternion){
      if(w<.00001)mesh.rotationQuaternion.set(1,0,0,0);
      else{const inverse=1/Math.hypot(vx,vz,w);mesh.rotationQuaternion.set(vx*inverse,0,vz*inverse,w*inverse)}
    }else{
      // Small renderer mocks do not carry Babylon's quaternion constructor.
      mesh.rotation.x=Math.atan2(dz,Math.hypot(dx,dy));
      mesh.rotation.z=Math.atan2(-dx,dy);
    }
  }
  drawOfficialGrab(fx,now){
    this.startVisibleGrab(fx);
    const grab=fx.grab,rig=fx.gripRig;
    const realArm=fx.arms[Math.floor(fx.arms.length/2)];
    if(!grab){rig.setEnabled(false);realArm.joint.setEnabled(true);return;}
    const target=this.targetRenderEntry(grab.targetId),active=this.matchingMove(fx,grab);
    if(!active||!target?.root||target.root.isDisposed?.()||this.offsets.has(target)){
      this.release(fx);return;
    }
    const progress=Math.max(0,Math.min(1,(now-active.startedAt)/active.duration));
    if(progress>=1){this.release(fx);return;}
    rig.setEnabled(true);realArm.joint.setEnabled(false);
    const smooth=t=>{const v=Math.max(0,Math.min(1,t));return v*v*(3-2*v)};
    const grasp=smooth((progress-.17)/.25)*(1-smooth((progress-.83)/.17));
    const lifted=Math.sin(Math.PI*smooth((progress-.31)/.67))*grasp;
    const height=Math.max(.7,Number(target.height||target.definition?.height||1.7));
    const raise=Math.min(.72*TILE_SIZE,height*.46)*lifted;
    // Directly follow the REAL UnitRenderer pose, including the official
    // FORCED_MOVE animation's interpolated X/Z and terrain elevation.
    // One bounded pose overlay after all official poses; never parent a victim
    // to the monster or leave a transform behind on a sync/cancel/death.
    this.offsets.set(target,{y:target.root.position.y,z:target.root.rotation.z});
    target.root.position.y+=raise;
    target.root.rotation.z+=Math.sin(progress*Math.PI*9)*.095*grasp;
    // UnitRenderer roots are world-space and independent. Invert the monster's
    // yaw to calculate grip points in its own rotating local coordinate space.
    const base=target.root.position,centered=target.kind==='CAPSULE'?0:height*.64;
    const dxWorld=base.x-fx.root.position.x,dzWorld=base.z-fx.root.position.z;
    const yaw=fx.root.rotation.y,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const torso={x:cos*dxWorld-sin*dzWorld,y:base.y+centered-fx.root.position.y,
      z:sin*dxWorld+cos*dzWorld};
    const dx=torso.x,dz=torso.z,length=Math.max(.001,Math.hypot(dx,dz)),ux=dx/length,uz=dz/length;
    const radius=Math.max(.17*TILE_SIZE,Math.min(.38*TILE_SIZE,Number(target.width||height*.40)*.65));
    const radial=radius*(1+.62*(1-grasp));
    const start={x:ux*.73*TILE_SIZE,y:(-.22-.55*fx.diveBlend)*TILE_SIZE,z:uz*.73*TILE_SIZE};
    const entry={x:torso.x+ux*radial,y:torso.y-.22*height,z:torso.z+uz*radial};
    const points=[],lead=8,total=fx.gripLinks.length;
    // Smooth water-to-torso reach, followed by >1 genuine 3D turns around
    // the torso. The pad instances face inward, toward the character.
    for(let i=0;i<=lead;i++){
      const t=i/lead,u=1-t;
      const control={x:(start.x+entry.x)*.5,y:Math.max(start.y,entry.y)+.34*TILE_SIZE,z:(start.z+entry.z)*.5};
      points.push({x:u*u*start.x+2*u*t*control.x+t*t*entry.x,
        y:u*u*start.y+2*u*t*control.y+t*t*entry.y,
        z:u*u*start.z+2*u*t*control.z+t*t*entry.z});
    }
    const theta=Math.atan2(uz,ux);
    for(let i=1;i<=total-lead;i++){
      const t=i/(total-lead),angle=theta+t*Math.PI*2.4;
      points.push({x:torso.x+radial*Math.cos(angle),
        y:torso.y+height*(-.22+t*.39),z:torso.z+radial*Math.sin(angle)});
    }
    const shown=Math.max(1,Math.ceil(total*smooth(progress/.28)*(1-smooth((progress-.91)/.09))));
    for(let i=0;i<total;i++){
      const mesh=fx.gripLinks[i];
      if(i>=shown){mesh.setEnabled(false);continue;}
      // Width tapers toward the last visible curled tip.
      const width=TILE_SIZE*(.17-.085*i/total);
      this.poseGripLink(mesh,points[i],points[i+1],width);
    }
    for(let i=0;i<fx.gripPads.length;i++){
      const pad=fx.gripPads[i],at=lead+Math.floor((total-lead-1)*i/fx.gripPads.length);
      if(at>=shown){pad.setEnabled(false);continue;}
      const pt=points[at+1],toward={x:torso.x-pt.x,z:torso.z-pt.z},n=Math.max(.0001,Math.hypot(toward.x,toward.z));
      pad.setEnabled(true);
      pad.position.set(pt.x+toward.x/n*radius*.14,pt.y,pt.z+toward.z/n*radius*.14);
      pad.scaling.set(TILE_SIZE*.10,TILE_SIZE*.05,TILE_SIZE*.10);
    }
  }
  prepare(snapshot){
    const mapId=snapshot?.map?.id??null;
    if(this.mapId!==mapId){this.seenGrabContacts.clear();for(const fx of this.units.entries.values())if(fx.kind==='AQUATIC_MONSTER'){fx.pendingGrabs=[];this.release(fx);}}
    this.mapId=mapId;
    this.visibleUnitIds=new Set((snapshot?.units||[]).filter(u=>u?.alive!==false).map(u=>String(u.id)));
    const hasMonster=(snapshot?.units||[]).some(u=>u?.visualId==='water_lurker_default')||
      [...this.units.entries.values()].some(e=>e.kind==='AQUATIC_MONSTER');
    this.surfaceTiles=hasMonster?new Map((snapshot?.map?.tiles||[]).map(t=>[`${t.x},${t.y}`,t])):new Map();
  }
  surfaceY(unit,point=unit){
    const width=Math.max(1,Number(unit?.footprint?.width||2)),height=Math.max(1,Number(unit?.footprint?.height||2));
    const x=Number(point.x),y=Number(point.y),ix=Math.floor(x),iy=Math.floor(y),qx=x-ix,qy=y-iy;
    const average=(ax,ay)=>{
      let sum=0,count=0;
      for(let dy=0;dy<height;dy++)for(let dx=0;dx<width;dx++){
        const tile=this.surfaceTiles.get(`${ax+dx},${ay+dy}`);
        if(tile?.waterSurfaceZ!=null&&Number.isFinite(Number(tile.waterSurfaceZ))){sum+=Number(tile.waterSurfaceZ);count++;}
      }
      return count?sum/count:Number(unit.verticalSurfaceZ??point.z??unit.z??0);
    };
    return ((average(ix,iy)*(1-qx)+average(ix+1,iy)*qx)*(1-qy)+
      (average(ix,iy+1)*(1-qx)+average(ix+1,iy+1)*qx)*qy)*ELEVATION_HEIGHT;
  }
  syncEntry(fx,unit){
    fx.verticalMode=String(unit.verticalMode||unit.verticalState?.mode||'SWIMMING').toUpperCase();
    fx.aquaticStranded=unit.aquaticStranded===true;
    fx.targetDive=fx.verticalMode==='DIVING'&&!fx.aquaticStranded?1:0;
    for(const arm of fx.arms){
      arm.ring.setEnabled(!fx.aquaticStranded);
      arm.spray.setEnabled(!fx.aquaticStranded);
    }
    if(unit.alive===false){fx.pendingGrabs=[];this.release(fx);}
  }
  pose(fx,now,state,progress){
      const attack=state==='ATTACK'?1-progress:0,recoil=state==='HURT'?1-progress:0;
      const elapsed=fx.lastPoseTime==null?0:Math.max(0,Math.min(120,now-fx.lastPoseTime));
      fx.lastPoseTime=now;
      if(elapsed===0)fx.diveBlend=fx.targetDive;
      else fx.diveBlend+=(fx.targetDive-fx.diveBlend)*Math.min(1,elapsed/330);
      const delta=Math.atan2(Math.sin(fx.targetYaw-fx.root.rotation.y),Math.cos(fx.targetYaw-fx.root.rotation.y));
      fx.root.rotation.y+=delta*Math.min(1,elapsed/180);
      const submerged=fx.diveBlend;
      const stranded=fx.aquaticStranded===true;
      fx.waterRecoil=stranded?0:-recoil*.11;
      const motion=stranded?0:Math.sin(now*.0011)*.045+fx.waterRecoil;
      // At the surface the crown breaches the waterline and the full face is
      // visible. DIVING moves the entire head beneath the same waterline.
      fx.headRig.position.y=stranded?fx.head.scaling.y*.5-fx.head.position.y:(-.035-1.53*submerged)*TILE_SIZE+motion;
      fx.head.rotation.z=Math.sin(now*.00053)*.018;
      fx.base.position.y=stranded?fx.base.scaling.y*.5:(-.77-.25*submerged)*TILE_SIZE+motion*.35;
      for(const arm of fx.arms){
        const phase=now*.00155+fx.phase[arm.n],active=attack&&arm.n===Math.floor(fx.arms.length/2);
        // The tips may remain visible when diving, while their roots retract.
        arm.joint.position.y=stranded?0:(-.24-.68*submerged)*TILE_SIZE;
        arm.joint.rotation.z=(stranded?0:Math.sin(phase)*.14)+(active?-.70*Math.sin(attack*Math.PI):0);
        arm.joint.rotation.x=stranded?0:Math.cos(phase*.8)*.11;
        for(let i=0;i<arm.pivots.length;i++){
          const p=arm.pivots[i];
          p.rotation.z=(stranded?0:Math.sin(phase-i*.46)*(.12+i*.048))+
            (active?.36*Math.sin((1-attack)*Math.PI*2):0);
          p.rotation.x=Math.cos(phase*.81+i*.62)*.12;
        }
        arm.ring.scaling.setAll(1+.12*Math.sin(phase));
        arm.spray.scaling.setAll(1+.06*Math.cos(phase));
      }
  }
  poseGrabs(now){
    for(const fx of this.units.entries.values())if(fx.kind==='AQUATIC_MONSTER')this.drawOfficialGrab(fx,now);
  }
  diagnostics(){const entries=[...this.units.entries.values()].filter(fx=>fx.kind==='AQUATIC_MONSTER');return{visible:entries.length,
    grabbing:entries.filter(fx=>!!fx.grab).length,queuedGrabs:entries.reduce((n,fx)=>n+fx.pendingGrabs.length,0),
    meshes:entries.reduce((n,fx)=>n+fx.meshes.length,0)}}
}


export class UnitRenderer{
  constructor(scene,{terrain=null}={}){
    this.scene=scene;
    this.rosterPilot=new RosterRenderPilot(this);
    // The real TerrainRenderer owns the surface resolver; do not import a
    // second instance or approximate a new terrain height field.
    this.markerTerrain=terrain;
    this.markerTiles=new Map();this.markerSurfaceRevision=0;this.markerMapTiles=null;
    this.groundHealthEnabled=true;this.groundHealthTarget=null;this.groundMarkerMapId=null;this.groundMarkerMaterials=new Map();
    this.entries=new Map();
    this.meshes=new Map();
    this.animationQueues=new Map();
    this.activeAnimations=new Map();
    this.aquaticMonsterRig=null; // allocate only when a visible aquatic monster needs it
    // Temporary silver-white shape-change presentation. Lifetime is bounded;
    // the canonical form and movement always belong to UnitRuntimeEngine.
    this.formMorphs=new Map();
    this.formMorphReceipts=new Set();
    // Production uses authored motion durations; debug timing is explicit opt-in.
    this.animationDebug=false;
    this.figureMaterials=new Map();
    // Own the immutable per-appearance mesh layouts in the existing renderer.
    // Each unit keeps its own animated pivots and GPU meshes; identical figures
    // reuse prepared LOCAL-space geometry instead of rebuilding hundreds of primitives.
    this.figureTemplates=new Map();
    // Ordinary opaque FIGURE paints use one vertex-tint material per sidedness.
    // Articulated pivots are still the animation and shadow owners.
    this.figureTintMaterials=new Map();
    this.figureBuildStats={templatesBuilt:0,templatesReused:0,originalMeshes:0,batchedMeshes:0,
      buildMs:0,cloneMs:0,entriesCreated:0,entriesDisposed:0,entryBuildMs:0,
      tintableSourceMeshes:0,tintedDrawMeshes:0,articulatedBatchesSaved:0,birdShadowDrawMeshesSaved:0};
    this.materials={
      PLAYER:this.mat("player",new BABYLON.Color3(.20,.55,.95)),
      ENEMY:this.mat("enemy",new BABYLON.Color3(.90,.24,.24)),
      NEUTRAL:this.mat("neutral",new BABYLON.Color3(.75,.65,.25)),
      facing:this.mat("unit-facing",new BABYLON.Color3(.96,.90,.42)),
      submerged:this.mat("unit-submerged",new BABYLON.Color3(.35,.78,.98)),
      airborne:this.mat("unit-airborne",new BABYLON.Color3(.90,.88,.55)),
      P:null,E:null,N:null
    };
    this.materials.P=this.materials.PLAYER;
    this.materials.E=this.materials.ENEMY;
    this.materials.N=this.materials.NEUTRAL;
    this.materials.submerged.alpha=.68;this.materials.submerged.disableLighting=true;
    this.materials.airborne.alpha=.52;this.materials.airborne.disableLighting=true;
  }

  mat(name,color){
    const material=new BABYLON.StandardMaterial(name,this.scene);
    material.diffuseColor=color;
    return material;
  }

  battleVisual(unit){
    return globalThis.VisualDatabase?.characterBattle?.(unit?.visualId)||DEFAULT_BATTLE_VISUAL;
  }

  baseAssetForFacing(unit,definition,facing=unit?.facing){
    const f=normalizeFacing(facing);
    return definition?.facingAssets?.[f]||definition?.asset||definition?.src||"";
  }

  animationDefinition(unit,state){
    return globalThis.UnitAnimationEngine?.visualDefinition?.(unit?.visualId,state)||
      this.battleVisual(unit)?.animations?.[state]||{};
  }

  animationAsset(unit,definition,state,facing,resolvedAnimation=null){
    const animation=resolvedAnimation||this.animationDefinition(unit,state),f=normalizeFacing(facing);
    return animation?.facingAssets?.[f]||animation?.asset||animation?.src||this.baseAssetForFacing(unit,definition,f);
  }

  visualSignature(unit,definition){
    return[
      unit?.visualId||"",
      definition?.kind||"CAPSULE",
      this.baseAssetForFacing(unit,definition),
      Number(definition?.width||0),
      Number(definition?.height||0),
      Number(definition?.lift||0),
      Number(unit?.collisionHeight||0),
      JSON.stringify(definition?.figure||{}),
      JSON.stringify(definition?.bird||{}),
      JSON.stringify(definition?.quadruped||{})
    ].join("|");
  }

  createFacingMarker(unit){
    const root=new BABYLON.TransformNode(`unit-facing-${unit.id}`,this.scene);
    const pointer=BABYLON.MeshBuilder.CreateCylinder(
      `unit-facing-pointer-${unit.id}`,
      {height:.42,diameterTop:0,diameterBottom:.22,tessellation:6},
      this.scene
    );
    pointer.parent=root;
    pointer.material=this.materials.facing;
    pointer.rotation.x=Math.PI/2;
    pointer.position.set(0,.055,.38);
    pointer.isPickable=false;
    return{root,meshes:[pointer]};
  }

  groundMarkerMaterial(key){
    const materials=this.groundMarkerMaterials??=new Map();
    if(!materials.has(key)){
      const color=new BABYLON.Color3(...GROUND_RING_COLORS[key]);
      const material=this.mat(`unit-ground-marker-${key.toLowerCase()}`,color);
      material.disableLighting=true;material.emissiveColor=color;
      material.specularColor=BABYLON.Color3.Black();material.backFaceCulling=false;
      materials.set(key,material);
    }
    return materials.get(key);
  }

  createGroundBand(entry,unit,kind,radii){
    const mesh=new BABYLON.Mesh(`unit-ground-${kind}-${unit.id}`,this.scene);
    const segments=GROUND_RING.segments,count=(segments+1)*2;
    const positions=new Float32Array(count*3),normals=new Float32Array(count*3),indices=[];
    for(let i=0;i<count;i++)normals[i*3+1]=1;
    for(let i=0;i<segments;i++){
      const a=i*2,b=a+2;
      indices.push(a,a+1,b,b,a+1,b+1);
    }
    const data=new BABYLON.VertexData();Object.assign(data,{positions,normals,indices});
    data.applyToMesh(mesh,true);
    mesh.parent=entry.facingMarker.root;mesh.isPickable=false;mesh.receiveShadows=false;
    mesh.metadata={kind:`unit-ground-${kind}`,unitId:unit.id,castShadow:false};
    mesh.setEnabled(false);
    return{mesh,positions,radii,key:null,enabled:false};
  }

  setGroundBandEnabled(band,value){
    if(band&&band.enabled!==value){band.enabled=value;band.mesh.setEnabled(value);}
  }

  // Sample the rendered terrain triangles at the ring vertices, including the
  // water surface when present. The previous facing marker remains the sole
  // animation anchor, even during a leap, displacement or teleport.
  groundMarkerSurfaceY(x,z,fallback){
    const resolver=this.markerTerrain?.surfaceResolver,tiles=this.markerTiles;
    if(!resolver||!tiles)return fallback;
    const tx=Math.round(x/TILE_SIZE),ty=Math.round(z/TILE_SIZE),tile=tiles.get(`${tx},${ty}`);
    if(!tile)return fallback;
    const ground=resolver.sampleRenderedHeight(tile,tiles,x/TILE_SIZE-tx,z/TILE_SIZE-ty);
    const water=resolver.waterSurfaceOf(tile);
    if(!Number.isFinite(ground))return fallback;
    return Math.max(ground,Number.isFinite(water)?water:ground)*ELEVATION_HEIGHT;
  }

  syncGroundMarkerSurface(state){
    const mapId=state?.map?.id??null;
    if(this.groundMarkerMapId!==mapId){this.groundMarkerMapId=mapId;this.groundHealthTarget=null;}
    const tiles=state?.map?.tiles;
    // Snapshot map arrays are immutable for the duration of presentation.
    // Refresh only after a new publication or actual terrain rebuild.
    if(this.markerMapTiles===tiles)return;
    this.markerMapTiles=tiles;
    this.markerTiles=new Map((tiles||[]).map(t=>[`${t.x},${t.y}`,t]));
    this.markerSurfaceRevision=(this.markerSurfaceRevision||0)+1;
  }

  updateGroundBand(band,root,scale,start,length,material){
    if(!band)return;
    const pose=root.position;
    if(!pose||![pose.x,pose.y,pose.z].every(Number.isFinite)||!(length>0)){
      this.setGroundBandEnabled(band,false);return;
    }
    // Counter-rotate relative to the heading arrow so the arc always empties
    // in the same world direction. The root still owns movement and disposal.
    band.mesh.rotation.y=-Number(root.rotation?.y||0);
    const key=[pose.x,pose.y,pose.z,scale,start,length,this.markerSurfaceRevision||0,
      this.markerTerrain?.surfaceResolver?.renderedSurfaceGeometryRevision||0].join('|');
    if(band.key!==key){
      const {positions,radii}=band,segments=GROUND_RING.segments;
      // A presentation revision can change unrelated gameplay data. Still sample
      // the authoritative surface, but avoid notifying Babylon of identical Float32 vertices.
      let changed=band.key==null;
      for(let i=0;i<=segments;i++){
        const angle=(start+length*i/segments)*Math.PI*2;
        for(let edge=0;edge<2;edge++){
          const radius=radii[edge]*TILE_SIZE*scale,x=Math.sin(angle)*radius,z=-Math.cos(angle)*radius;
          const k=(i*2+edge)*3;
          const fx=Math.fround(x),fy=Math.fround(this.groundMarkerSurfaceY(pose.x+x,pose.z+z,pose.y)-pose.y+GROUND_RING.lift),fz=Math.fround(z);
          if(!Object.is(positions[k],fx)||!Object.is(positions[k+1],fy)||!Object.is(positions[k+2],fz))changed=true;
          positions[k]=fx;positions[k+1]=fy;positions[k+2]=fz;
        }
      }
      if(changed)band.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,positions,true);
      band.key=key;
    }
    if(band.mesh.material!==material)band.mesh.material=material;
    this.setGroundBandEnabled(band,true);
  }

  hideGroundMarker(entry){
    if(!entry)return;
    entry.groundMarkerAuthorized=false;
    if(this.groundHealthTarget===String(entry.lastUnit?.id))this.groundHealthTarget=null;
    for(const band of Object.values(entry.groundMarker||{}))this.setGroundBandEnabled(band,false);
    entry.facingMarker?.meshes?.[0]?.setEnabled?.(false);
    entry.verticalCue?.ring?.setEnabled?.(false);entry.verticalCue?.stem?.setEnabled?.(false);
  }

  syncGroundMarker(entry,unit){
    const hp=Number(unit?.hp),max=Number(unit?.maxHp);
    // The official visible roster supplies both HP fields. Never draw a
    // locator for an invalid/dead or animation-only retained unit.
    if(unit?.alive===false||!Number.isFinite(hp)||hp<=0||!Number.isFinite(max)||max<=0){this.hideGroundMarker(entry);return;}
    entry.groundMarkerAuthorized=true;
    const canonical=String(unit.team||'').toUpperCase();
    entry.groundMarkerTeam=['PLAYER','P','ENEMY','E'].includes(canonical)
      ?(typeof unit.friendlyToViewer==='boolean'?(unit.friendlyToViewer?'PLAYER':'ENEMY'):(['PLAYER','P'].includes(canonical)?'PLAYER':'ENEMY')):'NEUTRAL';
    entry.groundMarkerRatio=clamp01(hp/max);
    const ratio=entry.groundMarkerRatio;
    entry.groundMarkerTone=ratio>=.75?'HEALTHY':ratio>=.35?'WARNING':'DANGER';
    entry.groundMarkerScale=Math.max(1,Number(unit.footprint?.width)||1,Number(unit.footprint?.height)||1)*(unit.selected?1.13:1);
    const bands=entry.groundMarker??={};
    bands.outer??=this.createGroundBand(entry,unit,'team',GROUND_RING.outer);
    if(this.groundHealthEnabled!==false&&this.groundHealthTarget===String(unit.id)){
      bands.track??=this.createGroundBand(entry,unit,'track',GROUND_RING.hp);
      bands.health??=this.createGroundBand(entry,unit,'health',GROUND_RING.hp);
    }
    this.refreshGroundMarker(entry);
  }

  refreshGroundMarker(entry){
    if(!entry.groundMarkerAuthorized||!entry.groundMarker)return;
    const bands=entry.groundMarker,root=entry.facingMarker.root,unit=entry.lastUnit;
    // Colin's carried passenger shares the carrier's occupied position; the
    // existing passenger marker is suppressed rather than drawing two rings.
    const carried=!!unit?.shieldRidingOn&&!!this.entries?.get(unit.shieldRidingOn);
    const pointer=entry.facingMarker.meshes?.[0];
    if(carried){
      for(const band of Object.values(bands))this.setGroundBandEnabled(band,false);
      pointer?.setEnabled?.(false);return;
    }
    pointer?.setEnabled?.(true);
    const scale=entry.groundMarkerScale,ratio=entry.groundMarkerRatio,team=this.groundMarkerMaterial(entry.groundMarkerTeam);
    this.updateGroundBand(bands.outer,root,scale,0,1,team);
    if(this.groundHealthEnabled!==false&&this.groundHealthTarget===String(unit?.id)){
      bands.track??=this.createGroundBand(entry,unit,'track',GROUND_RING.hp);
      bands.health??=this.createGroundBand(entry,unit,'health',GROUND_RING.hp);
      this.updateGroundBand(bands.track,root,scale,ratio,1-ratio,this.groundMarkerMaterial('TRACK'));
      this.updateGroundBand(bands.health,root,scale,0,ratio,this.groundMarkerMaterial(entry.groundMarkerTone));
    }else{
      this.setGroundBandEnabled(bands.track,false);this.setGroundBandEnabled(bands.health,false);
    }
    if(pointer&&root.position){
      // Preserve the original directional pointer, now just outside the ring.
      // Its Y is sampled from the same official terrain surface as the bands.
      const distance=GROUND_RING.outer[1]*TILE_SIZE*scale+.07,angle=Number(root.rotation?.y||0),p=root.position;
      pointer.material=team;pointer.position.z=distance;
      const pointerKey=[p.x,p.y,p.z,angle,distance,this.markerSurfaceRevision||0,this.markerTerrain?.surfaceResolver?.renderedSurfaceGeometryRevision||0].join('|');
      if(entry.groundPointerKey!==pointerKey){
        pointer.position.y=this.groundMarkerSurfaceY(p.x+Math.sin(angle)*distance,p.z+Math.cos(angle)*distance,p.y)-p.y+.055;
        entry.groundPointerKey=pointerKey;
      }
    }
  }

  // Only an actual battlefield tap changes the read-only HP focus. A unit
  // may be hostile or neutral; never use the unfiltered runtime roster.
  pickGroundHealthTarget(x,y,state){
    const roster=state?.units||[];
    const hit=roster.find(unit=>{
      if(unit?.id==null||unit.alive===false||!(Number(unit.hp)>0))return false;
      const ux=Number(unit.x),uy=Number(unit.y),w=Math.max(1,Number(unit.footprint?.width)||1),h=Math.max(1,Number(unit.footprint?.height)||1);
      return x>=ux&&x<ux+w&&y>=uy&&y<uy+h;
    });
    const next=hit?String(hit.id):null;
    if(next===this.groundHealthTarget)return;
    this.groundHealthTarget=next;
    for(const entry of this.entries.values())this.refreshGroundMarker(entry);
  }

  setHealthBarsEnabled(value){
    const enabled=Boolean(value);if(this.groundHealthEnabled===enabled)return;
    this.groundHealthEnabled=enabled;
    for(const entry of this.entries.values()){
      if(!entry.groundMarkerAuthorized)continue;
      if(enabled)this.syncGroundMarker(entry,entry.lastUnit);
      else this.refreshGroundMarker(entry);
    }
  }

  createAnimationBadge(unit){
    const root=new BABYLON.TransformNode(`unit-animation-badge-${unit.id}`,this.scene);
    const plane=BABYLON.MeshBuilder.CreatePlane(
      `unit-animation-badge-plane-${unit.id}`,
      {width:.92,height:.25,sideOrientation:BABYLON.Mesh.DOUBLESIDE},
      this.scene
    );
    plane.parent=root;
    plane.billboardMode=BABYLON.Mesh.BILLBOARDMODE_ALL;
    plane.isPickable=false;

    const texture=new BABYLON.DynamicTexture(
      `unit-animation-badge-texture-${unit.id}`,
      {width:256,height:64},
      this.scene,
      false
    );
    texture.hasAlpha=true;

    const material=new BABYLON.StandardMaterial(`unit-animation-badge-material-${unit.id}`,this.scene);
    material.diffuseTexture=texture;
    material.opacityTexture=texture;
    material.emissiveTexture=texture;
    material.disableLighting=true;
    material.backFaceCulling=false;
    material.specularColor=BABYLON.Color3.Black();
    plane.material=material;
    root.setEnabled(false);

    return{
      root,plane,texture,material,lastText:"",
      dispose:()=>{texture.dispose();material.dispose();root.dispose();}
    };
  }

  drawAnimationBadge(badge,text){
    if(!badge||badge.lastText===text)return;
    badge.lastText=text;
    badge.texture.drawText(
      text,
      null,
      45,
      "bold 34px Arial",
      "#ffffff",
      "rgba(0,0,0,0.78)",
      true,
      true
    );
  }

  updateAnimationBadge(entry,unit,state){
    if(!entry)return;
    const pending=entry.deployModelPending===true;
    // Loaded units do not retain a debug-only canvas/texture/material.
    // Deployment load notices remain visible independently of debug mode.
    const show=pending||this.animationDebug&&(state!=="IDLE"||unit?.selected===true);
    if(!show){
      if(entry.animationBadge&&!this.animationDebug){
        entry.animationBadge.dispose();entry.animationBadge=null;
      }else entry.animationBadge?.root?.setEnabled(false);
      return;
    }
    const badge=entry.animationBadge??=this.createAnimationBadge(unit);
    badge.plane.scaling.x=pending?1.65:1;
    badge.root.setEnabled(true);

    this.drawAnimationBadge(badge,pending?String(unit.name||'…'):state);
    const extra=entry.kind==="CAPSULE"
      ?Number(entry.height||UNIT_VISUAL_HEIGHT)/2+.42
      :Number(entry.height||UNIT_VISUAL_HEIGHT)+.42;
    badge.root.position.set(
      entry.root.position.x,
      entry.root.position.y+extra,
      entry.root.position.z
    );
  }

  capsuleVisualHeight(unit,definition=this.battleVisual(unit)){
    return Math.max(.35,Number(definition?.height||unit?.collisionHeight||UNIT_VISUAL_HEIGHT));
  }

  createCapsule(unit,definition=this.battleVisual(unit)){
    const height=this.capsuleVisualHeight(unit,definition);
    const radius=Math.max(.14,Math.min(.42,height*.28));
    const mesh=BABYLON.MeshBuilder.CreateCapsule(
      `unit-${unit.id}`,
      {height,radius},
      this.scene
    );
    mesh.metadata={kind:"unit",unitId:unit.id,visualKind:"CAPSULE"};
    return{root:mesh,meshes:[mesh],kind:"CAPSULE",height,lift:0};
  }

  figureColor(value,fallback="#ffffff"){
    const raw=String(value||fallback||"#ffffff");
    try{return BABYLON.Color3.FromHexString(raw);}
    catch(_error){return BABYLON.Color3.FromHexString(fallback);}
  }

  figureMaterial(name,color){
    const key=`${name}:${String(color||"")}`;
    let material=this.figureMaterials.get(key);
    if(material)return material;
    material=new BABYLON.StandardMaterial(`figure-${name}-${this.figureMaterials.size}`,this.scene);
    material.diffuseColor=this.figureColor(color);
    material.specularColor=new BABYLON.Color3(.08,.07,.06);
    material.specularPower=12;
    material.maxSimultaneousLights=8;
    this.figureMaterials.set(key,material);
    return material;
  }

  // One StandardMaterial lighting contract for every *ordinary opaque* paint.
  // Different diffuse colours are stored in immutable per-vertex RGBA instead of
  // requiring a separate Babylon submission for every palette colour. Special
  // luminous/translucent materials keep their exact independent material.
  figureTintMaterial(twoSided){
    const key=twoSided?"double":"front";
    if(this.figureTintMaterials.has(key))return this.figureTintMaterials.get(key);
    const mat=this.figureMaterial(`vertex-tint-${key}`,"#ffffff");
    mat.backFaceCulling=!twoSided;
    this.figureTintMaterials.set(key,mat);
    return mat;
  }

  // Material compatibility is a rendering contract, not a figure-specific
  // hardcoded paint list. Preserve emission, alpha, light response and textures
  // where they cannot be factored safely into the vertex diffuse colour.
  figureTintClass(material,materialKey){
    if(materialKey==="holy"||materialKey==="arcane"||
       Number(material?.alpha??1)!==1||material?.disableLighting===true||
       material?.diffuseTexture||material?.opacityTexture||material?.emissiveTexture||
       material?.ambientTexture||material?.bumpTexture||material?.reflectionTexture||
       material?.refractionTexture||material?.lightmapTexture||material?.specularTexture||
       material?.useEmissiveAsIllumination===true||material?.linkEmissiveWithDiffuse===true||
       material?.specularPower!==12||material?.maxSimultaneousLights!==8)return null;
    const spec=material?.specularColor;
    if(!spec||Math.abs(spec.r-.08)>1e-8||Math.abs(spec.g-.07)>1e-8||
       Math.abs(spec.b-.06)>1e-8)return null;
    return material.backFaceCulling===false?"double":"front";
  }

  // FIGURE geometry belongs to UnitRenderer. This is a material/hinge-level
  // assembly, NOT world-space MergeMeshes: Babylon animated parent transforms
  // must never be baked into the final vertex coordinates.
  figurePartGeometry(mesh,pivot){
    const positions=mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
    const indices=mesh.getIndices();
    const normals=mesh.getVerticesData(BABYLON.VertexBuffer.NormalKind);
    const uvs=mesh.getVerticesData(BABYLON.VertexBuffer.UVKind);
    if(!positions?.length||!indices?.length||indices.length%3!==0||!normals?.length)
      throw new Error(`FIGURE geometry requires triangles and normals: ${mesh.name}`);
    // Babylon uses local * parent for its matrices. Cancel the real pivot's
    // world matrix, including any sturdy-build scaling or nested hand pivot.
    const toPivot=mesh.computeWorldMatrix(true).multiply(pivot.computeWorldMatrix(true).clone().invert());
    const normalTransform=toPivot.clone().invert().transpose();
    const localPositions=[],localNormals=[];
    for(let i=0;i<positions.length;i+=3){
      const v=BABYLON.Vector3.TransformCoordinates(
        new BABYLON.Vector3(positions[i],positions[i+1],positions[i+2]),toPivot);
      localPositions.push(v.x,v.y,v.z);
      const n=BABYLON.Vector3.TransformNormal(
        new BABYLON.Vector3(normals[i],normals[i+1],normals[i+2]),normalTransform).normalize();
      localNormals.push(n.x,n.y,n.z);
    }
    return{positions:localPositions,normals:localNormals,
      uvs:uvs?.length===positions.length/3*2?Array.from(uvs):Array(positions.length/3*2).fill(0),
      indices:Array.from(indices),mirrored:toPivot.determinant()<0};
  }

  figureLineLayout(mesh,pivot){
    const positions=mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind)||[];
    const toPivot=mesh.computeWorldMatrix(true).multiply(pivot.computeWorldMatrix(true).clone().invert());
    const points=[];
    for(let i=0;i<positions.length;i+=3){
      const p=BABYLON.Vector3.TransformCoordinates(
        new BABYLON.Vector3(positions[i],positions[i+1],positions[i+2]),toPivot);
      points.push([p.x,p.y,p.z]);
    }
    return{part:mesh.metadata.figurePart,points,bowString:mesh.metadata.bowString===true,
      color:[mesh.color?.r??1,mesh.color?.g??1,mesh.color?.b??1]};
  }

  instantiateFigureTemplate(unit,template,figureParts,root,materials,height,definition,kind="FIGURE"){
    const meshes=[];
    const cache=this.figureTemplateGeometry??=new WeakMap();
    let surfaces=cache.get(template);
    if(!surfaces)cache.set(template,surfaces=[]);
    for(let i=0;i<template.surfaces.length;i++){
      const group=template.surfaces[i],pivot=figureParts[group.part]||root;
      const mesh=new BABYLON.Mesh(`unit-batch-${group.part}-${i}-${unit.id}`,this.scene);
      const geometry=surfaces[i]?.deref();
      if(geometry&&!geometry.isDisposed())geometry.applyToMesh(mesh);
      else{
        const data=new BABYLON.VertexData();
        data.positions=group.positions;data.normals=group.normals;
        data.uvs=group.uvs;data.indices=group.indices;
        if(group.tintClass)data.colors=group.colors;
        data.applyToMesh(mesh);
        // Only the immutable buffers are shared. Articulated pivots, materials,
        // and the separate, updatable bow-string line remain per mesh.
        if(typeof WeakRef==='function')surfaces[i]=new WeakRef(mesh.geometry);
      }
      mesh.parent=pivot;
      mesh.material=group.tintClass?this.figureTintMaterial(group.tintClass==="double")
        :materials[group.materialKey];
      mesh.useVertexColors=!!group.tintClass;
      mesh.useVertexAlpha=false;
      mesh.receiveShadows=group.receiveShadows;mesh.isPickable=false;
      mesh.metadata={kind:"unit-part",unitId:unit.id,
        ...(kind==="BIRD"?{birdPart:group.part}:{figurePart:group.part}),
        castShadow:group.castShadow,sourceMeshCount:group.sources,
        vertexTintBatch:!!group.tintClass,tintClass:group.tintClass||null};
      meshes.push(mesh);
    }
    for(let i=0;i<template.lines.length;i++){
      const item=template.lines[i];
      const pts=item.points.length===2&&item.bowString?[item.points[0],item.points[0].map((v,k)=>(v+item.points[1][k])/2),item.points[1]]:item.points;
      const mesh=BABYLON.MeshBuilder.CreateLines(`figure-line-${i}-${unit.id}`,{
        points:pts.map(v=>new BABYLON.Vector3(v[0],v[1],v[2])),updatable:!!item.bowString
      },this.scene);
      mesh.parent=figureParts[item.part]||root;
      mesh.color=new BABYLON.Color3(...item.color);
      mesh.isPickable=false;
      mesh.metadata={kind:"unit-part",unitId:unit.id,figurePart:item.part,
        castShadow:false,lineOnly:true,...(item.bowString?{bowString:true,restString:pts.flat()}: {})};
      meshes.push(mesh);
    }
    return{root,meshes,[kind==="BIRD"?"birdParts":"figureParts"]:figureParts,
      kind,height,lift:Number(definition?.lift||0)};
  }

  batchFigureParts(unit,signature,root,figureParts,meshes,materials,height,definition,kind="FIGURE"){
    // Stable order comes from createFigure()'s own formal primitive builders.
    // A batch shares a SINGLE animated pivot, material, and shadow policy.
    // The original meshes are disposed only after the complete local geometry
    // has been captured. Animated pivots and decorative line meshes survive.
    const materialKeys=new Map(Object.entries(materials).map(([k,v])=>[v,k]));
    const groups=[],byKey=new Map(),lines=[];
    for(const mesh of meshes){
      const part=mesh.metadata?.figurePart||mesh.metadata?.birdPart||"",pivot=figureParts[part]||root;
      if(mesh.metadata?.lineOnly){lines.push(this.figureLineLayout(mesh,pivot));continue;}
      const materialKey=materialKeys.get(mesh.material);
      if(!materialKey)throw new Error(`FIGURE material not registered: ${mesh.name}`);
      const geometry=this.figurePartGeometry(mesh,pivot);
      const castShadow=mesh.metadata?.castShadow!==false,receiveShadows=mesh.receiveShadows!==false;
      const tintClass=this.figureTintClass(mesh.material,materialKey);
      // Never merge across independent animated pivots or shadow policies.
      const key=JSON.stringify([part,tintClass?`vertex:${tintClass}`:materialKey,
        castShadow,receiveShadows]);
      let group=byKey.get(key);
      // Keep indices 16-bit safe on WebGL1 as well as WebGL2. Group split is
      // determined by actual vertex count, not an arbitrary map/hero rule.
      if(!group||group.positions.length/3+geometry.positions.length>65535){
        group={part,materialKey:tintClass?null:materialKey,tintClass,
          castShadow,receiveShadows,
          positions:[],normals:[],uvs:[],colors:[],indices:[],sources:0};
        groups.push(group);byKey.set(key,group);
      }
      const base=group.positions.length/3;
      group.positions.push(...geometry.positions);
      group.normals.push(...geometry.normals);
      group.uvs.push(...geometry.uvs);
      if(tintClass){
        const diffuse=mesh.material.diffuseColor;
        for(let i=0,n=geometry.positions.length/3;i<n;i++)
          group.colors.push(diffuse.r,diffuse.g,diffuse.b,1);
      }
      if(geometry.mirrored){
        for(let i=0;i<geometry.indices.length;i+=3)
          group.indices.push(base+geometry.indices[i],base+geometry.indices[i+2],base+geometry.indices[i+1]);
      }else for(const index of geometry.indices)group.indices.push(base+index);
      group.sources++;
    }
    const template={surfaces:groups,lines};
    // The first instance also uses the same creation contract as every later
    // instance, so batching has no separate visual or animation implementation.
    const entry=this.instantiateFigureTemplate(unit,template,figureParts,root,materials,height,definition,kind);
    this.figureTemplates.set(signature,template);
    this.figureBuildStats.templatesBuilt++;
    this.figureBuildStats.originalMeshes+=meshes.length;
    this.figureBuildStats.batchedMeshes+=entry.meshes.length;
    this.figureBuildStats.tintableSourceMeshes+=groups.reduce((n,g)=>n+(g.tintClass?g.sources:0),0);
    this.figureBuildStats.tintedDrawMeshes+=groups.filter(g=>g.tintClass).length;
    // Relative to existing part/material batching, not raw unbatched primitives.
    const legacyGroups=new Set();
    for(const mesh of meshes){
      if(mesh.metadata?.lineOnly)continue;
      const originalKey=materialKeys.get(mesh.material);
      legacyGroups.add(JSON.stringify([mesh.metadata?.figurePart||mesh.metadata?.birdPart||"",originalKey,
        mesh.metadata?.castShadow!==false,mesh.receiveShadows!==false]));
    }
    this.figureBuildStats.articulatedBatchesSaved+=Math.max(0,legacyGroups.size-groups.length);
    // Actual per-frame scene + shadow submissions for a BIRD are one mesh
    // per existing animated pivot/material compatibility group, rather than
    // one submission for each feather/claw primitive. Geometry and lighting
    // remain identical; no shadow caster is discarded.
    if(kind==="BIRD")this.figureBuildStats.birdShadowDrawMeshesSaved+=
      Math.max(0,meshes.filter(mesh=>mesh.metadata?.castShadow!==false).length-
        entry.meshes.filter(mesh=>mesh.metadata?.castShadow!==false).length);
    for(const mesh of meshes)mesh.dispose(false,false);
    return entry;
  }

  createFigure(unit,definition,signature=this.visualSignature(unit,definition),existingRoot=null){
    const figure=definition?.figure||{},colors=figure.colors||{};
    const height=Math.max(.8,Number(definition?.height||figure.height||UNIT_VISUAL_HEIGHT));
    const scale=height/1.74;
    const root=existingRoot??new BABYLON.TransformNode(`unit-${unit.id}`,this.scene);
    root.metadata={kind:"unit",unitId:unit.id,visualKind:"FIGURE"};
    const meshes=[];
    const figureParts={};

    const makePart=(name,pivot)=>{
      const node=new BABYLON.TransformNode(`unit-${unit.id}-${name}`,this.scene);
      node.parent=root;
      node.position.set(pivot[0]*scale,pivot[1]*scale,pivot[2]*scale);
      node.metadata={
        kind:"unit-part-root",
        unitId:unit.id,
        figurePart:name,
        figurePivot:[...pivot],
        figureBase:{
          position:node.position.clone(),
          rotation:node.rotation.clone(),
          scaling:node.scaling.clone()
        }
      };
      figureParts[name]=node;
      return node;
    };

    const rocky=figure.stoneBody===true,woody=figure.treeBark===true,bulky=rocky||woody;
    makePart("body",bulky?[0,.73,0]:[0,.82,0]);
    makePart("head",bulky?[0,1.32,.12]:[0,1.38,0]);
    makePart("braid",[.17,1.40,.08]);
    makePart("hairBack",[0,1.46,-.10]);
    makePart("cape",[0,1.40,-.16]);
    makePart("skirt",[0,.92,-.01]);
    makePart("leftArm",bulky?[-.44,1.23,0]:[-.235,1.33,0]);
    makePart("rightArm",bulky?[.44,1.23,0]:[.235,1.33,0]);
    makePart("leftLeg",bulky?[-.23,.69,0]:[-.115,.82,0]);
    makePart("rightLeg",bulky?[.23,.69,0]:[.115,.82,0]);
    makePart("bow",[-.46,.96,.18]);
    makePart("quiver",[.275,1.48,-.225]);
    makePart("sword",figure.sideSword?[.27,.95,-.03]:[.30,.90,-.03]);
    if(figure.sideSword)makePart("sheath",[.30,.90,-.03]);
    makePart("weapon",[.30,.90,.02]);
    makePart("leftWeapon",[-.30,.80,.05]);
    makePart("rightWeapon",[.30,.80,.05]);
    if(figure.fieldTowerShield)makePart("shield",[-.305,.75,.07]);
    makePart("tail",[0,.88,-.17]);
    // Reusable angelic silhouette roots. Each wing hinges at the shoulder so
    // flight, aiming, and landing can articulate without moving the torso.
    makePart("leftWing",[-.24,1.36,-.22]);
    makePart("rightWing",[.24,1.36,-.22]);
    makePart("halo",[0,1.82,-.08]);
    const drake=figure.wingedQuadruped===true;
    if(drake){
      const pivots={body:[0,.91,0],head:[0,1.39,.68],jaw:[0,1.43,1.10],
        leftArm:[-.40,1.00,.57],rightArm:[.40,1.00,.57],leftLeg:[-.41,.84,-.58],rightLeg:[.41,.84,-.58],
        tail:[0,.88,-.87],tailTip:[0,.68,-1.76],leftWing:[-.40,1.20,.35],rightWing:[.40,1.20,.35]};
      for(const [part,pos] of Object.entries(pivots)){
        const n=figureParts[part]||makePart(part,pos);
        n.position.set(...pos.map(value=>value*scale));
        n.metadata.figurePivot=[...pos];n.metadata.figureBase.position.copyFrom(n.position);
      }
      for(const [child,parent] of [['jaw','head'],['tailTip','tail']]){
        const n=figureParts[child],pivot=figureParts[parent];n.parent=pivot;
        n.position.set(n.position.x-pivot.position.x,n.position.y-pivot.position.y,n.position.z-pivot.position.z);
        n.metadata.figureBase.position.copyFrom(n.position);
      }
    }
    if(figure.sturdyBuild){
      // Body proportions are selected in VisualDatabase. Save the expanded
      // bases so resetPose() never shrinks a sturdy warrior after an event.
      for(const [part,width] of [["body",1.13],["leftArm",1.09],["rightArm",1.09],["leftLeg",1.07],["rightLeg",1.07]]){
        figureParts[part].scaling.x=width;
        figureParts[part].metadata.figureBase.scaling.copyFrom(figureParts[part].scaling);
      }
    }
    const hilt=twoHandHilt(figure),archer=figure.bow===true||figure.holyBow||figure.fieldBow;
    // Split only the rigs that require a contact constraint. Dragon/animals,
    // ordinary one-hand characters and their existing batched meshes are untouched.
    for(const side of hilt?['left','right']:archer?['right']:[]){
      const sign=side==='left'?-1:1,upper=figureParts[side+'Arm'];
      const elbow=[sign*(.265+.295)/2,(1.20+.94)/2,(0+.035)/2];
      const lower=makePart(side+'Forearm',elbow);
      lower.parent=upper;
      lower.position.set(...elbow.map((v,i)=>(v-upper.metadata.figurePivot[i])*scale));
      lower.metadata.figureBase.position.copyFrom(lower.position);
      lower.metadata.handOffset=[sign*.307-elbow[0],.70-elbow[1],.070-elbow[2]].map(v=>v*scale);
    }
    if(figure.armingSword||figure.blessedGreatsword||figure.greatsword||figure.arenaGreatsword||figure.fieldGreatsword||figure.fieldWarHammer||figure.fieldWarAxe){
      // The hilt is centered inside the RIGHT glove. Rotating that arm carries
      // the entire arming sword; it cannot drift when walking or slashing.
      const hand=[.307,.70,.070],shoulder=figureParts.rightArm.metadata.figurePivot;
      const swordRoot=figureParts.weapon;
      swordRoot.parent=figureParts.rightArm;
      swordRoot.position.set((hand[0]-shoulder[0])*scale,(hand[1]-shoulder[1])*scale,(hand[2]-shoulder[2])*scale);
      swordRoot.metadata.figurePivot=hilt?hiltSocket(hilt,-1):[...hand];
      if(hilt){
        const secondary=hiltSocket(hilt,1);
        swordRoot.metadata.secondaryGrip=vsub(secondary,swordRoot.metadata.figurePivot).map(v=>v*scale);
        // Long blades originally pointed through the glove. Hold their real
        // hilt and turn the downward blade forward so the idle tip clears ground.
        if(hilt.long)swordRoot.rotation.x=-Math.PI/2;
        swordRoot.metadata.figureBase.rotation.copyFrom(swordRoot.rotation);
      }
      swordRoot.metadata.figureBase.position.copyFrom(swordRoot.position);
    }

    if(figure.fieldTowerShield){
      // Field shields remain attached to the LEFT hand through every
      // facing, walking, blocking and death pose; never a world-space prop.
      const hand=[-.305,.75,.07],shoulder=figureParts.leftArm.metadata.figurePivot;
      const shieldRoot=figureParts.shield;
      shieldRoot.parent=figureParts.leftArm;
      shieldRoot.position.set((hand[0]-shoulder[0])*scale,(hand[1]-shoulder[1])*scale,(hand[2]-shoulder[2])*scale);
      shieldRoot.metadata.figurePivot=[...hand];
      shieldRoot.metadata.figureBase.position.copyFrom(shieldRoot.position);
    }

    if(figure.fieldSpear){
      // Every issued polearm follows the LEFT grip, including walk and thrust.
      // The independent hand pivot lets the spear tip pitch forward without
      // dislocating the glove or introducing a second weapon renderer.
      const grip=[-.307,.755,.086],shoulder=figureParts.leftArm.metadata.figurePivot;
      const spearRoot=figureParts.leftWeapon;
      spearRoot.parent=figureParts.leftArm;
      spearRoot.position.set((grip[0]-shoulder[0])*scale,(grip[1]-shoulder[1])*scale,(grip[2]-shoulder[2])*scale);
      spearRoot.metadata.figurePivot=[...grip];
      spearRoot.metadata.figureBase.position.copyFrom(spearRoot.position);
    }

    if(archer){
      // Hand attachment: the bow pivot belongs to the LEFT arm, not the scene.
      // Keep its stored base transform consistent with resetPose().
      const hand=[-.305,.70,.09],shoulder=figureParts.leftArm.metadata.figurePivot;
      const bowRoot=figureParts.bow;
      bowRoot.parent=figureParts.leftArm;
      bowRoot.position.set((hand[0]-shoulder[0])*scale,(hand[1]-shoulder[1])*scale,(hand[2]-shoulder[2])*scale);
      bowRoot.metadata.figurePivot=figure.holyBow||figure.fieldBow?[-.305,.70,.105]:[-.46,.96,.18];
      bowRoot.metadata.figureBase.position.copyFrom(bowRoot.position);
    }

    const localPoint=(partName,point)=>{
      const pivot=figureParts[partName]?.metadata?.figurePivot||[0,0,0];
      return new BABYLON.Vector3(
        (point[0]-pivot[0])*scale,
        (point[1]-pivot[1])*scale,
        (point[2]-pivot[2])*scale
      );
    };

    const material={
      skin:this.figureMaterial("skin",colors.skin||"#e9b99d"),
      hair:this.figureMaterial("hair",colors.hair||"#56372d"),
      hairDark:this.figureMaterial("hair-dark",colors.hairDark||"#3d241f"),
      cape:this.figureMaterial("cape",colors.cape||"#2d4f94"),
      capeDark:this.figureMaterial("cape-dark",colors.capeDark||"#1d356b"),
      leather:this.figureMaterial("leather",colors.leather||"#4b3025"),
      leatherDark:this.figureMaterial("leather-dark",colors.leatherDark||"#2e1d18"),
      shirt:this.figureMaterial("shirt",colors.shirt||"#e9e1d7"),
      pants:this.figureMaterial("pants",colors.pants||"#27272b"),
      boots:this.figureMaterial("boots",colors.boots||colors.leather||"#40281f"),
      metal:this.figureMaterial("metal",colors.metal||"#92745b"),
      bow:this.figureMaterial("bow",colors.bow||"#70472d"),
      eye:this.figureMaterial("eye",colors.eyes||"#4d87d9"),
      accent:this.figureMaterial("accent",colors.accent||colors.capeDark||"#7a1f2b"),
      weapon:this.figureMaterial("weapon",colors.weapon||"#d7d9df"),
      gem:this.figureMaterial("gem",colors.gem||colors.eyes||"#b52635"),
      armor:this.figureMaterial("armor",colors.armor||colors.metal||"#d7d9df"),
      chainmail:this.figureMaterial("chainmail",colors.chainmail||"#777b7c"),
      steelDark:this.figureMaterial("steel-dark",colors.steelDark||"#5b5f60"),
      gold:this.figureMaterial("gold",colors.gold||"#b58a4d"),
      tabard:this.figureMaterial("tabard",colors.tabard||colors.shirt||"#eee9df"),
      holy:this.figureMaterial("holy",colors.holy||"#ffd86a"),
      tail:this.figureMaterial("tail",colors.tail||colors.hair||"#c8b9ae"),
      tailTip:this.figureMaterial("tail-tip",colors.tailTip||colors.hairDark||"#8f7b73"),
      innerEar:this.figureMaterial("inner-ear",colors.innerEar||"#c99096"),
      scale:this.figureMaterial("scale",colors.scale||"#2f6581"),
      scaleLight:this.figureMaterial("scale-light",colors.scaleLight||"#91c7d3"),
      pearl:this.figureMaterial("pearl",colors.pearl||"#e8eef0"),
      horn:this.figureMaterial("horn",colors.horn||colors.leatherDark||"#44353c"),
      arcane:this.figureMaterial("arcane",colors.arcane||colors.gem||"#9a64d8"),
      dark:this.figureMaterial("dark","#1d1c20")
    };
    material.cape.backFaceCulling=false;
    material.capeDark.backFaceCulling=false;
    material.hair.backFaceCulling=false;
    material.tail.backFaceCulling=false;
    material.innerEar.backFaceCulling=false;
    material.scaleLight.backFaceCulling=false;
    material.tabard.backFaceCulling=false;
    material.pearl.backFaceCulling=false;
    material.gold.backFaceCulling=false;
    material.arcane.backFaceCulling=false;
    material.arcane.emissiveColor=this.figureColor(colors.arcaneEmissive||colors.arcane||colors.gem||"#9a64d8").scale(.72);
    material.arcane.specularColor=this.figureColor(colors.arcane||colors.gem||"#9a64d8");
    material.holy.backFaceCulling=false;
    material.holy.alpha=.72;
    material.holy.emissiveColor=this.figureColor(colors.holyEmissive||colors.holy||"#ffd86a").scale(.92);
    material.holy.specularColor=this.figureColor(colors.holy||"#ffd86a");

    const template=this.figureTemplates.get(signature);
    if(template){
      const start=performance.now();
      const entry=this.instantiateFigureTemplate(unit,template,figureParts,root,material,height,definition);
      this.figureBuildStats.templatesReused++;
      this.figureBuildStats.cloneMs+=performance.now()-start;
      return entry;
    }
    const geometryBuildStart=performance.now();
    const finish=(mesh,mat,pos=null,rotation=null,scaling=null,{castShadow=true,part=null}={})=>{
      const lower=part==='leftArm'?'leftForearm':part==='rightArm'?'rightForearm':null;
      if(lower&&figureParts[lower]&&pos&&pos[1]<figureParts[lower].metadata.figurePivot[1])part=lower;
      const parent=part?figureParts[part]||root:root;
      const pivot=parent===root?[0,0,0]:parent.metadata?.figurePivot||[0,0,0];
      mesh.parent=parent;
      mesh.material=mat;
      mesh.isPickable=false;
      mesh.receiveShadows=true;
      mesh.metadata={...(mesh.metadata||{}),kind:"unit-part",unitId:unit.id,figurePart:part,castShadow};
      if(pos)mesh.position.set(
        (pos[0]-pivot[0])*scale,
        (pos[1]-pivot[1])*scale,
        (pos[2]-pivot[2])*scale
      );
      if(rotation)mesh.rotation.set(rotation[0],rotation[1],rotation[2]);
      if(scaling)mesh.scaling.set(scaling[0],scaling[1],scaling[2]);
      meshes.push(mesh);
      return mesh;
    };
    const sphere=(name,diameter,mat,pos,scaling=null,segments=6,part=null)=>finish(
      BABYLON.MeshBuilder.CreateSphere(`${name}-${unit.id}`,{diameter:diameter*scale,segments},this.scene),
      mat,pos,null,scaling,{part}
    );
    const box=(name,size,mat,pos,rotation=null,part=null)=>finish(
      BABYLON.MeshBuilder.CreateBox(`${name}-${unit.id}`,{width:size[0]*scale,height:size[1]*scale,depth:size[2]*scale},this.scene),
      mat,pos,rotation,null,{part}
    );
    const cylinder=(name,heightValue,top,bottom,mat,pos,rotation=null,tessellation=6,part=null)=>finish(
      BABYLON.MeshBuilder.CreateCylinder(`${name}-${unit.id}`,{
        height:heightValue*scale,diameterTop:top*scale,diameterBottom:bottom*scale,tessellation
      },this.scene),
      mat,pos,rotation,null,{part}
    );
    const custom=(name,points,indices,mat,part=null)=>{
      const mesh=new BABYLON.Mesh(`${name}-${unit.id}`,this.scene);
      const positions=[];
      const pivot=part?figureParts[part]?.metadata?.figurePivot||[0,0,0]:[0,0,0];
      for(const point of points)positions.push(
        (point[0]-pivot[0])*scale,
        (point[1]-pivot[1])*scale,
        (point[2]-pivot[2])*scale
      );
      const normals=[];BABYLON.VertexData.ComputeNormals(positions,indices,normals);
      const data=new BABYLON.VertexData();data.positions=positions;data.indices=indices;data.normals=normals;data.applyToMesh(mesh);
      return finish(mesh,mat,null,null,null,{part});
    };
    const lionFace=(name,part,x,y,z,size)=>{
      sphere(`${name}-mane`,size,material.gold,[x,y,z],[1.08,1.04,.38],8,part);
      sphere(`${name}-face`,size*.66,material.armor,[x,y,z+size*.13],[.92,1.08,.34],8,part);
      sphere(`${name}-brow-l`,size*.23,material.gold,[x-size*.23,y+size*.13,z+size*.26],[.9,.42,.30],6,part);
      sphere(`${name}-brow-r`,size*.23,material.gold,[x+size*.23,y+size*.13,z+size*.26],[.9,.42,.30],6,part);
      sphere(`${name}-eye-l`,size*.075,material.dark,[x-size*.16,y+size*.04,z+size*.32],[1,.7,.42],5,part);
      sphere(`${name}-eye-r`,size*.075,material.dark,[x+size*.16,y+size*.04,z+size*.32],[1,.7,.42],5,part);
      sphere(`${name}-muzzle-l`,size*.18,material.gold,[x-size*.105,y-size*.15,z+size*.31],[1,.72,.38],6,part);
      sphere(`${name}-muzzle-r`,size*.18,material.gold,[x+size*.105,y-size*.15,z+size*.31],[1,.72,.38],6,part);
      sphere(`${name}-nose`,size*.095,material.steelDark,[x,y-size*.11,z+size*.44],[1,.72,.35],5,part);
      for(const side of [-1,1])
        sphere(`${name}-ear-${side}`,size*.19,material.gold,[x+side*size*.39,y+size*.27,z],[.72,.72,.38],6,part);
    };

    if(drake){
      const line=(name,a,b,d0,d1,mat,part,n=8)=>{
        const [dx,dy,dz]=b.map((value,i)=>value-a[i]);
        return cylinder(name,Math.hypot(dx,dy,dz),d1,d0,mat,a.map((v,i)=>(v+b[i])/2),
          [Math.atan2(dz,dy),0,Math.atan2(-dx,Math.hypot(dy,dz))],n,part);
      };
      const red=material.skin,scales=material.scale,dark=material.leatherDark,bone=material.pearl,obsidian=material.horn;
      sphere("dragon-thorax",1.42,red,[0,.97,.17],[.84,.61,1.40],14,"body");
      sphere("dragon-haunch",1.05,red,[0,.86,-.54],[1,.78,1.16],12,"body");
      sphere("dragon-belly",1.31,dark,[0,.76,.18],[.70,.52,1.33],12,"body");
      line("dragon-neck-base",[0,.94,.57],[0,1.41,.90],.91,.53,red,"head",10);
      line("dragon-neck-crest",[0,1.35,.53],[0,1.60,.91],.43,.38,scales,"head");
      sphere("dragon-skull",.74,red,[0,1.55,1.12],[.77,.64,1.02],10,"head");
      sphere("dragon-snouted-upper-jaw",.46,scales,[0,1.47,1.49],[.92,.57,1.17],8,"head");
      sphere("dragon-jaw",.47,dark,[0,1.37,1.44],[.87,.32,1.19],8,"jaw");
      for(const sign of [-1,1]){
        const front=sign<0?"leftArm":"rightArm",hind=sign<0?"leftLeg":"rightLeg",wing=sign<0?"leftWing":"rightWing";
        const v=(x,y,z)=>[sign*x,y,z];
        for(const [part,z,forward] of [[front,.57,true],[hind,-.58,false]]){
          const h=forward?1:.84;
          const hip=v(.40,h,z),knee=v(.69,.49,z+(forward?-.07:.22)),heel=v(.74,.15,z+(forward?.18:-.24)),pad=v(.76,.09,z+.25);
          sphere("dragon-shoulder",forward?.59:.66,scales,hip,[.84,1,1.16],10,part);
          line("dragon-upper-limb",hip,knee,.50,.31,red,part);
          line("dragon-lower-limb",knee,heel,.33,.21,red,part);
          line("dragon-foot-joint",heel,pad,.21,.26,dark,part);
          sphere("dragon-pad",.29,red,pad,[1.32,.60,1.45],8,part);
          for(const offset of [-.105,0,.105])line("dragon-foot-claw",v(.76+offset,.09,z+.34),v(.76+offset*1.17,.025,z+.55),.093,.015,bone,part,5);
        }
        const base=v(.40,1.20,.35),elbow=v(1.03,1.71,.23),wrist=v(1.66,1.82,.39);
        const tips=[v(2.41,1.67,.06),v(2.45,1.52,-.72),v(1.99,1.30,-1.38),v(1.29,1.14,-1.58),v(.61,1.03,-.83)];
        line("dragon-wing-arm",base,elbow,.32,.22,red,wing);
        line("dragon-wing-forearm",elbow,wrist,.22,.15,scales,wing);
        for(let j=0;j<tips.length;j++){
          line("dragon-wing-finger",wrist,tips[j],.115,.018,scales,wing,6);
          if(j===tips.length-1)continue;
          const a=tips[j],b=tips[j+1];
          const scallop=a.map((val,k)=>(val+b[k])*.44+wrist[k]*.12);
          scallop[1]-=.045;
          custom("dragon-wing-membrane",[wrist,a,scallop,b],sign>0?[0,1,2,0,2,3]:[0,2,1,0,3,2],j%2?material.capeDark:material.cape,wing);
        }
        custom("dragon-inner-wing",[base,elbow,wrist,tips[4],v(.46,1.02,-.30)],
          sign>0?[0,1,4,1,2,3,1,3,4]:[0,4,1,1,3,2,1,4,3],material.cape,wing);
        line("dragon-wing-thumb",wrist,v(1.73,1.95,.64),.115,.018,obsidian,wing,6);
        const brow=v(.267,1.59,1.23);
        sphere("dragon-eye",.111,material.arcane,brow,[.66,.61,1.20],7,"head");
        line("dragon-brow",v(.291,1.625,1.36),v(.27,1.685,1.10),.091,.142,scales,"head");
        line("dragon-crown-horn",v(.199,1.69,.91),v(.28,1.92,.76),.22,.12,obsidian,"head");
        line("dragon-crown-tip",v(.28,1.92,.76),v(.35,1.99,.54),.12,.012,bone,"head");
        for(let j=0;j<3;j++)line("dragon-jaw-tooth",v(.155,1.435,1.31+j*.092),v(.15,1.335,1.34+j*.092),.052,.006,bone,"head",5);
      }
      for(let i=0;i<6;i++){
        const z=.63-i*.26,y=1.29+.095*Math.sin(i*.56);
        line("dragon-spinal-scute",[0,y,z],[0,y+.30-i*.02,z-.14],.23-i*.015,.014,obsidian,"body",6);
      }
      line("dragon-tail-muscle",[0,.88,-.82],[0,.74,-1.30],.57,.43,red,"tail");
      line("dragon-tail-shaft",[0,.74,-1.30],[0,.68,-1.76],.43,.27,red,"tail");
      line("dragon-tail-extension",[0,.68,-1.76],[.11,.57,-2.24],.27,.16,scales,"tailTip");
      line("dragon-tail-whip",[.11,.57,-2.24],[.25,.66,-2.72],.17,.029,red,"tailTip");
      custom("dragon-tail-barb",[[.11,.58,-2.24],[.21,.95,-2.48],[.25,.66,-2.72],[.02,.66,-2.43],[.20,.65,-2.39]],
        [0,1,3,1,2,3,0,4,1,1,4,2,2,4,3,0,3,4],obsidian,"tailTip");
      const entry=this.batchFigureParts(unit,signature,root,figureParts,meshes,material,height,definition);
      this.figureBuildStats.templatesBuilt++;
      this.figureBuildStats.buildMs+=performance.now()-geometryBuildStart;
      return entry;
    }
    if(rocky){
      const rock=(name,position,dimensions,part,tilt=0,mat=material.armor)=>cylinder(
        name,dimensions[1],dimensions[0]*.75,dimensions[0],mat,position,[0,tilt,tilt*.3],5,part);
      sphere("lava-core",.60,material.arcane,[0,1.0,.045],[1.08,1.12,.88],7,"body");
      rock("stone-torso-upper",[0,1.17,0],[.84,.38],"body",.18,material.steelDark);
      rock("stone-torso-lower",[0,.70,0],[.61,.38],"body",-.24);
      rock("stone-head",[0,1.57,.08],[.43,.37],"head",.14,material.steelDark);
      box("magma-jaw",[.32,.055,.13],material.arcane,[0,1.50,.24],null,"head");
      for(const side of [-1,1]){
        const label=side===-1?"left":"right",arm=label+"Arm",leg=label+"Leg";
        box("ember-eye-"+label,[.10,.045,.08],material.arcane,[side*.10,1.63,.252],null,"head");
        rock("rock-shoulder-"+label,[side*.47,1.30,0],[.46,.37],arm,side*.33);
        rock("rock-arm-"+label,[side*.51,1.01,.05],[.31,.36],arm,side*.25,material.steelDark);
        sphere("rock-fist-"+label,.39,material.armor,[side*.52,.78,.14],[1,.83,1],5,arm);
        rock("rock-thigh-"+label,[side*.22,.51,0],[.38,.40],leg,side*.23,material.steelDark);
        rock("rock-foot-"+label,[side*.23,.16,.11],[.42,.29],leg,side*.21);
      }
      const entry=this.batchFigureParts(unit,signature,root,figureParts,meshes,material,height,definition);
      this.figureBuildStats.templatesBuilt++;
      this.figureBuildStats.buildMs+=performance.now()-geometryBuildStart;
      return entry;
    }
    if(woody){
      // The shared FIGURE pivots, material batching and pose lifecycle are
      // retained, but no humanoid face, clothes, weapons or cape is generated.
      // A tapered, faceted branch with uneven bark rings, in bind coordinates.
      const limb=(name,a,b,r0,r1,mat,part,n=7,seed=0)=>{
        const d=b.map((v,i)=>v-a[i]),len=Math.hypot(...d),w=d.map(v=>v/len);
        const helper=Math.abs(w[1])>.90?[1,0,0]:[0,1,0];
        const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        const raw=cross(helper,w),norm=Math.hypot(...raw),u=raw.map(v=>v/norm),v=cross(w,u),points=[],indices=[];
        const rings=[0,.45,1];
        for(const t of rings)for(let i=0;i<n;i++){
          const angle=i*2*Math.PI/n,rough=1+.13*Math.sin(i*4.7+seed+t*3),r=(r0+(r1-r0)*t)*rough;
          points.push(a.map((c,j)=>c+d[j]*t+r*(u[j]*Math.cos(angle)+v[j]*Math.sin(angle))));
        }
        for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){
          const j=(i+1)%n,l=k*n+i,m=k*n+j;indices.push(l,m,m+n,l,m+n,l+n);
        }
        for(let i=1;i<n-1;i++){indices.push(0,i+1,i);const k=(rings.length-1)*n;indices.push(k,k+i,k+i+1);}
        return custom(name,points,indices,mat,part);
      };
      const bark=material.skin,ridge=material.leather,groove=material.leatherDark,moss=material.hair,leaf=material.hairDark;
      limb("treant-trunk-base",[0,.42,0],[0,.94,-.025],.36,.43,bark,"body",9,2);
      limb("treant-trunk-chest",[0,.88,-.025],[0,1.39,-.06],.43,.31,bark,"body",9,3);
      // Broad gnarled torso with vertical ridges on the front AND the back.
      for(let i=0;i<10;i++){
        const a=i*Math.PI/5,c=Math.cos(a),z=Math.sin(a);
        limb(`treant-trunk-ridge-${i}`,[c*.32,.53,z*.32],[c*.43,.98,z*.43],.045,.075,i%3===0?groove:ridge,"body",5,i);
        limb(`treant-upper-ridge-${i}`,[c*.43,.98,z*.43],[c*.26,1.36,z*.26-.05],.068,.028,ridge,"body",5,i+4);
      }
      // The face grows out of the trunk: dark eye sockets, heavy brows, split bark jaw.
      limb("treant-head-stump",[0,1.15,.10],[0,1.63,.04],.28,.24,bark,"head",8,4);
      for(const side of [-1,1]){
        const tag=side<0?"l":"r";
        sphere(`treant-eye-socket-${tag}`,.19,material.dark,[side*.115,1.43,.298],[1,.57,.30],5,"head");
        sphere(`treant-eye-glow-${tag}`,.12,material.arcane,[side*.115,1.422,.33],[1,.40,.23],6,"head");
        limb(`treant-angry-brow-${tag}`,[side*.035,1.46,.345],[side*.24,1.54,.30],.045,.06,groove,"head",5,side);
        limb(`treant-cheek-bark-${tag}`,[side*.21,1.44,.24],[side*.095,1.20,.27],.072,.04,ridge,"head",5,side);
      }
      box("treant-mouth-fissure",[.23,.045,.035],material.dark,[0,1.255,.30],null,"head");
      limb("treant-split-jaw",[-.14,1.20,.23],[.13,1.21,.24],.07,.065,groove,"head",6,4);
      // Split crown branches and irregular foliage, not human hair.
      for(const [i,side,x,y,z] of [[0,-1,.46,1.84,-.07],[1,1,.39,1.93,-.13],[2,-1,.23,1.93,.16],[3,1,.21,1.75,.29],[4,1,.06,1.94,-.32]]){
        const tip=[side*x,y,z],base=[side*.10,1.48,.015],fork=[side*(x+.14),y-.06,z+.11];
        limb(`treant-crown-branch-${i}`,base,tip,.10,.018,ridge,"head",6,i);
        limb(`treant-crown-fork-${i}`,[side*x*.65,(y+1.48)/2,z*.65],fork,.055,.008,bark,"head",5,i+2);
        if(i!==2)sphere(`treant-canopy-${i}`,.30,i%2?moss:leaf,[side*x,y-.025,z],[1.15,.53,.97],5,"head");
      }
      for(const side of [-1,1]){
        const tag=side<0?"l":"r",arm=side<0?"leftArm":"rightArm",leg=side<0?"leftLeg":"rightLeg";
        const shoulder=[side*.43,1.24,0],elbow=[side*.67,.89,-.015],wrist=[side*.65,.48,.11];
        limb(`treant-shoulder-${tag}`,[side*.27,1.24,-.025],[side*.57,1.24,-.025],.25,.22,bark,arm,8,side);
        limb(`treant-upper-arm-${tag}`,shoulder,elbow,.22,.16,ridge,arm,7,side);
        limb(`treant-forearm-${tag}`,elbow,wrist,.17,.24,bark,arm,8,side+2);
        sphere(`treant-knot-${tag}`,.28,groove,[side*.71,.91,.13],[.63,1.02,.35],5,arm);
        limb(`treant-fist-${tag}`,wrist,[side*.64,.34,.13],.22,.18,ridge,arm,7,side);
        for(let i=0;i<3;i++){
          const x=side*(.50+i*.13);
          limb(`treant-claw-${tag}-${i}`,[x,.43,.20],[x+side*.02,.24,.29],.067,.034,bark,arm,5,i);
          limb(`treant-arm-ridge-${tag}-${i}`,[side*(.53+i*.055),1.14,.13],[side*(.52+i*.055),.53,.24],.028,.044,groove,arm,5,i);
        }
        limb(`treant-shoulder-branch-${tag}`,[side*.38,1.30,-.12],[side*.71,1.64,-.18],.105,.023,ridge,arm,6,side);
        limb(`treant-shoulder-twig-${tag}`,[side*.60,1.50,-.16],[side*.79,1.58,.01],.050,.008,bark,arm,5,side);
        sphere(`treant-moss-shoulder-${tag}`,.41,moss,[side*.49,1.36,-.05],[1.13,.38,1.02],5,arm);
        // Short, heavy legs with flared roots instead of trousers and boots.
        limb(`treant-root-thigh-${tag}`,[side*.22,.76,0],[side*.30,.35,-.025],.24,.17,bark,leg,8,side);
        limb(`treant-root-shin-${tag}`,[side*.30,.38,-.025],[side*.31,.12,.03],.17,.24,ridge,leg,8,side);
        for(let i=0;i<4;i++){
          const angle=-.80+i*.83,dx=side*Math.sin(angle)*.24,dz=Math.cos(angle)*.31;
          limb(`treant-foot-root-${tag}-${i}`,[side*.31,.16,.02],[side*.31+dx,.055,.02+dz],.12,.025,bark,leg,6,i+side);
        }
        limb(`treant-heel-root-${tag}`,[side*.31,.17,-.03],[side*.45,.06,-.32],.14,.024,ridge,leg,6,side);
        sphere(`treant-moss-hip-${tag}`,.28,leaf,[side*.26,.69,-.20],[1.0,.50,.68],5,"body");
        limb(`treant-back-branch-${tag}`,[side*.17,1.03,-.30],[side*.47,1.62,-.37],.10,.026,ridge,"body",6,side);
        sphere(`treant-back-canopy-${tag}`,.36,moss,[side*.37,1.53,-.34],[1.05,.44,1],5,"body");
      }
      const entry=this.batchFigureParts(unit,signature,root,figureParts,meshes,material,height,definition);
      this.figureBuildStats.buildMs+=performance.now()-geometryBuildStart;
      return entry;
    }
    // Head: keep the face simple, spend geometry on silhouette instead of features.
    sphere("figure-head",.33,material.skin,[0,1.54,.015],[.92,1.02,.88],6,"head");
    sphere("figure-hair-cap",.36,material.hair,[0,1.615,-.025],[1.03,.78,.98],6,"head");
    sphere("figure-hair-back",.30,material.hairDark,[0,1.46,-.12],[1.08,1.65,.76],5,"head");

    // Angular fringe and side locks make the head read as hair rather than a helmet.
    if(!figure.soldierHelm)box("figure-bang-l",[.07,.24,.055],material.hair,[-.085,1.57,.145],[.18,0,-.28],"head");
    if(!figure.soldierHelm)box("figure-bang-c",[.06,.22,.05],material.hair,[0,1.575,.155],[.12,0,.06],"head");
    if(!figure.soldierHelm)box("figure-bang-r",[.065,.23,.052],material.hair,[.075,1.565,.145],[.18,0,.26],"head");
    box("figure-side-lock-l",[.055,.36,.06],material.hair,[-.165,1.43,.035],[0,0,-.10],"head");
    box("figure-side-lock-r",[.055,.31,.06],material.hair,[.165,1.45,.035],[0,0,.13],"head");

    if(figure.messyHair){
      box("figure-messy-lock-l",[.055,.24,.052],material.hairDark,[-.13,1.50,.12],[.12,0,-.38],"head");
      box("figure-messy-lock-r",[.052,.21,.050],material.hairDark,[.13,1.49,.12],[.10,0,.34],"head");
      box("figure-messy-back-l",[.060,.28,.055],material.hairDark,[-.12,1.40,-.12],[.20,0,-.16],"hairBack");
      box("figure-messy-back-r",[.060,.25,.055],material.hairDark,[.12,1.41,-.12],[-.16,0,.14],"hairBack");
    }

    if(figure.braid!==false){
      for(let i=0;i<6;i++){
        const t=i/5,offset=Math.sin(t*Math.PI)*.018;
        cylinder(`figure-braid-${i}`,.12,.105-i*.006,.115-i*.006,material.hair,[.17+offset,1.34-t*.61,.09+t*.018],[0,0,-.18],6,"braid");
      }
      cylinder("figure-braid-tie",.055,.075,.075,material.leather,[.17,.71,.11],[0,0,-.18],6,"braid");
    }

    // Helmets obscure the eyes, not the entire face. Keep the lower face intact.
    if(!figure.soldierHelm){
      sphere("figure-eye-l",.032,material.eye,[-.055,1.545,.158],[1,.62,.40],4,"head");
      sphere("figure-eye-r",.032,material.eye,[.055,1.545,.158],[1,.62,.40],4,"head");
    }
    if(figure.friendlySmile&&!figure.soldierHelm){
      // A subtle curved smile; local head coordinates let it follow HURT,
      // IDLE and WALK without a second facial-animation system.
      const smilePoints=[[-.068,1.453,.181],[-.036,1.442,.190],[0,1.437,.194],[.036,1.442,.190],[.068,1.453,.181]].map(p=>localPoint("head",p));
      const smile=BABYLON.MeshBuilder.CreateTube(`figure-smile-${unit.id}`,{
        path:smilePoints,radius:.008*scale,tessellation:5,cap:BABYLON.Mesh.CAP_ALL
      },this.scene);
      finish(smile,material.hairDark,null,null,null,{part:"head",castShadow:false});
    }
    if(figure.soldierHelm){
      // Plain issued sallet, projecting visor and rear/side neck plates.
      sphere("figure-infantry-helm-dome",.42,material.armor,[0,1.685,-.015],[1.08,.72,1.00],9,"head");
      cylinder("figure-infantry-helm-crown",.12,.36,.38,material.armor,[0,1.66,-.020],null,10,"head");
      custom("figure-infantry-helm-visor",[
        [-.215,1.585,.11],[.215,1.585,.11],[.18,1.515,.245],[-.18,1.515,.245]
      ],[0,2,1,0,3,2,1,2,0,2,3,0],material.armor,"head");
      box("figure-infantry-helm-visor-dark",[.28,.035,.020],material.steelDark,[0,1.520,.195],[.28,0,0],"head");
      for(const side of [-1,1]){
        const t=side<0?"l":"r";
        box(`figure-infantry-helm-neck-${t}`,[.070,.16,.20],material.armor,[side*.181,1.457,-.082],[0,side*.11,side*.09],"head");
        sphere(`figure-infantry-helm-rivet-${t}`,.030,material.metal,[side*.185,1.59,.130],[.70,.70,.46],5,"head");
      }
      // The visible nose and mouth are simple geometry; no glowing or painted eyes.
      sphere("figure-infantry-nose",.038,material.skin,[0,1.466,.180],[.62,.75,1.0],6,"head");
      box("figure-infantry-mouth",[.057,.012,.010],material.hairDark,[0,1.426,.172],null,"head");
    }

    if(figure.pointedEars){
      custom("figure-ear-l",[[-.155,1.57,.02],[-.33,1.60,.015],[-.165,1.48,.025]],[0,1,2],material.skin,"head");
      custom("figure-ear-r",[[.155,1.57,.02],[.33,1.60,.015],[.165,1.48,.025]],[0,2,1],material.skin,"head");
    }

    if(figure.demonHorns){
      const horn=(side)=>{
        const points=[
          [side*.105,1.69,-.055],[side*.155,1.77,-.070],[side*.235,1.79,-.050],
          [side*.285,1.73,-.020],[side*.275,1.65,.015],[side*.215,1.61,.035]
        ].map(point=>localPoint("head",point));
        const mesh=BABYLON.MeshBuilder.CreateTube(`figure-demon-horn-${side<0?"l":"r"}-${unit.id}`,{path:points,radius:.032*scale,tessellation:7,cap:BABYLON.Mesh.CAP_ALL},this.scene);
        finish(mesh,material.horn,null,null,null,{part:"head"});
        cylinder(`figure-demon-horn-band-${side<0?"l":"r"}`,.040,.080,.080,material.metal,[side*.232,1.775,-.047],[Math.PI/2,0,0],8,"head");
      };
      horn(-1);horn(1);
    }

    if(figure.seaFinEars){
      custom("figure-sea-fin-ear-l",[[-.155,1.57,.015],[-.30,1.68,-.005],[-.28,1.54,.015],[-.31,1.45,.005]],[0,1,2,0,2,3],material.scaleLight,"head");
      custom("figure-sea-fin-ear-r",[[.155,1.57,.015],[.30,1.68,-.005],[.28,1.54,.015],[.31,1.45,.005]],[0,2,1,0,3,2],material.scaleLight,"head");
      sphere("figure-sea-ear-gem-l",.052,material.gem,[-.185,1.56,.055],[.65,1,.45],6,"head");
      sphere("figure-sea-ear-gem-r",.052,material.gem,[.185,1.56,.055],[.65,1,.45],6,"head");
    }

    if(figure.catEars){
      custom("figure-cat-ear-l",[[-.18,1.67,-.015],[-.10,1.88,-.02],[-.02,1.67,-.015]],[0,1,2],material.hair,"head");
      custom("figure-cat-ear-r",[[.02,1.67,-.015],[.10,1.88,-.02],[.18,1.67,-.015]],[0,1,2],material.hair,"head");
      custom("figure-cat-ear-inner-l",[[-.145,1.69,.01],[-.10,1.82,.005],[-.055,1.69,.01]],[0,1,2],material.innerEar,"head");
      custom("figure-cat-ear-inner-r",[[.055,1.69,.01],[.10,1.82,.005],[.145,1.69,.01]],[0,1,2],material.innerEar,"head");
      box("figure-cat-ear-ribbon-l",[.085,.045,.035],material.accent,[-.17,1.68,.055],[.06,0,-.20],"head");
      box("figure-cat-ear-ribbon-r",[.085,.045,.035],material.accent,[.17,1.68,.055],[-.06,0,.20],"head");
    }

    if(figure.midHair){
      const xs=[-.20,-.10,0,.10,.20];
      for(let i=0;i<xs.length;i++){
        const x=xs[i],outer=Math.abs(x)>.15;
        cylinder(`figure-mid-hair-${i}`,outer?.46:.54,.07,.10,material.hairDark,[x,1.27,-.14],[0,0,x*.30],6,"hairBack");
      }
    }

    if(figure.longHair){
      const strandX=[-.24,-.14,-.05,.05,.14,.24];
      for(let i=0;i<strandX.length;i++){
        const x=strandX[i],outer=Math.abs(x)>.18;
        cylinder(`figure-long-hair-${i}`,outer?.78:.88,.075,.11,material.hairDark,[x,1.08,-.15],[0,0,x*.32],6,"hairBack");
      }
      box("figure-long-hair-back",[.46,.52,.10],material.hair,[0,1.22,-.145],[.10,0,0],"hairBack");
    }
    if(figure.arenaBraidedCrown){
      // Small linked braid segments follow the crown above the brow; the loose
      // rear hair remains on the existing hairBack pivot for walk/death motion.
      for(let i=0;i<8;i++){
        const t=i/7,x=-.205+t*.410,y=1.695+Math.sin(t*Math.PI)*.035;
        cylinder(`figure-arena-crown-braid-${i}`,.075,.060,.064,material.hair,
          [x,y,.118],[0,0,(t-.5)*.72],7,"head");
      }
      sphere("figure-arena-braid-clasp",.050,material.gold,[.205,1.655,.12],[.9,.8,.5],6,"head");
    }
    if(figure.elfHairVines){
      // Reusable elven ceremonial hair ornaments; attached to the same head
      // and long-hair pivots as the rest of the procedural hairstyle.
      for(const side of [-1,1]){
        const tag=side<0?"l":"r";
        for(let i=0;i<4;i++){
          const x=side*(.070+i*.038),y=1.716-i*.012;
          sphere(`figure-elf-hair-leaf-${tag}-${i}`,.047,material.gold,[x,y,.015+i*.008],[.65,.35,1.25],5,"head");
        }
        sphere(`figure-elf-hair-gem-${tag}`,.043,material.gem,[side*.17,1.69,.09],[.65,.8,.40],7,"head");
      }
      box("figure-elf-braided-clasp",[.085,.042,.055],material.gold,[.19,1.01,.105],[0,0,.18],"braid");
    }

    if(figure.moonPriestessAttire){
      // Data-driven forest-priestess costume, attached to the EXISTING
      // articulated head/body/arms. No per-hero mesh engine or detached prop.
      for(const side of [-1,1]){
        const tag=side<0?'l':'r',arm=side<0?'leftArm':'rightArm';
        sphere(`figure-moon-shoulder-pelt-${tag}`,.28,material.leather,
          [side*.29,1.32,-.016],[1.22,.72,1.30],8,arm);
        sphere(`figure-moon-shoulder-fur-${tag}`,.22,material.tabard,
          [side*.34,1.28,.078],[.94,.52,.90],7,arm);
        for(let k=0;k<4;k++)sphere(`figure-moon-pelt-spot-${tag}-${k}`,.065,material.dark,
          [side*(.26+(k%2)*.065),1.33-Math.floor(k/2)*.07,.175],
          [.90,.48,.31],5,arm);
        for(let j=0;j<3;j++){
          const x=side*(.17+j*.065),y=1.77+j*.075;
          box(`figure-moon-crest-feather-${tag}-${j}`,[.032,.21,.024],
            j%2?material.gold:material.pearl,[x,y,-.015],
            [0,0,side*(.20+j*.14)],'head');
        }
      }
      // A slim luminous lunar tiara around the forehead, not a halo.
      const moonBand=BABYLON.MeshBuilder.CreateTorus(`figure-moon-circlet-${unit.id}`,
        {diameter:.37*scale,thickness:.017*scale,tessellation:20},this.scene);
      finish(moonBand,material.gold,[0,1.665,.005],[Math.PI/2,0,0],null,{part:'head'});
      sphere('figure-moon-forehead-stone',.068,material.pearl,[0,1.665,.163],
        [.72,1,.50],8,'head');
      for(const side of [-1,1]){
        box(`figure-moon-belt-leaf-${side}`,[.12,.29,.032],material.tabard,
          [side*.18,.74,.20],[.12,0,side*.13],'skirt');
        sphere(`figure-moon-belt-bead-${side}`,.048,material.gold,
          [side*.18,.86,.23],[.75,.80,.45],6,'body');
      }
    }

    if(figure.hairRibbon){
      box("figure-hair-ribbon-knot",[.15,.10,.08],material.accent,[-.19,1.54,-.10],[0,.18,.12],"hairBack");
      box("figure-hair-ribbon-tail-a",[.065,.40,.035],material.accent,[-.23,1.32,-.12],[.18,0,.15],"hairBack");
      box("figure-hair-ribbon-tail-b",[.065,.36,.035],material.accent,[-.13,1.34,-.13],[-.12,0,-.10],"hairBack");
    }

    if(figure.ceremonialHairRibbon){
      box("figure-ceremonial-hair-bow",[.18,.10,.055],material.accent,[-.22,1.62,-.10],[0,.18,-.28],"head");
      box("figure-ceremonial-hair-streamer-l",[.062,.36,.030],material.accent,[-.25,1.37,-.13],[.14,0,-.12],"hairBack");
      box("figure-ceremonial-hair-streamer-r",[.056,.31,.029],material.accent,[-.16,1.40,-.13],[-.10,0,.09],"hairBack");
      sphere("figure-ceremonial-hair-clasp",.053,material.gold,[-.20,1.65,-.08],[.7,.7,.55],6,"head");
    }

    if(figure.hood){
      const hood=BABYLON.MeshBuilder.CreateTorus(`figure-hood-${unit.id}`,{diameter:.43*scale,thickness:.085*scale,tessellation:12},this.scene);
      finish(hood,material.cape,[0,1.46,-.13],[Math.PI/2,0,0],[1.08,.84,.68],{part:"cape"});
      box("figure-hood-fold",[.40,.16,.12],material.capeDark,[0,1.35,-.15],[.12,0,0],"cape");
    }

    if(figure.witchHat){
      // Broad-brim witch silhouette for senior arcane casters. The entire hat is
      // attached to the head pivot so casting, recoil and death keep it aligned.
      const brim=BABYLON.MeshBuilder.CreateTorus(`figure-witch-hat-brim-${unit.id}`,{diameter:.92*scale,thickness:.036*scale,tessellation:22},this.scene);
      finish(brim,material.cape,[0,1.72,-.020],[Math.PI/2,0,0],[1.16,.38,1.00],{part:"head"});
      cylinder("figure-witch-hat-crown",.34,.16,.23,material.cape,[0,1.86,-.025],[0,0,-.08],12,"head");
      cylinder("figure-witch-hat-tip",.32,.02,.15,material.cape,[.06,2.08,-.035],[0,0,.32],12,"head");
      box("figure-witch-hat-band",[.29,.040,.19],material.gold,[0,1.73,.07],[0,0,0],"head");
      sphere("figure-witch-hat-gem",.055,material.gem,[.135,1.73,.145],[.70,.95,.42],6,"head");
      box("figure-witch-hat-chain",[.016,.18,.016],material.gold,[.26,1.67,.03],[.10,0,.08],"head");
      sphere("figure-witch-hat-charm",.045,material.gem,[.285,1.55,.045],[.60,.95,.38],5,"head");
    }

    // Tapered torso gives a readable shoulder/waist silhouette at tactical zoom.
    // Some armour sets (for example a fitted scale cuirass) are the torso garment
    // themselves and must not reveal the generic shirt/vest underneath.
    const cropped=figure.croppedTop===true;
    const replaceBaseTorso=figure.replaceBaseTorso===true;
    if(!replaceBaseTorso){
      cylinder("figure-blouse",cropped?.30:.43,.43,.31,material.shirt,[0,cropped?1.24:1.17,0],null,6,"body");
      cylinder("figure-vest",cropped?.27:.36,.38,.29,material.leather,[0,cropped?1.235:1.15,.018],null,6,"body");
      if(cropped)cylinder("figure-midriff",.18,.30,.29,material.skin,[0,1.01,.015],null,7,"body");
      cylinder("figure-waist",.16,.29,.34,material.leatherDark,[0,.94,.005],null,6,"body");
    }

    if(figure.chainmail){
      cylinder("figure-chainmail-torso",.47,.405,.315,material.chainmail,[0,1.15,.012],null,10,"body");
      cylinder("figure-chainmail-skirt",.30,.345,.375,material.chainmail,[0,.80,.006],null,10,"body");
    }

    box("figure-belt",[.44,.07,.27],material.leather,[0,.96,.015],null,"body");
    box("figure-buckle",[.068,.064,.035],material.metal,[0,.96,.16],null,"body");
    box("figure-pouch",[.13,.16,.08],material.leather,[.20,.87,.12],[0,.08,.04],"body");
    sphere("figure-clasp",.075,material.metal,[-.19,1.36,.11],[1,.70,.45],5,"body");

    if(figure.chestHarness){
      box("figure-harness-a",[.048,.56,.032],material.leatherDark,[-.085,1.18,.158],[0,0,-.43],"body");
      box("figure-harness-b",[.048,.56,.032],material.leather,[.085,1.18,.162],[0,0,.43],"body");
      sphere("figure-harness-ring",.070,material.metal,[0,1.10,.18],[1,.38,.38],7,"body");
    }

    if(figure.beltDetail){
      box("figure-belt-low",[.47,.050,.285],material.leatherDark,[0,.885,.018],[0,0,.035],"body");
      box("figure-belt-low-buckle",[.060,.060,.035],material.metal,[-.095,.885,.17],[0,0,.04],"body");
    }

    if(figure.waistPouches){
      box("figure-waist-pouch-l",[.13,.16,.085],material.leather,[-.235,.84,.085],[0,.08,-.05],"body");
      box("figure-waist-pouch-r",[.13,.15,.080],material.leather,[.235,.85,.08],[0,-.08,.05],"body");
      box("figure-waist-pouch-flap-l",[.115,.045,.095],material.leatherDark,[-.235,.905,.09],[.10,0,0],"body");
      box("figure-waist-pouch-flap-r",[.115,.045,.090],material.leatherDark,[.235,.91,.085],[.10,0,0],"body");
    }

    if(figure.scholarGear){
      // Grimoire + writing-case silhouette, kept as a reusable mage equipment set.
      box("figure-scholar-book",[.17,.29,.075],material.dark,[.245,.79,.105],[0,-.08,.04],"body");
      box("figure-scholar-book-band-a",[.18,.028,.082],material.gold,[.245,.88,.11],[0,-.08,.04],"body");
      box("figure-scholar-book-band-b",[.18,.028,.082],material.gold,[.245,.70,.11],[0,-.08,.04],"body");
      box("figure-scholar-book-spine",[.028,.26,.082],material.gold,[.18,.79,.11],[0,-.08,.04],"body");
      sphere("figure-scholar-book-gem",.050,material.gem,[.255,.79,.155],[.72,1,.42],6,"body");
      box("figure-scholar-pouch",[.13,.17,.085],material.leatherDark,[-.23,.82,.085],[0,.08,-.04],"body");
      sphere("figure-scholar-charm",.042,material.arcane,[-.19,.70,.15],[.65,1,.40],6,"body");
    }

    if(figure.pendant){
      cylinder("figure-pendant-chain",.18,.012,.012,material.metal,[0,1.34,.165],[0,0,0],6,"body");
      sphere("figure-pendant-gem",.070,material.gem,[0,1.23,.185],[.72,1.0,.45],6,"body");
    }

    if(figure.neckAccessory){
      const choker=BABYLON.MeshBuilder.CreateTorus(`figure-choker-${unit.id}`,{diameter:.24*scale,thickness:.025*scale,tessellation:12},this.scene);
      finish(choker,material.leatherDark,[0,1.405,.01],[Math.PI/2,0,0],[1,.80,.85],{part:"body"});
      sphere("figure-neck-gem",.052,material.gem,[0,1.385,.145],[.70,1.0,.42],5,"body");
    }

    if(figure.corsetDetail){
      box("figure-corset-center",[.055,.33,.030],material.accent,[0,1.145,.177],null,"body");
      box("figure-corset-l",[.040,.30,.028],material.leatherDark,[-.13,1.14,.165],[0,0,-.08],"body");
      box("figure-corset-r",[.040,.30,.028],material.leatherDark,[.13,1.14,.165],[0,0,.08],"body");
      for(let i=0;i<3;i++)sphere(`figure-corset-stud-${i}`,.025,material.metal,[0,1.06+i*.075,.195],[.65,.65,.38],5,"body");
    }

    if(figure.thiefGear){
      box("figure-thief-cross-strap-a",[.055,.58,.035],material.leatherDark,[-.075,1.17,.16],[0,0,-.48],"body");
      box("figure-thief-cross-strap-b",[.055,.54,.035],material.leather,[.09,1.16,.165],[0,0,.48],"body");
      box("figure-thief-belt-low",[.48,.055,.285],material.leatherDark,[0,.875,.02],[0,0,.04],"body");
      box("figure-thief-pouch-l",[.14,.18,.09],material.leather,[-.24,.82,.08],[0,.08,-.05],"body");
      box("figure-thief-pouch-r",[.13,.16,.08],material.leather,[.24,.84,.07],[0,-.08,.05],"body");
      sphere("figure-thief-charm",.055,material.gem,[.13,.88,.17],[.70,1.05,.42],5,"body");
    }

    if(figure.upperBreastplate){
      custom("figure-upper-breastplate",[
        [-.215,1.37,.185],[.215,1.37,.185],[.185,1.18,.195],[-.185,1.18,.195],
        [-.17,1.39,.105],[.17,1.39,.105],[.15,1.18,.115],[-.15,1.18,.115]
      ],[
        0,2,1,0,3,2,
        4,5,6,4,6,7,
        0,4,7,0,7,3,
        1,2,6,1,6,5,
        0,1,5,0,5,4,
        3,7,6,3,6,2
      ],material.armor,"body");
      box("figure-upper-breastplate-ridge",[.038,.165,.026],material.steelDark,[0,1.275,.205],null,"body");
      box("figure-upper-breastplate-strap-l",[.045,.30,.025],material.leatherDark,[-.175,1.29,.198],[0,0,-.12],"body");
      box("figure-upper-breastplate-strap-r",[.045,.30,.025],material.leatherDark,[.175,1.29,.198],[0,0,.12],"body");
    }

    if(figure.elfCourtArmor){
      // Gold-framed green-and-ivory armour is a reusable elven court style.
      // All panels use existing torso/arm roots; no extra state or renderer.
      box("figure-elf-cuirass-collar",[.32,.038,.045],material.gold,[0,1.39,.125],null,"body");
      box("figure-elf-cuirass-center",[.044,.33,.029],material.gold,[0,1.18,.210],null,"body");
      sphere("figure-elf-heart-gem",.072,material.gem,[0,1.325,.229],[.72,1.12,.43],8,"body");
      for(const side of [-1,1]){
        const tag=side<0?"l":"r";
        box(`figure-elf-cuirass-edge-${tag}`,[.030,.29,.035],material.gold,[side*.175,1.235,.163],[0,0,-side*.20],"body");
        box(`figure-elf-cuirass-chevrons-${tag}`,[.17,.026,.034],material.gold,[side*.100,1.08,.211],[0,0,side*.24],"body");
        sphere(`figure-elf-shoulder-jewel-${tag}`,.075,material.gem,[side*.30,1.34,.108],[.78,.70,.50],7,tag==="l"?"leftArm":"rightArm");
        box(`figure-elf-arm-scroll-${tag}`,[.145,.026,.030],material.gold,[side*.29,1.205,.133],[0,0,side*.15],tag==="l"?"leftArm":"rightArm");
      }
      box("figure-elf-waist-crest",[.23,.068,.032],material.gold,[0,.95,.160],null,"body");
      sphere("figure-elf-waist-emerald",.064,material.gem,[0,.951,.194],[.85,.85,.45],7,"body");
    }

    if(figure.shellCarapace){
      sphere("figure-shell-carapace",.78,material.scale,[0,1.17,-.20],[.94,.91,.47],12,"body");
      sphere("figure-shell-ridge",.70,material.armor,[0,1.17,-.30],[.96,.87,.20],12,"body");
      for(const side of [-1,1]){
        sphere(`figure-shell-shoulder-${side}`, .33,material.scaleLight,[side*.29,1.36,-.035],[1.0,.62,.90],8,side<0?"leftArm":"rightArm");
        for(let i=0;i<3;i++)box(`figure-shell-seam-${side}-${i}`,[.21,.026,.030],material.scaleLight,[side*.12,1.39-i*.17,-.375],[0,0,side*(.24+i*.10)],"body");
      }
    }
    if(figure.scaleArmor){
      cylinder("figure-scale-cuirass",.36,.395,.305,material.scale,[0,1.18,.028],null,10,"body");
      cylinder("figure-scale-waist",.23,.305,.315,material.scaleLight,[0,.97,.022],null,10,"body");
      box("figure-scale-gold-spine",[.038,.34,.028],material.gold,[0,1.18,.206],null,"body");
      box("figure-scale-neck-trim",[.31,.035,.032],material.gold,[0,1.37,.17],null,"body");
      box("figure-scale-waist-trim",[.34,.035,.030],material.gold,[0,1.00,.17],null,"body");
      const scaleRows=[
        {y:1.31,xs:[-.15,-.075,0,.075,.15]},
        {y:1.23,xs:[-.18,-.09,0,.09,.18]},
        {y:1.15,xs:[-.15,-.075,0,.075,.15]},
        {y:1.07,xs:[-.12,-.04,.04,.12]}
      ];
      let seaScaleIndex=0;
      for(const row of scaleRows)for(const x of row.xs){
        sphere(`figure-scale-tile-${seaScaleIndex++}`,.085,seaScaleIndex%2?material.scaleLight:material.scale,[x,row.y,.195],[.85,.48,.28],5,"body");
      }
      sphere("figure-scale-chest-gem",.075,material.gem,[0,1.34,.215],[.72,1,.40],7,"body");
    }

    if(figure.arenaGladiatorArmor){
      // Lion-faced bronze shoulder guards, waist crest and knee guards are
      // assembled from the same shared FIGURE primitives and animated pivots.
      for(const side of [-1,1]){
        const tag=side<0?"l":"r",arm=side<0?"leftArm":"rightArm",leg=side<0?"leftLeg":"rightLeg";
        sphere(`figure-arena-pauldron-${tag}`,.265,material.armor,[side*.305,1.315,.012],[1.18,.62,.88],8,arm);
        box(`figure-arena-pauldron-rim-${tag}`,[.23,.032,.18],material.gold,[side*.315,1.275,.095],[0,0,side*.08],arm);
        lionFace(`figure-arena-lion-shoulder-${tag}`,arm,side*.305,1.315,.105,.135);
        box(`figure-arena-greave-${tag}`,[.18,.30,.085],material.armor,[side*.115,.305,.112],[0,0,-side*.02],leg);
        box(`figure-arena-greave-edge-${tag}`,[.19,.028,.095],material.gold,[side*.115,.455,.125],[0,0,-side*.02],leg);
        sphere(`figure-arena-knee-disc-${tag}`,.18,material.armor,[side*.115,.505,.145],[1.08,.82,.40],7,leg);
        lionFace(`figure-arena-lion-knee-${tag}`,leg,side*.115,.505,.205,.085);
      }
      sphere("figure-arena-chest-medallion",.115,material.gold,[0,1.335,.225],[1,.90,.35],8,"body");
      lionFace("figure-arena-lion-chest","body",0,1.335,.265,.080);
      lionFace("figure-arena-lion-belt","body",0,.955,.205,.125);
      for(const side of [-1,1]){
        const arm=side<0?"leftArm":"rightArm",x=side*.295;
        cylinder(`figure-arena-bracer-${side}`,.25,.145,.13,material.armor,[x,.945,.035],[0,0,side*.04],8,arm);
        cylinder(`figure-arena-bracer-rim-${side}`,.045,.155,.15,material.gold,[x,1.065,.04],[0,0,side*.04],8,arm);
        box(`figure-arena-thigh-strap-${side}`,[.22,.055,.20],material.leather,[side*.115,.69,.035],[0,0,-side*.025],side<0?"leftLeg":"rightLeg");
        box(`figure-arena-thigh-gold-${side}`,[.23,.025,.205],material.gold,[side*.115,.72,.04],[0,0,-side*.025],side<0?"leftLeg":"rightLeg");
      }
    }

    if(figure.militaryTabard){
      // Field uniform: small plain ivory tunic over chainmail, red central stripe.
      // Low segment count keeps mass infantry cheap in tactical view.
      cylinder("figure-infantry-surcoat",.37,.415,.305,material.tabard,[0,1.18,.025],null,8,"body");
      box("figure-infantry-front-stripe",[.075,.37,.027],material.accent,[0,1.18,.193],null,"body");
      box("figure-infantry-shoulder-seam-l",[.075,.14,.040],material.tabard,[-.213,1.34,.045],[0,0,-.18],"body");
      box("figure-infantry-shoulder-seam-r",[.075,.14,.040],material.tabard,[.213,1.34,.045],[0,0,.18],"body");
    }

    if(figure.celestialAttire){
      // Bodice and independent layered cloth. No generic heavy-armour shell.
      cylinder("figure-celestial-bodice",.43,.39,.30,material.tabard,[0,1.18,.02],null,10,"body");
      cylinder("figure-celestial-waist",.23,.29,.29,material.tabard,[0,.97,.02],null,9,"body");
      for(const side of [-1,1]){
        const label=side<0?"l":"r";
        box(`figure-celestial-corset-line-${label}`,[.026,.37,.025],material.gold,[side*.12,1.16,.177],[0,0,side*.20],"body");
        sphere(`figure-celestial-shoulder-gem-${label}`,.065,material.gem,[side*.22,1.39,.135],[.70,.80,.43],6,"body");
        box(`figure-celestial-harness-${label}`,[.026,.41,.024],material.gold,[side*.165,1.17,.177],[0,0,-side*.26],"body");
        box(`figure-celestial-sleeve-band-${label}`,[.14,.035,.12],material.gold,[side*.28,1.16,.075],null,side<0?"leftArm":"rightArm");
      }
      sphere("figure-celestial-bodice-crystal",.085,material.gem,[0,1.31,.205],[.74,1,.40],7,"body");
      box("figure-celestial-center-ornament",[.027,.27,.025],material.gold,[0,1.12,.206],null,"body");
      sphere("figure-celestial-belt-gem",.066,material.gem,[0,.965,.184],[.75,.75,.45],7,"body");
    }

    if(figure.mediumPlate){
      sphere("figure-medium-pauldron-l",.24,material.armor,[-.29,1.31,-.004],[1.15,.48,.95],6,"leftArm");
      sphere("figure-medium-pauldron-r",.22,material.armor,[.29,1.31,-.004],[1.08,.44,.92],6,"rightArm");
      box("figure-medium-pauldron-edge-l",[.19,.025,.16],material.steelDark,[-.31,1.29,.055],[0,0,-.10],"leftArm");
      box("figure-medium-pauldron-edge-r",[.18,.025,.15],material.steelDark,[.31,1.29,.055],[0,0,.10],"rightArm");
    }

    if(figure.heavyArmor){
      cylinder("figure-chest-plate",.38,.42,.34,material.armor,[0,1.18,.025],null,8,"body");
      box("figure-chest-gold-trim",[.31,.055,.305],material.gold,[0,1.24,.08],null,"body");
      sphere("figure-pauldron-l",.27,material.armor,[-.285,1.31,-.005],[1.18,.62,1.02],6,"leftArm");
      sphere("figure-pauldron-r",.27,material.armor,[.285,1.31,-.005],[1.18,.62,1.02],6,"rightArm");
      box("figure-pauldron-gold-l",[.17,.035,.19],material.gold,[-.31,1.34,.025],[0,0,-.12],"leftArm");
      box("figure-pauldron-gold-r",[.17,.035,.19],material.gold,[.31,1.34,.025],[0,0,.12],"rightArm");
      if(figure.armorTrim){
        box("figure-armor-center-ridge",[.060,.30,.035],material.gold,[0,1.18,.195],null,"body");
        sphere("figure-armor-brooch",.085,material.holy,[0,1.34,.205],[.85,.85,.40],7,"body");
        box("figure-pauldron-ridge-l",[.22,.025,.16],material.gold,[-.295,1.285,.10],[0,0,-.13],"leftArm");
        box("figure-pauldron-ridge-r",[.22,.025,.16],material.gold,[.295,1.285,.10],[0,0,.13],"rightArm");
      }
    }

    // Sleeves taper into bracers; bare-arm outfits swap the shared sleeve material
    // for skin while keeping any jewellery / bracer overlays as separate parts.
    const bareArms=figure.bareArms===true;
    const clothSleeves=figure.clothSleeves===true;
    const bareHands=figure.bareHands===true;
    const upperArmMaterial=bareArms?material.skin:material.shirt;
    const forearmMaterial=bareArms?material.skin:(clothSleeves?material.shirt:material.leather);
    const handMaterial=(bareArms||bareHands)?material.skin:material.dark;
    cylinder("figure-upper-arm-l",.30,.14,.12,upperArmMaterial,[-.265,1.20,0],[0,0,-.13],6,"leftArm");
    cylinder("figure-upper-arm-r",.30,.14,.12,upperArmMaterial,[.265,1.20,0],[0,0,.13],6,"rightArm");
    if(figure.chainmail){
      cylinder("figure-chainmail-sleeve-l",.25,.145,.125,material.chainmail,[-.268,1.17,.002],[0,0,-.13],8,"leftArm");
      cylinder("figure-chainmail-sleeve-r",.25,.145,.125,material.chainmail,[.268,1.17,.002],[0,0,.13],8,"rightArm");
    }
    cylinder("figure-forearm-l",.27,.115,.095,forearmMaterial,[-.295,.94,.035],[0,0,-.05],6,"leftArm");
    cylinder("figure-forearm-r",.27,.115,.095,forearmMaterial,[.295,.94,.035],[0,0,.05],6,"rightArm");
    box("figure-glove-l",[.105,.12,.115],handMaterial,[-.305,.755,.055],[0,0,-.03],"leftArm");
    box("figure-glove-r",[.105,.12,.115],handMaterial,[.305,.755,.055],[0,0,.03],"rightArm");
    sphere("figure-fingers-l",.075,figure.darkGloves?handMaterial:material.skin,[-.307,.70,.070],[.72,.65,.72],4,"leftArm");
    sphere("figure-fingers-r",.075,figure.darkGloves?handMaterial:material.skin,[.307,.70,.070],[.72,.65,.72],4,"rightArm");

    if(figure.clothSleeves){
      cylinder("figure-cloth-cuff-l",.085,.155,.145,material.shirt,[-.303,.805,.055],[0,0,-.03],9,"leftArm");
      cylinder("figure-cloth-cuff-r",.085,.155,.145,material.shirt,[.303,.805,.055],[0,0,.03],9,"rightArm");
      box("figure-cloth-cuff-trim-l",[.15,.025,.145],material.accent,[-.303,.82,.07],[0,0,-.03],"leftArm");
      box("figure-cloth-cuff-trim-r",[.15,.025,.145],material.accent,[.303,.82,.07],[0,0,.03],"rightArm");
    }

    if(figure.bracerDetail){
      box("figure-bracer-band-l",[.145,.055,.14],material.metal,[-.298,.99,.04],[0,0,-.05],"leftArm");
      box("figure-bracer-band-r",[.145,.055,.14],material.metal,[.298,.99,.04],[0,0,.05],"rightArm");
      box("figure-bracer-ridge-l",[.045,.20,.025],material.accent,[-.298,.91,.115],[0,0,-.05],"leftArm");
      box("figure-bracer-ridge-r",[.045,.20,.025],material.accent,[.298,.91,.115],[0,0,.05],"rightArm");
    }

    if(figure.gloveDetail){
      box("figure-glove-cuff-l",[.145,.060,.145],material.leatherDark,[-.303,.79,.055],[0,0,-.03],"leftArm");
      box("figure-glove-cuff-r",[.145,.060,.145],material.leatherDark,[.303,.79,.055],[0,0,.03],"rightArm");
      sphere("figure-glove-stud-l",.034,material.metal,[-.303,.805,.13],[.65,.65,.38],5,"leftArm");
      sphere("figure-glove-stud-r",.034,material.metal,[.303,.805,.13],[.65,.65,.38],5,"rightArm");
    }

    if(figure.mediumPlate){
      box("figure-medium-vambrace-l",[.135,.22,.145],material.armor,[-.298,.92,.05],[0,0,-.05],"leftArm");
      box("figure-medium-vambrace-r",[.135,.22,.145],material.armor,[.298,.92,.05],[0,0,.05],"rightArm");
      box("figure-medium-vambrace-band-l",[.145,.030,.15],material.steelDark,[-.298,.84,.065],[0,0,-.05],"leftArm");
      box("figure-medium-vambrace-band-r",[.145,.030,.15],material.steelDark,[.298,.84,.065],[0,0,.05],"rightArm");
    }

    if(figure.heavyArmor){
      cylinder("figure-vambrace-l",.29,.135,.115,material.armor,[-.298,.93,.035],[0,0,-.05],7,"leftArm");
      cylinder("figure-vambrace-r",.29,.135,.115,material.armor,[.298,.93,.035],[0,0,.05],7,"rightArm");
      box("figure-gauntlet-l",[.125,.13,.13],material.armor,[-.307,.755,.060],[0,0,-.03],"leftArm");
      box("figure-gauntlet-r",[.125,.13,.13],material.armor,[.307,.755,.060],[0,0,.03],"rightArm");
      if(figure.armorTrim){
        box("figure-gauntlet-gold-l",[.115,.030,.14],material.gold,[-.307,.805,.075],[0,0,-.03],"leftArm");
        box("figure-gauntlet-gold-r",[.115,.030,.14],material.gold,[.307,.805,.075],[0,0,.03],"rightArm");
      }
    }

    if(figure.seaJewelry){
      const collar=BABYLON.MeshBuilder.CreateTorus(`figure-sea-collar-${unit.id}`,{diameter:.28*scale,thickness:.018*scale,tessellation:16},this.scene);
      finish(collar,material.gold,[0,1.42,.02],[Math.PI/2,0,0],null,{part:"body"});
      sphere("figure-sea-neck-gem",.065,material.gem,[0,1.385,.155],[.65,1,.42],7,"body");
      sphere("figure-sea-hip-gem-l",.060,material.gem,[-.22,.91,.13],[.60,1,.40],6,"body");
      sphere("figure-sea-hip-gem-r",.060,material.gem,[.22,.91,.13],[.60,1,.40],6,"body");
      box("figure-sea-chain-l",[.020,.30,.018],material.gold,[-.18,.78,.13],[0,0,-.20],"body");
      box("figure-sea-chain-r",[.020,.30,.018],material.gold,[.18,.78,.13],[0,0,.20],"body");
    }

    if(figure.ceremonialMantle){
      // Shoulder capelet, leather corset, book and red ribbons are reusable
      // components rather than an ID-specific sacred character mesh.
      custom("figure-mantle-shoulder-l",[[-.41,1.41,.03],[-.12,1.45,.13],[-.09,1.14,.16],[-.48,1.19,.06]],
        [0,2,1,0,3,2],material.tabard,"cape");
      custom("figure-mantle-shoulder-r",[[.12,1.45,.13],[.41,1.41,.03],[.48,1.19,.06],[.09,1.14,.16]],
        [0,2,1,0,3,2],material.tabard,"cape");
      for(const side of [-1,1]){
        const t=side<0?"l":"r";
        box(`figure-mantle-cross-v-${t}`,[.027,.16,.030],material.gold,[side*.28,1.325,.115],null,"cape");
        box(`figure-mantle-cross-h-${t}`,[.11,.027,.030],material.gold,[side*.28,1.34,.115],null,"cape");
        box(`figure-mantle-ribbon-${t}`,[.065,.36,.022],material.accent,[side*.23,1.17,.14],[0,0,side*.34],"cape");
      }
      for(const side of [-1,1]){
        const t=side<0?"l":"r",arm=t==="l"?"leftArm":"rightArm",x=side*.285;
        cylinder(`figure-ceremonial-sleeve-${t}`,.36,.255,.345,material.tabard,[x,1.05,.02],[0,0,side*.08],10,arm);
        cylinder(`figure-ceremonial-cuff-${t}`,.05,.36,.36,material.gold,[x+side*.009,.87,.035],[0,0,side*.08],10,arm);
        cylinder(`figure-ceremonial-cuff-edge-${t}`,.055,.325,.325,material.accent,[x+side*.009,.88,.034],[0,0,side*.08],10,arm);
      }
      box("figure-ceremonial-corset",[.35,.30,.315],material.leatherDark,[0,1.15,.034],null,"body");
      for(const y of [1.29,1.17,1.06]){
        box(`figure-ceremonial-belt-${y}`,[.46,.035,.345],material.leather,[0,y,.03],null,"body");
        box(`figure-ceremonial-buckle-${y}`,[.065,.055,.026],material.gold,[0,y,.211],null,"body");
      }
      box("figure-scripture-book-cover",[.21,.31,.10],material.leatherDark,[-.32,.78,.10],[0,0,-.15],"body");
      box("figure-scripture-book-pages",[.17,.26,.012],material.tabard,[-.33,.78,.166],[0,0,-.15],"body");
      box("figure-scripture-book-cross-v",[.024,.16,.020],material.gold,[-.33,.79,.182],null,"body");
      box("figure-scripture-book-cross-h",[.13,.027,.020],material.gold,[-.33,.81,.182],null,"body");
      sphere("figure-scripture-bell",.085,material.gold,[.15,.84,.13],[.78,.9,.78],7,"body");
      sphere("figure-holy-collar-brooch",.078,material.gold,[0,1.40,.17],[.92,.92,.42],7,"body");
    }

    // Hips, thighs, knees and lower legs are separate to make the stance human-shaped.
    const asymmetric=figure.asymmetricLegwear===true;
    const leftThighMaterial=asymmetric?material.skin:material.pants;
    const rightThighMaterial=material.pants;
    const leftShinMaterial=asymmetric?material.skin:material.pants;
    const rightShinMaterial=material.pants;
    cylinder("figure-hips",.18,.33,.36,material.pants,[0,.82,0],null,6,"body");
    cylinder("figure-thigh-l",.38,.17,.145,leftThighMaterial,[-.115,.66,0],[0,0,.018],6,"leftLeg");
    cylinder("figure-thigh-r",.38,.17,.145,rightThighMaterial,[.115,.66,0],[0,0,-.018],6,"rightLeg");
    cylinder("figure-shin-l",.34,.135,.115,leftShinMaterial,[-.115,.36,.008],[0,0,.014],6,"leftLeg");
    cylinder("figure-shin-r",.34,.135,.115,rightShinMaterial,[.115,.36,.008],[0,0,-.014],6,"rightLeg");
    if(figure.seaSandals){
      box("figure-sea-foot-l",[.18,.09,.29],material.skin,[-.115,.065,.075],[-.03,0,0],"leftLeg");
      box("figure-sea-foot-r",[.18,.09,.29],material.skin,[.115,.065,.075],[-.03,0,0],"rightLeg");
      for(const [side,x] of [["l",-.115],["r",.115]]){
        box(`figure-sea-sandal-sole-${side}`,[.19,.025,.31],material.gold,[x,.025,.08],[-.03,0,0],side==="l"?"leftLeg":"rightLeg");
        box(`figure-sea-sandal-strap-a-${side}`,[.025,.34,.025],material.gold,[x-.045,.22,.105],[0,0,-.20],side==="l"?"leftLeg":"rightLeg");
        box(`figure-sea-sandal-strap-b-${side}`,[.025,.34,.025],material.gold,[x+.045,.22,.105],[0,0,.20],side==="l"?"leftLeg":"rightLeg");
        sphere(`figure-sea-sandal-gem-${side}`,.050,material.gem,[x,.22,.135],[.62,1,.42],6,side==="l"?"leftLeg":"rightLeg");
      }
    }else{
      box("figure-boot-shaft-l",[.18,.29,.20],material.boots,[-.115,.245,.025],null,"leftLeg");
      box("figure-boot-shaft-r",[.18,.29,.20],material.boots,[.115,.245,.025],null,"rightLeg");
      box("figure-boot-foot-l",[.19,.11,.31],material.boots,[-.115,.075,.075],[-.03,0,0],"leftLeg");
      box("figure-boot-foot-r",[.19,.11,.31],material.boots,[.115,.075,.075],[-.03,0,0],"rightLeg");
      box("figure-boot-cuff-l",[.205,.07,.215],material.leather,[-.115,.37,.025],[0,0,.02],"leftLeg");
      box("figure-boot-cuff-r",[.205,.07,.215],material.leather,[.115,.37,.025],[0,0,-.02],"rightLeg");
    }

    if(figure.legStraps){
      box("figure-leg-strap-l-a",[.205,.045,.19],material.leatherDark,[-.115,.70,.015],[0,0,.02],"leftLeg");
      box("figure-leg-strap-r-a",[.205,.045,.19],material.leather,[.115,.62,.015],[0,0,-.02],"rightLeg");
      box("figure-leg-strap-r-b",[.205,.045,.19],material.leatherDark,[.115,.52,.015],[0,0,-.02],"rightLeg");
      sphere("figure-leg-ring-r",.055,material.metal,[.205,.60,.10],[.80,.80,.35],6,"rightLeg");
    }

    if(figure.bootDetail){
      box("figure-boot-sole-l",[.205,.045,.34],material.dark,[-.115,.028,.085],null,"leftLeg");
      box("figure-boot-sole-r",[.205,.045,.34],material.dark,[.115,.028,.085],null,"rightLeg");
      box("figure-boot-strap-l",[.20,.045,.225],material.leatherDark,[-.115,.245,.04],[0,0,.02],"leftLeg");
      box("figure-boot-strap-r",[.20,.045,.225],material.leatherDark,[.115,.245,.04],[0,0,-.02],"rightLeg");
      sphere("figure-boot-buckle-l",.045,material.metal,[-.205,.245,.135],[.70,.70,.35],5,"leftLeg");
      sphere("figure-boot-buckle-r",.045,material.metal,[.205,.245,.135],[.70,.70,.35],5,"rightLeg");
    }

    if(figure.thiefGear){
      box("figure-thigh-strap-l",[.21,.055,.19],material.leatherDark,[-.115,.68,.015],[0,0,.02],"leftLeg");
      box("figure-thigh-strap-r",[.21,.055,.19],material.leather,[.115,.61,.015],[0,0,-.02],"rightLeg");
      box("figure-thigh-knife-sheath",[.055,.27,.055],material.leatherDark,[.205,.57,.04],[0,0,-.12],"rightLeg");
    }
    if(figure.mediumPlate){
      box("figure-medium-knee-l",[.17,.14,.18],material.armor,[-.115,.49,.085],[0,0,.02],"leftLeg");
      box("figure-medium-knee-r",[.17,.14,.18],material.armor,[.115,.49,.085],[0,0,-.02],"rightLeg");
      box("figure-medium-shin-plate-l",[.15,.22,.075],material.armor,[-.115,.31,.12],[0,0,.02],"leftLeg");
      box("figure-medium-shin-plate-r",[.15,.22,.075],material.armor,[.115,.31,.12],[0,0,-.02],"rightLeg");
    }
    if(figure.heavyArmor){
      box("figure-greave-l",[.205,.42,.215],material.armor,[-.115,.29,.02],[0,0,.02],"leftLeg");
      box("figure-greave-r",[.205,.42,.215],material.armor,[.115,.29,.02],[0,0,-.02],"rightLeg");
      sphere("figure-knee-l",.18,material.gold,[-.115,.49,.105],[1,.62,.46],5,"leftLeg");
      sphere("figure-knee-r",.18,material.gold,[.115,.49,.105],[1,.62,.46],5,"rightLeg");
      box("figure-sabatons-l",[.21,.115,.33],material.armor,[-.115,.075,.08],[-.03,0,0],"leftLeg");
      box("figure-sabatons-r",[.21,.115,.33],material.armor,[.115,.075,.08],[-.03,0,0],"rightLeg");
      if(figure.armorTrim){
        box("figure-greave-gold-l",[.045,.30,.026],material.gold,[-.115,.30,.145],[0,0,.02],"leftLeg");
        box("figure-greave-gold-r",[.045,.30,.026],material.gold,[.115,.30,.145],[0,0,-.02],"rightLeg");
        box("figure-sabaton-gold-l",[.18,.025,.28],material.gold,[-.115,.095,.175],[-.03,0,0],"leftLeg");
        box("figure-sabaton-gold-r",[.18,.025,.28],material.gold,[.115,.095,.175],[-.03,0,0],"rightLeg");
      }
    }

    // Multi-fold cloak: 15 vertices / 16 triangles, still cheap but much less flat.
    if(figure.cape!==false){
      const xs=[-.34,-.17,0,.17,.34];
      const topZ=[-.13,-.18,-.21,-.18,-.13],midZ=[-.15,-.25,-.31,-.25,-.15],botZ=[-.10,-.24,-.36,-.24,-.10];
      const points=[];
      for(let i=0;i<5;i++)points.push([xs[i],1.43,topZ[i]]);
      for(let i=0;i<5;i++)points.push([xs[i]*(1.20),.94,midZ[i]]);
      for(let i=0;i<5;i++)points.push([xs[i]*(1.48),.27+(i%2)*.035,botZ[i]]);
      const indices=[];
      for(let row=0;row<2;row++)for(let i=0;i<4;i++){
        const a=row*5+i,b=a+1,c=a+5,d=c+1;
        indices.push(a,c,b,b,c,d);
      }
      custom("figure-cloak",points,indices,material.cape,"cape");
      box("figure-cape-collar-l",[.24,.10,.12],material.cape,[-.18,1.38,-.04],[0,.10,.04],"cape");
      box("figure-cape-collar-r",[.24,.10,.12],material.cape,[.18,1.38,-.04],[0,-.10,-.04],"cape");
      custom("figure-cape-fold",[[0,1.40,-.225],[-.055,.40,-.355],[.055,.40,-.355]],[0,1,2],material.capeDark,"cape");
      if(figure.capeLayers){
        custom("figure-cape-inner",[[-.23,1.34,-.235],[.23,1.34,-.235],[.34,.42,-.31],[-.34,.42,-.31]],[0,2,1,0,3,2],material.capeDark,"cape");
        custom("figure-cape-trim-l",[[-.35,1.28,-.17],[-.29,1.29,-.18],[-.47,.33,-.11],[-.53,.31,-.10]],[0,2,1,0,3,2],material.accent,"cape");
        custom("figure-cape-trim-r",[[.29,1.29,-.18],[.35,1.28,-.17],[.53,.31,-.10],[.47,.33,-.11]],[0,2,1,0,3,2],material.accent,"cape");
      }
      if(figure.tatteredCape){
        custom("figure-cape-tatter-l",[[-.43,.74,-.24],[-.20,.72,-.30],[-.36,.14,-.21]],[0,1,2],material.cape,"cape");
        custom("figure-cape-tatter-c",[[-.19,.70,-.31],[.15,.70,-.33],[.02,.08,-.29]],[0,1,2],material.capeDark,"cape");
        custom("figure-cape-tatter-r",[[.16,.72,-.30],[.43,.74,-.24],[.34,.18,-.20]],[0,1,2],material.cape,"cape");
      }
    }

    if(figure.angelWings){
      // Three light mesh layers per side, not a separate mesh for every feather.
      // x/y live in figure coordinates and are converted by the common custom()
      // builder. Geometry is behind the body so it keeps the face/bow readable.
      const featherLayer=(tag,side,part,rows,mat)=>{
        const vertices=[],indices=[];
        for(const [a,b,c] of rows){
          const start=vertices.length;
          vertices.push([side*a[0],a[1],a[2]],[side*b[0],b[1],b[2]],[side*c[0],c[1],c[2]]);
          indices.push(start,start+1,start+2);
        }
        custom(`figure-wing-${tag}`,vertices,indices,mat,part);
      };
      for(const side of [-1,1]){
        const part=side<0?"leftWing":"rightWing",tag=side<0?"l":"r";
        const mantle=[
          [[.22,1.37,-.235],[.44,1.85,-.28],[.76,1.65,-.31]],
          [[.44,1.85,-.28],[1.12,1.97,-.34],[.76,1.65,-.31]],
          [[1.12,1.97,-.34],[1.47,1.54,-.39],[.76,1.65,-.31]],
          [[1.47,1.54,-.39],[1.42,.75,-.42],[.76,1.65,-.31]]
        ];
        featherLayer(`${tag}-mantle`,side,part,mantle,material.pearl);
        const primaries=[],secondaries=[];
        for(let i=0;i<10;i++){
          const t=i/9;
          const baseX=.42+t*.91,baseY=1.80-t*.47;
          primaries.push([
            [baseX,baseY,-.33],[baseX+.20,baseY-.16,-.37],
            [.77+t*.65,1.34-t*.73-(i%2)*.045,-.41]
          ]);
        }
        for(let i=0;i<7;i++){
          const t=i/6;
          secondaries.push([
            [.33+t*.77,1.58-t*.27,-.30],
            [.45+t*.85,1.48-t*.30,-.34],
            [.69+t*.67,1.23-t*.44,-.36]
          ]);
        }
        featherLayer(`${tag}-primaries`,side,part,primaries,material.tabard);
        featherLayer(`${tag}-secondaries`,side,part,secondaries,material.pearl);
        const path=[[side*.23,1.37,-.226],[side*.43,1.80,-.28],[side*.83,1.85,-.32],[side*1.30,1.46,-.39]].map(p=>localPoint(part,p));
        const goldRib=BABYLON.MeshBuilder.CreateTube(`figure-wing-gold-rib-${tag}-${unit.id}`,{
          path,radius:.012*scale,tessellation:5
        },this.scene);
        finish(goldRib,material.gold,null,null,null,{part,castShadow:false});
        for(const [i,x,y] of [[0,.56,1.72],[1,1.17,1.49]]){
          sphere(`figure-wing-sapphire-${tag}-${i}`,.065,material.gem,[side*x,y,-.274],[.72,1,.45],6,part);
          box(`figure-wing-gold-tassel-${tag}-${i}`,[.017,.15,.016],material.gold,[side*x,y-.13,-.267],[0,0,side*.15],part);
        }
      }
    }
    if(figure.angelHalo){
      const halo=BABYLON.MeshBuilder.CreateTorus(`figure-angel-halo-${unit.id}`,{
        diameter:.44*scale,thickness:.022*scale,tessellation:22
      },this.scene);
      finish(halo,material.gold,[0,1.82,-.083],[Math.PI/2,0,0],null,{part:"halo",castShadow:false});
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4,x=Math.cos(a)*.25,y=1.82+Math.sin(a)*.25;
        sphere(`figure-angel-halo-point-${i}`,.075,material.gold,[x,y,-.081],[.65,.85,.52],5,"halo");
      }
      sphere("figure-angel-halo-top-gem",.060,material.gem,[0,2.10,-.075],[.8,1,.48],6,"halo");
    }

    // Optional equipment is opt-in: absent visual flags never create weapons.
    // Quiver and visible arrow tips/fletching.
    if(figure.quiver===true){
      cylinder("figure-quiver",.56,.14,.18,material.leather,[.275,1.18,-.225],[0,0,-.20],6,"quiver");
      if(figure.quiverDetail){
        cylinder("figure-quiver-rim",.055,.205,.205,material.metal,[.225,1.45,-.225],[0,0,-.20],8,"quiver");
        box("figure-quiver-strap",[.055,.62,.032],material.leatherDark,[.13,1.18,-.205],[0,0,-.42],"quiver");
        sphere("figure-quiver-charm",.050,material.accent,[.36,1.05,-.16],[.70,1.0,.42],5,"quiver");
      }
      for(let i=0;i<(figure.fieldBow?5:3);i++){
        cylinder(`figure-arrow-${i}`,.53,.017,.017,material.bow,[.22+i*.045,1.43,-.225],[0,0,-.20],5,"quiver");
        box(`figure-fletching-${i}`,[.045,.065,.018],figure.fieldBow&&i%2?material.tabard:material.cape,[.17+i*.045,1.65,-.225],[0,0,-.20],"quiver");
      }
    }

    // Issued infantry bow: two low-poly recurve limbs and a hand-wrapped grip.
    // Shares the existing bow part/left-arm attachment with the ceremonial bow.
    // No independent weapon runtime, and the string rotates with the bow.
    if(figure.fieldBow){
      const bowPath=[];
      for(let i=0;i<=12;i++){
        const t=i/12;
        const y=.11+t*1.18;
        const x=-.305+.180*Math.cos(Math.PI*t)**2;
        bowPath.push(localPoint("bow",[x,y,.105]));
      }
      const limb=BABYLON.MeshBuilder.CreateTube(`figure-field-bow-${unit.id}`,{
        path:bowPath,radius:.022*scale,tessellation:6,cap:BABYLON.Mesh.CAP_ALL
      },this.scene);
      finish(limb,material.bow,null,null,null,{part:"bow"});
      cylinder("figure-field-bow-grip",.205,.065,.063,material.leatherDark,[-.305,.70,.105],null,7,"bow");
      for(const y of [.28,1.12]){
        cylinder(`figure-field-bow-tip-band-${y}`,.045,.055,.055,material.steelDark,[-.305+.180*Math.cos(Math.PI*((y-.11)/1.18))**2,y,.105],null,6,"bow");
      }
      const bowstring=BABYLON.MeshBuilder.CreateLines(`figure-field-bow-string-${unit.id}`,{
        points:[bowPath[0],localPoint("bow",[-.103,.70,.105]),bowPath[bowPath.length-1]]
      },this.scene);
      bowstring.parent=figureParts.bow;
      bowstring.color=this.figureColor(colors.bowString||"#c7b9a1");
      bowstring.isPickable=false;
      bowstring.metadata={kind:"unit-part",unitId:unit.id,figurePart:"bow",castShadow:false,lineOnly:true,bowString:true};
      meshes.push(bowstring);
      // Visible grip over the wood, rather than a bow floating beside the glove.
      for(let n=0;n<3;n++)box(`figure-field-bow-knuckle-${n}`,[.038,.044,.024],material.dark,
        [-.307,.745-n*.040,.147],null,"bow");
    }

    // Recurve bow silhouette with a grip and taut string.
    if(figure.bow===true&&!figure.fieldBow&&!figure.holyBow){
      const path=[];
      for(let i=0;i<=12;i++){
        const t=i/12,y=.39+t*1.14;
        const bend=.19*Math.sin(t*Math.PI)+.035*Math.sin(t*Math.PI*3);
        path.push(localPoint("bow",[-.46-bend,y,.18]));
      }
      const bow=BABYLON.MeshBuilder.CreateTube(`figure-bow-${unit.id}`,{path,radius:.018*scale,tessellation:6,cap:BABYLON.Mesh.CAP_ALL},this.scene);
      finish(bow,material.bow,null,null,null,{part:"bow"});
      cylinder("figure-bow-grip",.16,.055,.055,material.leather,[-.46,.96,.18],[0,0,0],6,"bow");
      if(figure.bowDetail){
        cylinder("figure-bow-band-upper",.06,.052,.052,material.metal,[-.49,1.31,.18],[0,0,-.20],7,"bow");
        cylinder("figure-bow-band-lower",.06,.052,.052,material.metal,[-.49,.61,.18],[0,0,.20],7,"bow");
        sphere("figure-bow-gem",.055,material.gem,[-.46,.96,.205],[.72,.72,.42],6,"bow");
      }
      const string=BABYLON.MeshBuilder.CreateLines(`figure-bow-string-${unit.id}`,{
        points:[path[0],localPoint("bow",[-.46,.96,.18]),path[path.length-1]]
      },this.scene);
      string.parent=figureParts.bow;string.color=this.figureColor(colors.bowString||"#d9c6a7");string.isPickable=false;
      string.metadata={kind:"unit-part",unitId:unit.id,figurePart:"bow",castShadow:false,lineOnly:true,bowString:true};meshes.push(string);
    }

    if(figure.holyBow){
      // One white-and-gold bow, gripped at x=-.305 y=.70. Because the bow's
      // pivot is a child of leftArm, raising that arm carries the entire bow.
      const part="bow",path=[];
      for(let i=0;i<=16;i++){
        const t=i/16,y=.18+t*1.34;
        const outside=Math.sin(t*Math.PI);
        const x=-.45+.15*Math.pow(outside,2)+.06*Math.sin(t*Math.PI*2);
        path.push(localPoint(part,[x,y,.105]));
      }
      const arc=BABYLON.MeshBuilder.CreateTube(`figure-holy-bow-white-${unit.id}`,{
        path,radius:.032*scale,tessellation:7
      },this.scene);
      finish(arc,material.pearl,null,null,null,{part});
      const goldLine=path.map(p=>new BABYLON.Vector3(p.x,p.y,p.z+.023*scale));
      const rim=BABYLON.MeshBuilder.CreateTube(`figure-holy-bow-gold-${unit.id}`,{
        path:goldLine,radius:.009*scale,tessellation:5
      },this.scene);
      finish(rim,material.gold,null,null,null,{part});
      cylinder("figure-holy-bow-hand-grip",.17,.06,.055,material.gold,[-.305,.70,.105],null,8,part);
      sphere("figure-holy-bow-sapphire",.087,material.gem,[-.30,.70,.155],[.72,.88,.48],7,part);
      for(const [name,y,x] of [["upper",1.38,-.42],["lower",.30,-.42]]){
        custom(`figure-holy-bow-feather-${name}`,[[x-.12,y+.15,.13],[x+.055,y+.12,.12],[x+.055,y-.13,.13]],
          [0,1,2],material.pearl,part);
        sphere(`figure-holy-bow-gem-${name}`,.065,material.gem,[x,y,.145],[.70,.90,.40],6,part);
      }
      const string=BABYLON.MeshBuilder.CreateLines(`figure-holy-bow-string-${unit.id}`,{
        points:[path[0],path[path.length-1]]
      },this.scene);
      string.parent=figureParts.bow;
      string.isPickable=false;
      string.color=this.figureColor(colors.bowString||"#f7f5ee");
      string.metadata={kind:"unit-part",unitId:unit.id,figurePart:"bow",castShadow:false,lineOnly:true,bowString:true};
      meshes.push(string);
    }

    // Side sword and pommel, kept simple because it is secondary equipment.
    if(figure.sideSword===true){
      box("figure-side-sheath",[.065,.66,.055],material.dark,[.345,.59,-.045],[0,0,-.13],"sheath");
      // The blade lies inside its sheath at rest. During combat its hilt
      // pivot moves to the already-authored right-hand grip.
      box("figure-side-sword-blade",[.042,.60,.024],material.dark,[.345,.59,-.045],[0,0,-.13],"sword");
      box("figure-side-guard",[.15,.035,.065],material.metal,[.30,.88,-.035],[0,0,-.13],"sword");
      cylinder("figure-side-pommel",.12,.055,.055,material.leather,[.27,.95,-.03],[0,0,-.13],6,"sword");
      if(figure.sideSwordDetail){
        box("figure-side-sheath-band-a",[.090,.035,.075],material.metal,[.35,.70,-.04],[0,0,-.13],"sheath");
        box("figure-side-sheath-band-b",[.090,.035,.075],material.metal,[.38,.44,-.05],[0,0,-.13],"sheath");
        sphere("figure-side-pommel-gem",.055,material.gem,[.255,1.02,-.025],[.75,.75,.50],6,"sword");
      }
    }

    if(figure.skirtPanels){
      const panel=(name,x,z,mat)=>custom(name,[
        [x-.12,.94,z],[x+.12,.94,z],[x+.17,.38,z+.025],[x-.17,.38,z+.025]
      ],[0,2,1,0,3,2],mat,"skirt");
      panel("figure-skirt-front",0,.13,material.accent);
      panel("figure-skirt-left",-.20,-.02,material.cape);
      panel("figure-skirt-right",.20,-.02,material.cape);
      panel("figure-skirt-back",0,-.15,material.capeDark);
      if(figure.skirtTrim){
        box("figure-skirt-trim-front",[.24,.035,.035],material.accent,[0,.42,.17],null,"skirt");
        box("figure-skirt-trim-l",[.20,.035,.035],material.metal,[-.20,.47,.07],[0,0,.10],"skirt");
        box("figure-skirt-trim-r",[.20,.035,.035],material.metal,[.20,.47,.07],[0,0,-.10],"skirt");
      }
    }

    if(figure.arenaSkirt){
      const panel=(name,points,mat)=>custom(name,points,[0,2,1,0,3,2],mat,"skirt");
      panel("figure-arena-skirt-white-l",[[-.24,.94,.115],[-.035,.94,.145],[-.10,.34,.18],[-.32,.38,.12]],material.tabard);
      panel("figure-arena-skirt-white-r",[[.035,.94,.145],[.24,.94,.115],[.32,.38,.12],[.10,.34,.18]],material.tabard);
      panel("figure-arena-skirt-red-front",[[-.105,.95,.165],[.105,.95,.165],[.145,.29,.20],[-.145,.29,.20]],material.accent);
      panel("figure-arena-skirt-red-back",[[-.18,.93,-.13],[.18,.93,-.13],[.24,.28,-.16],[-.24,.28,-.16]],material.capeDark);
      box("figure-arena-skirt-gold-hem-l",[.22,.025,.025],material.gold,[-.215,.365,.19],[0,0,-.04],"skirt");
      box("figure-arena-skirt-gold-hem-r",[.22,.025,.025],material.gold,[.215,.365,.19],[0,0,.04],"skirt");
      box("figure-arena-skirt-gold-front",[.27,.025,.028],material.gold,[0,.305,.215],null,"skirt");
    }
    if(figure.arenaDrapes){
      custom("figure-arena-red-drape-l",[[-.29,1.39,-.17],[-.17,1.36,-.18],[-.48,.18,-.13],[-.60,.22,-.10]],
        [0,2,1,0,3,2],material.cape,"cape");
      custom("figure-arena-red-drape-r",[[.17,1.36,-.18],[.29,1.39,-.17],[.60,.22,-.10],[.48,.18,-.13]],
        [0,2,1,0,3,2],material.cape,"cape");
      custom("figure-arena-white-lining-l",[[-.25,1.30,-.19],[-.19,1.29,-.20],[-.43,.26,-.15],[-.49,.28,-.13]],
        [0,2,1,0,3,2],material.tabard,"cape");
      custom("figure-arena-white-lining-r",[[.19,1.29,-.20],[.25,1.30,-.19],[.49,.28,-.13],[.43,.26,-.15]],
        [0,2,1,0,3,2],material.tabard,"cape");
    }

    if(figure.elfCourtDrapes){
      // Asymmetric ceremonial panels, moving with the existing skirt joint.
      // Wide panels echo the illustrated flowing green cape without obscuring
      // both legs or introducing transparent overdraw-heavy materials.
      for(const side of [-1,1]){
        const tag=side<0?"l":"r",x=side*.24;
        custom(`figure-elf-long-overpanel-${tag}`,[
          [side*.10,.945,.11],[side*.32,.945,.09],
          [side*.47,.15,.06],[side*.08,.19,.135]
        ],[0,2,1,0,3,2],material.cape,"skirt");
        custom(`figure-elf-silk-lining-${tag}`,[
          [side*.16,.93,.12],[side*.26,.92,.12],
          [side*.35,.21,.089],[side*.17,.24,.13]
        ],[0,2,1,0,3,2],material.tabard,"skirt");
        box(`figure-elf-hem-band-${tag}`,[.15,.021,.022],material.gold,[side*.24,.24,.157],[0,0,side*.08],"skirt");
        sphere(`figure-elf-hem-gem-${tag}`,.055,material.gem,[side*.30,.23,.173],[.62,1.08,.50],6,"skirt");
      }
      custom("figure-elf-front-leaf-tab",[
        [-.095,.95,.165],[.095,.95,.165],[.075,.42,.183],[-.075,.42,.183]
      ],[0,2,1,0,3,2],material.capeDark,"skirt");
      box("figure-elf-front-gold-inlay",[.038,.39,.024],material.gold,[0,.72,.189],null,"skirt");
    }

    if(figure.scholarRobe){
      custom("figure-scholar-inner-front",[[-.15,.96,.155],[.15,.96,.155],[.19,.24,.13],[-.19,.24,.13]],[0,2,1,0,3,2],material.shirt,"skirt");
      custom("figure-scholar-robe-l",[[-.32,.94,.02],[-.08,.95,.03],[-.12,.10,-.02],[-.43,.22,-.04]],[0,2,1,0,3,2],material.cape,"skirt");
      custom("figure-scholar-robe-r",[[.08,.95,.03],[.32,.94,.02],[.43,.22,-.04],[.12,.10,-.02]],[0,2,1,0,3,2],material.cape,"skirt");
      custom("figure-scholar-robe-back",[[-.28,.94,-.14],[.28,.94,-.14],[.36,.12,-.22],[-.36,.12,-.22]],[0,1,2,0,2,3],material.capeDark,"skirt");
      box("figure-scholar-front-trim",[.032,.62,.025],material.gold,[0,.58,.175],null,"skirt");
      box("figure-scholar-left-trim",[.028,.68,.022],material.gold,[-.27,.55,.05],[0,0,-.06],"skirt");
      box("figure-scholar-right-trim",[.028,.68,.022],material.gold,[.27,.55,.05],[0,0,.06],"skirt");
    }

    if(figure.ceremonialRobe){
      // Long opaque skirt replaces the short panel silhouette. All layers are
      // parented to the same skirt pivot, so walking and spell poses agree.
      const lining=cylinder("figure-ceremonial-lining",.97,.42,1.20,material.accent,[0,.48,-.008],null,14,"skirt");
      lining.scaling.z=.76;
      const gown=cylinder("figure-ceremonial-gown",.92,.415,1.09,material.tabard,[0,.505,.025],null,14,"skirt");
      gown.scaling.z=.78;
      const panel=(name,pts,mat)=>custom(name,pts,[0,2,1,0,3,2],mat,"skirt");
      // Contrasting inner folds and raised over-panels: no exposed thigh.
      panel("figure-ceremonial-front-left",[[-.29,.94,.20],[-.025,.94,.21],[.035,.09,.425],[-.48,.08,.39]],material.tabard);
      panel("figure-ceremonial-front-right",[[.025,.94,.21],[.29,.94,.20],[.48,.10,.39],[-.035,.09,.425]],material.tabard);
      panel("figure-ceremonial-red-left",[[-.34,.91,.08],[-.24,.92,.18],[-.56,.055,.28],[-.70,.12,.13]],material.accent);
      panel("figure-ceremonial-red-right",[[.24,.92,.18],[.34,.91,.08],[.70,.12,.13],[.56,.055,.28]],material.accent);
      panel("figure-ceremonial-back-left",[[-.30,.96,-.12],[0,.95,-.18],[0,.06,-.48],[-.66,.08,-.35]],material.tabard);
      panel("figure-ceremonial-back-right",[[0,.95,-.18],[.30,.96,-.12],[.66,.08,-.35],[0,.06,-.48]],material.tabard);
      // Emblems stay on the moving robe, not on the leg joints.
      if(figure.robeEmbroidery){
        for(const [i,y,z] of [[0,.78,.265],[1,.56,.333],[2,.34,.397]]){
          box(`figure-robe-cross-v-${i}`,[.022,.090,.018],material.gold,[0,y,z],null,"skirt");
          box(`figure-robe-cross-h-${i}`,[.074,.018,.019],material.gold,[0,y+.012,z+.002],null,"skirt");
        }
        for(const side of [-1,1]){
          const tag=side<0?"l":"r";
          box(`figure-robe-hem-gold-${tag}`,[.21,.020,.022],material.gold,[side*.30,.165,.405],null,"skirt");
          sphere(`figure-robe-hem-gem-${tag}`,.040,material.gold,[side*.32,.23,.415],[.60,.95,.35],5,"skirt");
        }
      }
    }

    if(figure.royalTabard){
      custom("figure-tabard-front",[[-.16,.98,.155],[.16,.98,.155],[.20,.28,.13],[-.20,.28,.13]],[0,2,1,0,3,2],material.tabard,"skirt");
      custom("figure-tabard-back",[[-.17,.96,-.17],[.17,.96,-.17],[.23,.22,-.16],[-.23,.22,-.16]],[0,1,2,0,2,3],material.cape,"skirt");
      box("figure-tabard-gold",[.055,.60,.025],material.gold,[0,.62,.17],null,"skirt");
      if(figure.tabardDetail){
        box("figure-tabard-top-trim",[.30,.040,.028],material.gold,[0,.94,.18],null,"skirt");
        sphere("figure-tabard-emblem",.080,material.holy,[0,.78,.19],[.90,.90,.35],7,"skirt");
        box("figure-tabard-bottom-trim",[.31,.035,.026],material.gold,[0,.31,.16],null,"skirt");
      }
    }

    if(figure.militaryTabard){
      // Cloth hangs from the shared skirt pivot, not from each leg; boots and
      // knee guards remain visible and can animate independently.
      custom("figure-infantry-tabard-front",[
        [-.23,.96,.175],[.23,.96,.175],[.25,.47,.195],[-.25,.47,.195]
      ],[0,2,1,0,3,2],material.tabard,"skirt");
      custom("figure-infantry-tabard-stripe",[
        [-.045,.955,.185],[.045,.955,.185],[.048,.47,.203],[-.048,.47,.203]
      ],[0,2,1,0,3,2],material.accent,"skirt");
      custom("figure-infantry-tabard-back",[
        [-.20,.95,-.185],[.20,.95,-.185],[.235,.47,-.17],[-.235,.47,-.17]
      ],[0,1,2,0,2,3],material.tabard,"skirt");
    }

    if(figure.celestialDrapes){
      // Light outer silk with blue reverse layers. Movement uses the shared
      // skirt pivot; the legs remain real and visible beneath the front split.
      const capelet=(name,points,mat)=>custom(name,points,[0,2,1,0,3,2],mat,"skirt");
      capelet("figure-celestial-front-l",[[-.28,.94,.16],[-.02,.94,.20],[-.13,.22,.27],[-.48,.12,.15]],material.tabard);
      capelet("figure-celestial-front-r",[[.02,.94,.20],[.28,.94,.16],[.48,.12,.15],[.13,.22,.27]],material.tabard);
      capelet("figure-celestial-inner-l",[[-.35,.95,.01],[-.19,.95,.09],[-.57,.08,.10],[-.70,.18,-.03]],material.cape);
      capelet("figure-celestial-inner-r",[[.19,.95,.09],[.35,.95,.01],[.70,.18,-.03],[.57,.08,.10]],material.cape);
      capelet("figure-celestial-back",[[-.28,.92,-.15],[.28,.92,-.15],[.64,.05,-.28],[-.64,.05,-.28]],material.tabard);
      for(const side of [-1,1]){
        const tag=side<0?"l":"r";
        box(`figure-celestial-hem-gold-${tag}`,[.023,.47,.023],material.gold,[side*.29,.48,.188],[0,0,side*.10],"skirt");
        sphere(`figure-celestial-hem-gem-${tag}`,.060,material.gem,[side*.34,.26,.190],[.70,1,.45],6,"skirt");
      }
    }

    if(figure.seaDrapes){
      const finPanel=(name,points,mat)=>custom(name,points,[0,2,1,0,3,2],mat,"skirt");
      finPanel("figure-sea-drape-front",[[-.12,.96,.16],[.12,.96,.16],[.18,.30,.14],[-.18,.30,.14]],material.pearl);
      finPanel("figure-sea-drape-left",[[-.28,.92,.04],[-.08,.94,.02],[-.18,.18,-.02],[-.42,.30,-.03]],material.scaleLight);
      finPanel("figure-sea-drape-right",[[.08,.94,.02],[.28,.92,.04],[.42,.30,-.03],[.18,.18,-.02]],material.scaleLight);
      finPanel("figure-sea-drape-back",[[-.24,.93,-.13],[.24,.93,-.13],[.34,.20,-.22],[-.34,.20,-.22]],material.cape);
      custom("figure-sea-fin-tail-l",[[-.40,.44,-.06],[-.15,.36,-.10],[-.34,.08,-.10]],[0,1,2],material.cape,"skirt");
      custom("figure-sea-fin-tail-r",[[.15,.36,-.10],[.40,.44,-.06],[.34,.08,-.10]],[0,1,2],material.cape,"skirt");
      box("figure-sea-drape-gold-l",[.025,.58,.022],material.gold,[-.19,.60,.16],[0,0,-.08],"skirt");
      box("figure-sea-drape-gold-r",[.025,.58,.022],material.gold,[.19,.60,.16],[0,0,.08],"skirt");
      sphere("figure-sea-drape-gem-l",.052,material.gem,[-.20,.34,.17],[.60,1,.42],6,"skirt");
      sphere("figure-sea-drape-gem-r",.052,material.gem,[.20,.34,.17],[.60,1,.42],6,"skirt");
    }

    if(figure.catTail){
      const tailPath=[[0,.88,-.17],[-.18,.82,-.22],[-.36,.92,-.28],[-.43,1.10,-.27],[-.31,1.27,-.22],[-.12,1.31,-.18]].map(point=>localPoint("tail",point));
      const tailMesh=BABYLON.MeshBuilder.CreateTube(`figure-cat-tail-${unit.id}`,{path:tailPath,radius:.060*scale,tessellation:7,cap:BABYLON.Mesh.CAP_ALL},this.scene);
      finish(tailMesh,material.tail,null,null,null,{part:"tail"});
      sphere("figure-cat-tail-tip",.15,material.tailTip,[-.12,1.31,-.18],[1.0,.78,.78],6,"tail");
    }

    if(figure.fieldTowerShield){
      // Reusable low-poly tower shield: solid steel core, forest-green field,
      // a simple branch emblem. Geometry is built in shield local space and
      // inherits the left glove pivot instead of floating in world space.
      const outline=[
        [-.55,1.57],[-.79,1.48],[-.87,1.09],[-.78,.55],
        [-.56,.20],[-.35,.55],[-.28,1.09],[-.36,1.48]
      ];
      const shieldPlate=(name,shape,front,back,mat)=>{
        const n=shape.length;
        const pts=[...shape.map(([x,y])=>[x,y,front]),...shape.map(([x,y])=>[x,y,back])];
        const indices=[];
        for(let i=1;i<n-1;i++)indices.push(0,i,i+1,n,n+i+1,n+i);
        for(let i=0;i<n;i++){
          const j=(i+1)%n;
          indices.push(i,n+i,j,j,n+i,n+j);
        }
        return custom(name,pts,indices,mat,"shield");
      };
      shieldPlate("figure-tower-shield-iron",outline,.260,.190,material.armor);
      // A flat front panel is opaque: no transparency sorting cost on mobile.
      const inset=outline.map(([x,y])=>[-.56+(x+.56)*.90,.885+(y-.885)*.94]);
      shieldPlate("figure-tower-shield-painted-field",inset,.285,.262,material.cape);
      box("figure-tower-shield-center-rib",[.034,.83,.025],material.metal,[-.56,.925,.303],null,"shield");
      for(const side of [-1,1]){
        box(`figure-tower-shield-leaf-${side}`,[.17,.034,.024],material.tabard,
          [-.56+side*.09,1.16,.321],[0,0,side*.42],"shield");
        box(`figure-tower-shield-lower-leaf-${side}`,[.13,.030,.024],material.tabard,
          [-.56+side*.07,.87,.322],[0,0,side*.48],"shield");
      }
      sphere("figure-tower-shield-center-boss",.080,material.metal,[-.56,1.05,.326],[.8,.8,.35],7,"shield");
    }

    if(figure.fieldWarHammer){
      // The leather haft crosses the RIGHT glove. The hammerhead sits below
      // the grip in a relaxed stance and swings as a single wrist-owned part.
      if(figure.crabClaw){
        sphere("figure-crab-claw-base",.30,material.armor,[.307,.67,.08],[.90,1.06,.88],10,"weapon");
        sphere("figure-crab-claw-palm",.32,material.scale,[.307,.53,.09],[1.05,1,.88],10,"weapon");
        cylinder("figure-crab-claw-inner",.27,.035,.16,material.scaleLight,[.218,.36,.085],[0,0,-.33],8,"weapon");
        cylinder("figure-crab-claw-outer",.33,.045,.19,material.armor,[.418,.35,.085],[0,0,.30],8,"weapon");
      }else{
      cylinder("figure-field-hammer-haft",.65,.067,.073,material.leatherDark,[.307,.545,.075],null,8,"weapon");
      cylinder("figure-field-hammer-ferrule",.07,.103,.103,material.metal,[.307,.32,.075],null,8,"weapon");
      box("figure-field-hammer-head",[.34,.22,.24],material.armor,[.307,.247,.075],null,"weapon");
      box("figure-field-hammer-face",[.24,.15,.024],material.cape,[.307,.247,.210],null,"weapon");
      box("figure-field-hammer-crest",[.035,.11,.026],material.tabard,[.307,.247,.227],null,"weapon");
      box("figure-field-hammer-grip-band",[.085,.028,.082],material.metal,[.307,.745,.075],null,"weapon");
      sphere("figure-field-hammer-pommel",.082,material.metal,[.307,.889,.075],[.85,.8,.85],6,"weapon");
      }
    }

    if(figure.dualDaggers){
      const dagger=(side,part,x)=>{
        box(`figure-dagger-blade-${side}`,[.060,.34,.035],material.weapon,[x,.59,.075],[0,0,side==="l"?.10:-.10],part);
        box(`figure-dagger-guard-${side}`,[.16,.035,.060],material.metal,[x,.76,.075],[0,0,0],part);
        cylinder(`figure-dagger-grip-${side}`,.15,.045,.045,material.leather,[x,.855,.075],[0,0,0],6,part);
        sphere(`figure-dagger-gem-${side}`,.050,material.gem,[x,.945,.075],[.75,.75,.55],5,part);
      };
      dagger("l","leftWeapon",-.30);
      dagger("r","rightWeapon",.30);
    }

    if(figure.rapier){
      cylinder("figure-rapier-blade",.92,.018,.032,material.weapon,[.33,.43,.08],[0,0,-.05],7,"weapon");
      const guard=BABYLON.MeshBuilder.CreateTorus(`figure-rapier-guard-${unit.id}`,{diameter:.18*scale,thickness:.018*scale,tessellation:12},this.scene);
      finish(guard,material.metal,[.305,.89,.075],[Math.PI/2,0,0],null,{part:"weapon"});
      cylinder("figure-rapier-grip",.16,.045,.045,material.leather,[.29,.98,.07],[0,0,-.05],7,"weapon");
      sphere("figure-rapier-gem",.055,material.gem,[.285,1.075,.07],[.75,.75,.75],5,"weapon");
      if(figure.rapierDetail){
        const knuckle=BABYLON.MeshBuilder.CreateTorus(`figure-rapier-knuckle-${unit.id}`,{diameter:.14*scale,thickness:.014*scale,tessellation:12},this.scene);
        finish(knuckle,material.metal,[.335,.93,.075],[Math.PI/2,0,.25],null,{part:"weapon"});
        box("figure-rapier-fulleredge",[.018,.76,.012],material.accent,[.335,.48,.10],[0,0,-.05],"weapon");
      }
    }

    if(figure.arcaneStaff){
      cylinder("figure-arcane-staff-shaft",1.18,.042,.048,material.leatherDark,[.31,.82,.075],[0,0,-.035],9,"weapon");
      cylinder("figure-arcane-staff-grip",.24,.058,.058,material.leather,[.30,.88,.075],[0,0,-.035],8,"weapon");
      const ringA=BABYLON.MeshBuilder.CreateTorus(`figure-arcane-staff-ring-a-${unit.id}`,{diameter:.34*scale,thickness:.018*scale,tessellation:18},this.scene);
      finish(ringA,material.gold,[.31,1.39,.075],[Math.PI/2,0,.18],null,{part:"weapon"});
      const ringB=BABYLON.MeshBuilder.CreateTorus(`figure-arcane-staff-ring-b-${unit.id}`,{diameter:.27*scale,thickness:.016*scale,tessellation:16},this.scene);
      finish(ringB,material.metal,[.31,1.39,.075],[Math.PI/2,.18,-.22],null,{part:"weapon"});
      sphere("figure-arcane-staff-orb",.20,material.arcane,[.31,1.39,.085],[1,1,1],10,"weapon");
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2+.20,x=.31+Math.cos(a)*.19,z=.075+Math.sin(a)*.035;
        box(`figure-arcane-staff-ray-${i}`,[.045,.19,.035],material.gold,[x,1.39+Math.sin(a)*.17,z],[0,0,-a],"weapon");
      }
      box("figure-arcane-staff-crown",[.095,.25,.065],material.arcane,[.31,1.66,.075],[0,0,.08],"weapon");
      for(const [i,x] of [[0,.22],[1,.31],[2,.40]]){
        box(`figure-arcane-staff-chain-${i}`,[.015,.20,.015],material.gold,[x,1.20,.075],[0,0,0],"weapon");
        sphere(`figure-arcane-staff-drop-${i}`,.065,material.arcane,[x,1.08-(i===1?.06:0),.075],[.65,1.25,.42],6,"weapon");
      }
      sphere("figure-arcane-staff-pommel",.070,material.gold,[.27,.18,.075],[.82,.82,.82],6,"weapon");
    }

    if(figure.holyScepter){
      // The center shaft passes through the right-hand grip at x=.30 y=.76.
      cylinder("figure-holy-scepter-shaft",1.60,.052,.060,material.leatherDark,[.305,1.00,.075],null,9,"weapon");
      for(const y of [.39,.79,1.30,1.57]){
        cylinder(`figure-holy-scepter-ferrule-${y}`,.084,.092,.092,material.gold,[.305,y,.075],null,9,"weapon");
        sphere(`figure-holy-scepter-garnet-${y}`,.053,material.gem,[.305,y,.13],[.75,.80,.38],6,"weapon");
      }
      const head=BABYLON.MeshBuilder.CreateTorus(`figure-holy-scepter-halo-${unit.id}`,{
        diameter:.34*scale,thickness:.034*scale,tessellation:16
      },this.scene);
      finish(head,material.gold,[.305,1.80,.075],[Math.PI/2,0,0],null,{part:"weapon"});
      box("figure-holy-scepter-cross-v",[.050,.40,.037],material.gold,[.305,1.80,.083],null,"weapon");
      box("figure-holy-scepter-cross-h",[.40,.052,.037],material.gold,[.305,1.80,.083],null,"weapon");
      sphere("figure-holy-scepter-crystal",.125,material.holy,[.305,1.80,.120],[1.0,1.0,.48],8,"weapon");
      for(const [tag,dx,dy] of [["t",0,.23],["b",0,-.23],["l",-.23,0],["r",.23,0]]){
        sphere(`figure-holy-scepter-point-${tag}`,.080,material.gold,[.305+dx,1.80+dy,.086],[.60,1.1,.55],5,"weapon");
      }
      for(const [tag,dx] of [["l",-.14],["r",.14]]){
        box(`figure-holy-scepter-ribbon-${tag}`,[.045,.38,.014],material.accent,[.305+dx,1.44,.072],[0,0,dx*.50],"weapon");
        sphere(`figure-holy-scepter-charm-${tag}`,.040,material.gold,[.305+dx*1.35,1.22,.073],[.55,1.1,.45],5,"weapon");
      }
      sphere("figure-holy-scepter-finial",.085,material.gold,[.305,.17,.077],[.68,1.25,.68],7,"weapon");
    }

    if(figure.trident){
      cylinder("figure-trident-shaft",1.18,.040,.045,material.leatherDark,[.31,.68,.075],[0,0,-.04],8,"weapon");
      box("figure-trident-center-prong",[.055,.42,.045],material.weapon,[.31,.10,.075],[0,0,-.04],"weapon");
      custom("figure-trident-left-prong",[[.28,.28,.075],[.10,.04,.075],[.17,.37,.075]],[0,1,2],material.weapon,"weapon");
      custom("figure-trident-right-prong",[[.34,.28,.075],[.52,.04,.075],[.45,.37,.075]],[0,2,1],material.weapon,"weapon");
      box("figure-trident-crossguard",[.36,.045,.070],material.gold,[.31,.31,.075],[0,0,-.04],"weapon");
      sphere("figure-trident-gem",.095,material.gem,[.31,.27,.105],[.72,1,.42],7,"weapon");
      box("figure-trident-gold-spine",[.025,.30,.052],material.gold,[.31,.12,.105],[0,0,-.04],"weapon");
      sphere("figure-trident-pommel",.075,material.gold,[.265,1.31,.075],[.82,.82,.82],6,"weapon");
    }

    if(figure.fieldSpear){
      // Standard infantry spear: single issued leaf-point, iron socket and
      // leather-wrapped wooden shaft. The whole weapon is under LEFT glove.
      const x=-.307,z=.086;
      cylinder("figure-field-spear-shaft",1.88,.050,.054,material.leatherDark,[x,1.095,z],null,7,"leftWeapon");
      cylinder("figure-field-spear-grip",.32,.062,.060,material.leather,[x,.755,z],null,7,"leftWeapon");
      cylinder("figure-field-spear-iron-socket",.185,.083,.066,material.steelDark,[x,2.057,z],null,7,"leftWeapon");
      // Diamond-shaped double-sided tapered point (width .23, length .42).
      custom("figure-field-spear-steel-point",[
        [x,2.40,z], [x-.105,2.045,z], [x,1.982,z], [x+.105,2.045,z],
        [x,2.106,z+.035], [x,2.106,z-.035]
      ],[
        0,1,4, 1,2,4, 2,3,4, 3,0,4,
        1,0,5, 2,1,5, 3,2,5, 0,3,5
      ],material.weapon,"leftWeapon");
      cylinder("figure-field-spear-shaft-cap",.085,.078,.078,material.steelDark,[x,.190,z],null,7,"leftWeapon");
      if(figure.moonPriestessAttire){
        const gemY=1.965;
        sphere('figure-moon-spear-pearl',.075,material.pearl,[x,gemY,z+.07],[.70,1.12,.55],8,'leftWeapon');
        for(const side of [-1,1]){
          box(`figure-moon-spear-feather-${side}`,[.038,.25,.025],
            side<0?material.tabard:material.pearl,[x+side*.095,1.89,z+.02],
            [0,0,side*.34],'leftWeapon');
        }
        cylinder('figure-moon-spear-silver-collar',.075,.11,.08,material.pearl,
          [x,1.950,z],null,10,'leftWeapon');
      }
      // Positive grip in front of the wrapped haft, the forearm owns it.
      for(let finger=0;finger<3;finger++){
        box(`figure-field-spear-knuckle-${finger}`,[.028,.047,.028],material.leatherDark,
          [x-.036+finger*.034,.738+finger*.004,z+.059],[0,0,-.09],"leftArm");
      }
    }

    if(figure.armingSword){
      // Standard arming sword: cheap and visibly held, not a detached hip prop.
      // Blade begins just below the fist and angles clear of the soldier's leg.
      custom("figure-arming-sword-steel",[
        [.295,.592,.065],[.360,.592,.065],[.585,.102,.065],[.545,.035,.065]
      ],[0,2,1,0,3,2,1,2,0,2,3,0],material.weapon,"weapon");
      box("figure-arming-sword-fuller",[.017,.44,.016],material.steelDark,[.422,.335,.076],[0,0,.36],"weapon");
      box("figure-arming-sword-guard",[.250,.047,.082],material.steelDark,[.325,.615,.070],[0,0,.03],"weapon");
      cylinder("figure-arming-sword-grip",.195,.048,.048,material.leatherDark,[.307,.705,.070],[0,0,0],7,"weapon");
      sphere("figure-arming-sword-pommel",.068,material.metal,[.307,.823,.070],[.88,.80,.88],6,"weapon");
      // Three overlapping knuckle shapes show a positive grip over the sword.
      for(let finger=0;finger<3;finger++){
        box(`figure-arming-sword-knuckle-${finger}`,[.031,.042,.023],material.dark,
          [.288+finger*.019,.685+finger*.010,.120],[0,0,-.23],"rightArm");
      }
    }

    if(figure.fieldGreatsword){
      box("figure-field-greatsword-blade",[.125,1.12,.050],material.weapon,[.31,.46,.075],[0,0,-.04],"weapon");
      box("figure-field-greatsword-fuller",[.032,.98,.056],material.steelDark,[.31,.48,.077],[0,0,-.04],"weapon");
      box("figure-field-greatsword-guard",[.36,.050,.082],material.metal,[.285,1.01,.075],[0,0,-.04],"weapon");
      cylinder("figure-field-greatsword-grip",hilt.length,.054,.054,material.leatherDark,hilt.center,[0,0,hilt.tilt],8,"weapon");
      sphere("figure-field-greatsword-pommel",.080,material.metal,[.268,1.35,.075],[.82,.82,.82],6,"weapon");
      box("figure-field-greatsword-guard-core",[.060,.075,.088],material.steelDark,[.285,1.01,.075],[0,0,-.04],"weapon");
    }

    if(figure.arenaGreatsword){
      // Oversized dark-steel gladiator blade with broad shoulders and a pointed
      // lower tip; it is attached to the existing right-hand weapon pivot.
      custom("figure-arena-greatsword-blade",[
        [.145,.925,.115],[.475,.925,.115],[.445,.245,.115],[.31,-.145,.115],[.175,.245,.115],
        [.145,.925,.045],[.475,.925,.045],[.445,.245,.045],[.31,-.145,.045],[.175,.245,.045]
      ],[
        0,2,1,0,3,2,0,4,3,5,6,7,5,7,8,5,8,9,
        0,1,6,0,6,5,1,2,7,1,7,6,2,3,8,2,8,7,
        3,4,9,3,9,8,4,0,5,4,5,9
      ],material.weapon,"weapon");
      custom("figure-arena-greatsword-fuller",[
        [.285,.86,.124],[.335,.86,.124],[.326,.20,.124],[.31,-.04,.124],[.294,.20,.124]
      ],[0,2,1,0,3,2,0,4,3],material.steelDark,"weapon");
      box("figure-arena-greatsword-edge-l",[.025,.72,.025],material.gold,[.166,.58,.132],[0,0,-.015],"weapon");
      box("figure-arena-greatsword-edge-r",[.025,.72,.025],material.gold,[.454,.58,.132],[0,0,.015],"weapon");
      box("figure-arena-greatsword-guard",[.49,.075,.105],material.gold,[.31,.985,.085],[0,0,-.025],"weapon");
      box("figure-arena-greatsword-guard-dark",[.36,.026,.112],material.steelDark,[.31,.985,.143],[0,0,-.025],"weapon");
      cylinder("figure-arena-greatsword-grip",hilt.length,.060,.060,material.leatherDark,hilt.center,[0,0,hilt.tilt],9,"weapon");
      cylinder("figure-arena-greatsword-grip-band-a",.045,.075,.075,material.gold,[.275,1.08,.075],[0,0,-.04],9,"weapon");
      cylinder("figure-arena-greatsword-grip-band-b",.045,.075,.075,material.gold,[.275,1.25,.075],[0,0,-.04],9,"weapon");
      sphere("figure-arena-greatsword-pommel",.105,material.gold,[.268,1.355,.075],[.95,.95,.55],8,"weapon");
      lionFace("figure-arena-greatsword-lion","weapon",.31,.985,.19,.090);
    }

    if(figure.fieldWarAxe){
      cylinder("figure-war-axe-shaft",1.38,.05,.055,material.leatherDark,[.30,.80,.075],[0,0,-.04],10,"weapon");
      box("figure-war-axe-head",[.40,.25,.075],material.weapon,[.30,.20,.075],[0,0,-.04],"weapon");
      box("figure-war-axe-edge",[.085,.38,.085],material.metal,[.09,.20,.075],[0,0,-.12],"weapon");
      box("figure-war-axe-edge-back",[.085,.38,.085],material.metal,[.51,.20,.075],[0,0,.12],"weapon");
    }
    if(figure.greatsword){
      box("figure-greatsword-blade",[.115,1.10,.050],material.weapon,[.31,.47,.075],[0,0,-.04],"weapon");
      box("figure-greatsword-core",[.036,.96,.058],material.holy,[.31,.50,.075],[0,0,-.04],"weapon");
      box("figure-greatsword-guard",[.38,.055,.085],material.gold,[.285,1.00,.075],[0,0,-.04],"weapon");
      cylinder("figure-greatsword-grip",hilt.length,.052,.052,material.leather,hilt.center,[0,0,hilt.tilt],8,"weapon");
      sphere("figure-greatsword-pommel",.085,material.gold,[.27,1.295,.075],[.85,.85,.85],6,"weapon");
      sphere("figure-greatsword-gem",.070,material.holy,[.285,.995,.105],[.72,.72,.42],6,"weapon");
      const aura=BABYLON.MeshBuilder.CreateTorus(`figure-greatsword-aura-${unit.id}`,{diameter:.34*scale,thickness:.018*scale,tessellation:18},this.scene);
      finish(aura,material.holy,[.30,.72,.075],[Math.PI/2,0,0],null,{part:"weapon",castShadow:false});
      if(figure.greatswordDetail){
        box("figure-greatsword-edge-l",[.018,.98,.060],material.holy,[.265,.50,.076],[0,0,-.04],"weapon");
        box("figure-greatsword-edge-r",[.018,.98,.060],material.holy,[.355,.50,.076],[0,0,-.04],"weapon");
        sphere("figure-greatsword-pommel-aura",.13,material.holy,[.27,1.295,.075],[.85,.85,.40],7,"weapon");
      }
    }

    if(figure.blessedGreatsword){
      // Knightly elven two-hand sword. Grip lies inside the existing right
      // glove; the blade is a wrist-owned part rather than a floating prop.
      // Forward (positive Z) faces the viewer and reads at tactical zoom.
      const blade=[
        [.245,.615,.10],[.38,.615,.10],
        [.385,.26,.105],[.355,.10,.105],[.315,.015,.102],
        [.275,.10,.105],[.242,.26,.105]
      ];
      custom("figure-blessed-sword-blade",blade,[
        0,1,2, 0,2,3, 0,3,4, 0,4,5, 0,5,6,
        2,1,0, 3,2,0, 4,3,0, 5,4,0, 6,5,0
      ],material.weapon,"weapon");
      box("figure-blessed-sword-fuller",[.030,.43,.018],material.armor,[.315,.395,.118],null,"weapon");
      box("figure-blessed-sword-gold-inlay",[.018,.33,.025],material.gold,[.315,.39,.136],null,"weapon");
      box("figure-blessed-sword-guard",[.41,.047,.095],material.gold,[.314,.638,.098],[0,0,-.045],"weapon");
      for(const side of [-1,1]){
        const tag=side<0?"l":"r";
        box(`figure-blessed-sword-wing-${tag}`,[.13,.036,.059],material.armor,[.314+side*.185,.655,.098],[0,0,side*.35],"weapon");
        sphere(`figure-blessed-sword-guard-gem-${tag}`,.048,material.gem,[.314+side*.14,.665,.137],[.7,.9,.5],6,"weapon");
      }
      cylinder("figure-blessed-sword-hilt",hilt.length,.066,.066,material.leatherDark,hilt.center,[0,0,hilt.tilt],8,"weapon");
      for(let i=0;i<4;i++){
        cylinder(`figure-blessed-sword-hilt-wrap-${i}`,.023,.073,.073,material.gold,[.307,.705+i*.060,.071],null,8,"weapon");
      }
      sphere("figure-blessed-sword-pommel",.090,material.gold,[.307,.972,.070],[.86,.96,.82],8,"weapon");
      sphere("figure-blessed-sword-pommel-jewel",.060,material.gem,[.307,.972,.122],[.62,.76,.33],7,"weapon");
      sphere("figure-blessed-sword-heart",.087,material.holy,[.315,.635,.165],[.69,.82,.42],8,"weapon");
      box("figure-blessed-sword-blessing",[.012,.39,.014],material.holy,[.315,.39,.153],null,"weapon");
      // Glove knuckles are attached to the arm, not the sword, so they
      // remain coherent when swinging and resetting the wrist pivot.
      for(let i=0;i<3;i++)box(`figure-blessed-sword-knuckle-${i}`,[.028,.040,.026],material.leatherDark,
        [.280+i*.028,.690+i*.008,.122],[0,0,-.12],"rightArm");
    }

    const entry=this.batchFigureParts(unit,signature,root,figureParts,meshes,material,height,definition);
    this.figureBuildStats.buildMs+=performance.now()-geometryBuildStart;
    return entry;
  }

  /** Shared Babylon quadruped geometry for four-legged and aquatic animal forms.
   *  Rendering only; no shape-specific movement or gameplay calculations.
   */
  createQuadruped(unit,definition){
    const shape=definition?.quadruped||{},seal=shape.species==='SEAL',hound=shape.species==='HOUND';
    const height=Math.max(.50,Number(definition.height||.98));
    const scale=height/(seal?.82:.98),colors=shape.colors||{};
    const root=new BABYLON.TransformNode(`unit-${unit.id}`,this.scene);
    root.metadata={kind:'unit',unitId:unit.id,visualKind:'QUADRUPED'};
    const meshes=[],quadParts={};
    const mat=(id,c)=>this.figureMaterial(`animal-${id}`,c);
    const fur=mat('fur',colors.fur||'#bf9b5e'),light=mat('light',colors.light||'#e3d3ad'),
      dark=mat('mark',colors.mark||'#5a4129'),eye=mat('eye',colors.eye||'#bacad2'),
      nose=mat('nose',colors.nose||'#292d34'),wet=mat('wet',colors.wet||'#77828c');
    // All moving joints share one canonical Babylon hierarchy. A paw pivots
    // under its upper leg, while the jaw pivots under the head; neither is a
    // separate actor or a mesh whose position is guessed from world coords.
    const part=(id,x,y,z,parent=root)=>{
      const node=new BABYLON.TransformNode(`animal-${id}-${unit.id}`,this.scene);
      node.parent=parent;node.position.set(x*scale,y*scale,z*scale);
      node.metadata={kind:'unit-part-root',unitId:unit.id,quadBase:{position:node.position.clone(),rotation:node.rotation.clone(),scaling:node.scaling.clone()}};
      quadParts[id]=node;return node;
    };
    part('body',0,.50,0);part('head',0,seal?.50:.69,seal?.43:.43);
    for(const z of ['front','rear'])for(const side of ['l','r'])part(`${z}-${side}`,side==='l'?-0.22:0.22,.41,z==='front'?.30:-.34);
    part('tail',0,.51,-.48);
    const add=(id,node,material,pos,dimensions,rot=null)=>{
      const mesh=BABYLON.MeshBuilder.CreateSphere(`${id}-${unit.id}`,{diameter:1,segments:8},this.scene);
      mesh.parent=node;mesh.position.set(pos[0]*scale,pos[1]*scale,pos[2]*scale);
      mesh.scaling.set(dimensions[0]*scale,dimensions[1]*scale,dimensions[2]*scale);
      if(rot)mesh.rotation.set(...rot);mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
      mesh.metadata={kind:'unit-part',unitId:unit.id,castShadow:true};meshes.push(mesh);return mesh;
    };
    if(seal){
      add('seal-body',quadParts.body,wet,[0,0,0],[.80,.56,1.52]);
      add('seal-belly',quadParts.body,light,[0,-.13,.10],[.69,.31,1.34]);
      add('seal-neck',quadParts.body,fur,[0,.06,.42],[.67,.48,.52]);
      add('seal-head',quadParts.head,fur,[0,0,0],[.60,.50,.58]);
      add('seal-forehead',quadParts.head,wet,[0,.17,.05],[.50,.20,.42]);
      add('seal-lower-jaw',quadParts.head,light,[0,-.20,.19],[.44,.16,.34]);
      add('seal-muzzle-left',quadParts.head,light,[-.14,-.14,.24],[.27,.20,.26]);
      add('seal-muzzle-right',quadParts.head,light,[.14,-.14,.24],[.27,.20,.26]);
      add('seal-nose',quadParts.head,nose,[0,-.09,.39],[.16,.13,.11]);
      for(const sign of [-1,1]){
        add(`seal-eye-${sign}`,quadParts.head,eye,[sign*.26,.13,.19],[.10,.105,.07]);
        const front=quadParts[`front-${sign<0?'l':'r'}`];
        add(`seal-flipper-${sign}`,front,fur,[sign*.17,-.16,.18],[.32,.11,.64],[0,sign*.23,sign*.12]);
        add(`seal-flipper-tip-${sign}`,front,wet,[sign*.23,-.19,.45],[.34,.075,.34]);
        const rear=quadParts[`rear-${sign<0?'l':'r'}`];
        add(`seal-tailfin-${sign}`,rear,wet,[sign*.14,-.17,-.40],[.36,.10,.42]);
        for(let i=-1;i<=1;i++){
          const whisker=BABYLON.MeshBuilder.CreateLines(`seal-whisker-${sign}-${i}-${unit.id}`,{
            points:[new BABYLON.Vector3(sign*.12*scale,-.15*scale,.33*scale),new BABYLON.Vector3(sign*.55*scale,(-.17+i*.05)*scale,.40*scale)]},this.scene);
          whisker.parent=quadParts.head;whisker.color=new BABYLON.Color3(.78,.79,.76);whisker.isPickable=false;
          meshes.push(whisker);
        }
      }
    }else{
      add('cat-body',quadParts.body,fur,[0,0,0],[.61,.48,1.25]);
      add('cat-chest',quadParts.body,light,[0,-.01,.39],[.52,.54,.50]);
      add('cat-neck',quadParts.body,fur,[0,.075,.42],[.40,.52,.36]);
      part('jaw',0,-.17,.19,quadParts.head);
      add('cat-head',quadParts.head,fur,[0,0,0],hound?[.48,.45,.59]:[.46,.42,.50]);
      add('cat-brow',quadParts.head,fur,[0,.15,.20],[.41,.17,.36]);
      add('cat-jaw',quadParts.jaw,light,[0,-.05,hound?.14:.04],hound?[.32,.14,.50]:[.34,.12,.31]);
      add('cat-muzzle',quadParts.head,light,[0,-.12,hound?.39:.28],hound?[.33,.22,.50]:[.31,.19,.27]);
      add('cat-nose',quadParts.head,nose,[0,-.12,hound?.65:.44],[.12,.09,.09]);
      for(const sign of [-1,1]){
        add(`cat-ear-${sign}`,quadParts.head,fur,[sign*(hound?.22:.29),hound?.37:.30,-.07],hound?[.15,.43,.17]:[.19,.25,.14],hound?[0,0,sign*-.21]:null);
        add(`cat-eye-${sign}`,quadParts.head,eye,[sign*.18,.10,.31],[.105,.085,.04]);
        add(`cat-tear-${sign}`,quadParts.head,dark,[sign*.195,-.035,.34],[.046,.18,.036],
          [0,0,sign*.10]);
        add(`cat-cheek-mark-${sign}`,quadParts.head,dark,[sign*.24,-.10,.19],[.095,.07,.06]);
        for(const z of ['front','rear']){
          const leg=quadParts[`${z}-${sign<0?'l':'r'}`];
          // The paws must not be rigidly welded to the thigh: the original
          // model rotated one capsule and therefore slid without footfall.
          const ankle=part(`${z}-${sign<0?'l':'r'}-paw`,0,-.26,0,leg);
          add(`cat-leg-${z}-${sign}`,leg,fur,[0,-.14,0],[.22,.39,.22]);
          add(`cat-foreleg-mark-${z}-${sign}`,leg,dark,[sign*.08,-.14,.09],[.050,.115,.065]);
          add(`cat-shin-${z}-${sign}`,ankle,fur,[0,.035,.01],[.18,.27,.18]);
          add(`cat-paw-${z}-${sign}`,ankle,light,[0,-.09,.075],[.26,.12,.33]);
        }
      }
      for(let i=0;i<(hound?0:16);i++){
        const z=-.40+(i%8)*.115,sign=i<8?-1:1;
        const x=sign*(.27+((i*3)%4)*.017),y=.07+(i%3)*.05;
        add(`cat-spot-${i}`,quadParts.body,dark,[x,y,z],[.095,.07,.09]);
      }
      for(let i=0;i<(hound?4:5);i++)add(`cat-tail-${i}`,quadParts.tail,hound?fur:i%2?fur:dark,
        [0,.025+i*(hound?.055:.024),-.12-i*.17],hound?[.20-i*.025,.16-i*.02,.28]:[.16,.14,.27],[i*.09,0,0]);
      if(hound)for(let i=0;i<5;i++)add(`hound-ridge-${i}`,quadParts.body,dark,[0,.28,-.37+i*.17],[.14,.29,.18],[.25,0,0]);
    }
    return{root,meshes,quadParts,kind:'QUADRUPED',height,lift:Number(definition.lift||0)};
  }

  createBird(unit,definition,signature=this.visualSignature(unit,definition),existingRoot=null){
    const bird=definition?.bird||{},colors=bird.colors||{};
    const height=Math.max(.35,Number(definition?.height||bird.height||.72)),scale=height/.72;
    const root=existingRoot??new BABYLON.TransformNode(`unit-${unit.id}`,this.scene);
    root.metadata={kind:"unit",unitId:unit.id,visualKind:"BIRD"};
    const meshes=[],birdParts={};
    const makePart=(name,pivot)=>{
      const node=new BABYLON.TransformNode(`unit-${unit.id}-${name}`,this.scene);
      node.parent=root;node.position.set(pivot[0]*scale,pivot[1]*scale,pivot[2]*scale);
      node.metadata={kind:"unit-part-root",unitId:unit.id,birdPart:name,birdBase:{position:node.position.clone(),rotation:node.rotation.clone(),scaling:node.scaling.clone()}};
      birdParts[name]=node;return node;
    };
    makePart("body",[0,.32,0]);makePart("head",[0,.49,.10]);makePart("leftWing",[-.12,.36,0]);makePart("rightWing",[.12,.36,0]);makePart("tail",[0,.27,-.15]);
    const bodyMat=this.figureMaterial("bird-body",colors.body||"#65452f"),wingMat=this.figureMaterial("bird-wing",colors.wing||"#4b3326"),lightMat=this.figureMaterial("bird-light",colors.light||"#d8c6a1"),headMat=this.figureMaterial("bird-head-light",colors.head||colors.light||"#e2dccb"),beakMat=this.figureMaterial("bird-beak",colors.beak||"#c89534"),eyeMat=this.figureMaterial("bird-eye",colors.eyes||"#d3a42e"),talonMat=this.figureMaterial("bird-talon",colors.talons||"#b18a4a");
    const material={body:bodyMat,wing:wingMat,light:lightMat,head:headMat,
      beak:beakMat,eye:eyeMat,talon:talonMat};
    // Bird wings/tail articulate through the SAME pivots as before. Share the
    // figure geometry batching owner for immutable bird primitives; keeping
    // a separate bird batching/shadow runtime would duplicate ownership.
    const template=this.figureTemplates.get(signature);
    if(template){
      this.figureBuildStats.templatesReused++;
      return this.instantiateFigureTemplate(unit,template,birdParts,root,material,height,definition,"BIRD");
    }
    const geometryBuildStart=performance.now();
    const finish=(mesh,mat,part,pos=null,rotation=null,scaling=null)=>{
      const node=birdParts[part]||root;mesh.parent=node;mesh.material=mat;mesh.isPickable=false;mesh.receiveShadows=true;
      const pivot=part==="body"?[0,.32,0]:part==="head"?[0,.49,.10]:part==="leftWing"?[-.12,.36,0]:part==="rightWing"?[.12,.36,0]:[0,.27,-.15];
      if(pos)mesh.position.set((pos[0]-pivot[0])*scale,(pos[1]-pivot[1])*scale,(pos[2]-pivot[2])*scale);
      if(rotation)mesh.rotation.set(...rotation);if(scaling)mesh.scaling.set(...scaling);
      mesh.metadata={kind:"unit-part",unitId:unit.id,birdPart:part,castShadow:true};meshes.push(mesh);return mesh;
    };
    const sphere=(name,d,mat,part,pos,scaling)=>finish(BABYLON.MeshBuilder.CreateSphere(`${name}-${unit.id}`,{diameter:d*scale,segments:6},this.scene),mat,part,pos,null,scaling);
    const raven=bird.species==="RAVEN"||bird.style==="MOON_RAVEN";
    sphere("bird-body",.34,bodyMat,"body",[0,.32,0],[1,1.05,1.25]);
    sphere("bird-chest",.22,lightMat,"body",[0,.34,.12],[.82,1.05,.72]);
    sphere("bird-head",.20,headMat,"head",[0,.50,.11],[1,.95,1]);
    sphere("bird-neck",.19,headMat,"body",[0,.405,.055],[1.02,1.15,.92]);
    const beak=BABYLON.MeshBuilder.CreateCylinder(`bird-beak-${unit.id}`,{height:(raven?.20:.16)*scale,diameterTop:0,diameterBottom:(raven?.115:.09)*scale,tessellation:6},this.scene);
    finish(beak,beakMat,"head",[0,.48,.245],[Math.PI/2,0,0]);
    sphere("bird-eye-l",.035,eyeMat,"head",[-.065,.525,.18],[.7,.7,.55]);sphere("bird-eye-r",.035,eyeMat,"head",[.065,.525,.18],[.7,.7,.55]);
    const wing=(name,part,sign)=>{
      const mesh=new BABYLON.Mesh(`${name}-${unit.id}`,this.scene),positions=[0,0,0,sign*.34*scale,.015*scale,-.02*scale,sign*.52*scale,-.02*scale,-.08*scale,sign*.30*scale,-.04*scale,.07*scale],indices=[0,1,2,0,2,3],normals=[];
      BABYLON.VertexData.ComputeNormals(positions,indices,normals);const data=new BABYLON.VertexData();Object.assign(data,{positions,indices,normals});data.applyToMesh(mesh);
      finish(mesh,wingMat,part);return mesh;
    };
    wing("bird-wing-l","leftWing",-1);wing("bird-wing-r","rightWing",1);

    const feather=(name,part,sign,y,z,length,rot)=>{
      const mesh=BABYLON.MeshBuilder.CreateBox(`${name}-${unit.id}`,{width:.075*scale,height:.018*scale,depth:length*scale},this.scene);
      finish(mesh,wingMat,part,[sign*(.18+Math.abs(z)*.16),y,z],[0,sign*rot,sign*.08]);
    };
    for(let i=0;i<(raven?6:4);i++){
      feather(`bird-primary-l-${i}`,"leftWing",-1,.34-i*.010,-.10-i*.055,.25+i*.035,.12+i*.05);
      feather(`bird-primary-r-${i}`,"rightWing",1,.34-i*.010,-.10-i*.055,.25+i*.035,.12+i*.05);
    }
    if(raven){
      for(let i=-2;i<=2;i++){
        const feather=BABYLON.MeshBuilder.CreateBox(`bird-raven-ruff-${i}-${unit.id}`,
          {width:.065*scale,height:.017*scale,depth:.20*scale},this.scene);
        finish(feather,wingMat,"head",[i*.056,.395,.01],[.30,i*.10,0]);
      }
      sphere('bird-raven-nape',.135,headMat,'head',[0,.455,-.04],[1,1,.68]);
    }

    for(let i=-1;i<=1;i++){
      const mesh=BABYLON.MeshBuilder.CreateBox(`bird-tail-feather-${i}-${unit.id}`,{width:.07*scale,height:.025*scale,depth:.36*scale},this.scene);
      finish(mesh,wingMat,"tail",[i*.07,.26,-.31],[.08,i*.08,0]);
    }

    for(const sign of [-1,1]){
      const legX=sign*.075;
      const leg=BABYLON.MeshBuilder.CreateCylinder(`bird-leg-${sign}-${unit.id}`,{height:.16*scale,diameter:.032*scale,tessellation:6},this.scene);
      finish(leg,talonMat,"body",[legX,.18,.035],[0,0,0]);
      for(let toe=0;toe<3;toe++){
        const claw=BABYLON.MeshBuilder.CreateCylinder(`bird-talon-${sign}-${toe}-${unit.id}`,{height:.10*scale,diameterTop:.012*scale,diameterBottom:.022*scale,tessellation:5},this.scene);
        finish(claw,talonMat,"body",[legX+(toe-1)*.025,.105,.085+toe*.012],[Math.PI/2.8,0,(toe-1)*.20]);
      }
    }

    const entry=this.batchFigureParts(unit,signature,root,birdParts,meshes,material,height,definition,"BIRD");
    this.figureBuildStats.buildMs+=performance.now()-geometryBuildStart;
    return entry;
  }

  createVerticalCue(unit){
    const ring=BABYLON.MeshBuilder.CreateTorus(
      `unit-vertical-cue-${unit.id}`,
      {diameter:.78,thickness:.045,tessellation:28},
      this.scene
    );
    const stem=BABYLON.MeshBuilder.CreateCylinder(
      `unit-vertical-stem-${unit.id}`,
      {height:1,diameter:.045,tessellation:10},
      this.scene
    );
    ring.isPickable=false;stem.isPickable=false;
    ring.setEnabled(false);stem.setEnabled(false);
    return{
      ring,stem,
      dispose:()=>{ring.dispose();stem.dispose();}
    };
  }

  updateVerticalCue(entry,unit){
    const cue=entry?.verticalCue;if(!cue)return;
    const mode=String(unit?.verticalMode||"");
    const visible=mode==="DIVING"||mode==="SINKING"||mode==="FLYING";
    cue.ring.setEnabled(visible);cue.stem.setEnabled(false);
    if(!visible)return;
    const submerged=mode==="DIVING"||mode==="SINKING",material=submerged?this.materials.submerged:this.materials.airborne;
    const surfaceWorld=Number(unit.verticalSurfaceZ??unit.renderZ??unit.z??0)*ELEVATION_HEIGHT;
    const unitWorld=Number(unit.renderZ??unit.z??0)*ELEVATION_HEIGHT;
    cue.ring.material=material;cue.stem.material=material;
    cue.ring.position.set(Number(unit.x||0)*TILE_SIZE,surfaceWorld+.055,Number(unit.y||0)*TILE_SIZE);
    cue.ring.scaling.setAll(submerged?1.06:.88);
    const span=unitWorld-surfaceWorld;
    if(Math.abs(span)>.08){
      cue.stem.setEnabled(true);
      cue.stem.position.set(Number(unit.x||0)*TILE_SIZE,surfaceWorld+span/2,Number(unit.y||0)*TILE_SIZE);
      cue.stem.scaling.set(1,Math.abs(span),1);
    }
  }

  createBillboard(unit,definition){
    const asset=this.baseAssetForFacing(unit,definition);
    if(!asset)return this.createCapsule(unit);

    const height=Math.max(.25,Number(definition.height||UNIT_VISUAL_HEIGHT));
    const width=Math.max(.15,Number(definition.width||height*.72));
    const root=new BABYLON.TransformNode(`unit-${unit.id}`,this.scene);
    root.metadata={kind:"unit",unitId:unit.id,visualKind:"BILLBOARD"};

    const plane=BABYLON.MeshBuilder.CreatePlane(
      `unit-billboard-${unit.id}`,
      {width,height,sideOrientation:BABYLON.Mesh.DOUBLESIDE},
      this.scene
    );
    plane.parent=root;
    plane.position.y=height/2;
    plane.billboardMode=BABYLON.Mesh.BILLBOARDMODE_Y;
    plane.isPickable=false;

    const material=new BABYLON.StandardMaterial(`unit-billboard-mat-${unit.id}`,this.scene);
    const texture=new BABYLON.Texture(asset,this.scene,true,false,BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
    texture.hasAlpha=true;
    material.diffuseTexture=texture;
    material.useAlphaFromDiffuseTexture=true;
    material.opacityTexture=texture;
    material.backFaceCulling=false;
    material.specularColor=BABYLON.Color3.Black();
    material.emissiveColor=new BABYLON.Color3(.08,.08,.08);
    plane.material=material;

    return{
      root,
      meshes:[plane],
      plane,
      texture,
      currentAsset:asset,
      kind:"BILLBOARD",
      height,
      lift:Number(definition.lift||0),
      dispose:()=>{
        texture.dispose();
        material.dispose();
      }
    };
  }

  updateDeployReadCue(entry){
    if(!entry.deployModelPending){
      entry.deployReadRing?.dispose();
      entry.deployReadRing=null;
      return;
    }
    if(!entry.deployReadRing){
      const B=BABYLON;
      const material=this.groundMarkerMaterial('HEALTHY');
      const ring=B.MeshBuilder.CreateTorus('deploy-reading-'+entry.lastUnit.id,
        {diameter:TILE_SIZE*.62,thickness:TILE_SIZE*.035,tessellation:24},this.scene);
      ring.isPickable=false;ring.metadata={kind:'deployment-loading',castShadow:false};
      ring.material=material;
      entry.deployReadRing=ring;
    }
    const root=entry.facingMarker.root.position;
    entry.deployReadRing.position.set(root.x,root.y+.04,root.z);
  }

  visualPoseResetParts(entry){
    return [
      ...Object.values(entry.figureParts||{}).map(node=>({node,base:node?.metadata?.figureBase})),
      ...Object.values(entry.birdParts||{}).map(node=>({node,base:node?.metadata?.birdBase})),
      ...Object.values(entry.quadParts||{}).map(node=>({node,base:node?.metadata?.quadBase}))
    ].filter(item=>item.node&&item.base);
  }

  deferredBodyAnchor(unit,kind,definition){
    const root=new BABYLON.TransformNode(`unit-${unit.id}`,this.scene);
    root.metadata={kind:"unit",unitId:unit.id,visualKind:kind};
    const height=kind==="FIGURE"?Math.max(.8,Number(definition?.height||definition?.figure?.height||UNIT_VISUAL_HEIGHT)):
      kind==="BIRD"?Math.max(.35,Number(definition?.height||definition?.bird?.height||.72)):
      this.capsuleVisualHeight(unit,definition);
    return {root,meshes:[],figureParts:kind==="FIGURE"?{}:undefined,birdParts:kind==="BIRD"?{}:undefined,kind,height,
      lift:kind!=="CAPSULE"?Number(definition?.lift||0):0,legacyBodyDeferred:true};
  }

  materializeDeferredBody(entry){
    if(!entry?.legacyBodyDeferred)return;
    const unit=entry.lastUnit;
    let visual;
    if(entry.kind==="FIGURE"){
      visual=this.createFigure(unit,entry.definition,entry.signature,entry.root);
    }else if(entry.kind==="BIRD"){
      visual=this.createBird(unit,entry.definition,entry.signature,entry.root);
    }else{
      visual=this.createCapsule(unit,entry.definition);
      const mesh=visual.root;
      mesh.name=`unit-fallback-${unit.id}`;
      mesh.parent=entry.root;
      mesh.material=this.materials[unit.team]??this.materials.NEUTRAL;
      visual.root=entry.root;
    }
    Object.assign(entry,visual,{legacyBodyDeferred:false});
    entry.poseResetParts=this.visualPoseResetParts(entry);
    this.setVisibility(entry,entry.visualOpacity??1);
    globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_LEGACY_BODY_BUILT',{character:unit.characterId});
  }

  createEntry(unit,definition,signature){
    const entryStart=performance.now();
    const kind=String(definition?.kind||"CAPSULE").toUpperCase();
    const figure=definition?.figure;
    const defer=!figure?.treeBark&&!figure?.stoneBody&&!unit.heldObjectType&&
      this.rosterPilot?.canDeferLegacyBody(unit,kind);
    const visual=defer?this.deferredBodyAnchor(unit,kind,definition):kind==="BILLBOARD"
      ?this.createBillboard(unit,definition)
      :kind==="FIGURE"
        ?this.createFigure(unit,definition,signature)
        :kind==="BIRD"
          ?this.createBird(unit,definition,signature)
          :kind==="QUADRUPED"
            ?this.createQuadruped(unit,definition)
            :kind==='AQUATIC_MONSTER'?(this.aquaticMonsterRig??=new AquaticMonsterRig(this.scene,this)).build(unit)
            :this.createCapsule(unit,definition);
    const facingMarker=this.createFacingMarker(unit);
    const animationBadge=null;
    const verticalCue=this.createVerticalCue(unit);
    const entry={
      ...visual,signature,facingMarker,animationBadge,verticalCue,definition,lastUnit:{...unit},baseScale:1,
      basePosition:new BABYLON.Vector3(0,0,0),baseMarkerPosition:new BABYLON.Vector3(0,0,0)
    };
    // Pivot membership and bind poses are immutable for this visual entry.
    // Keep references on the existing entry; no secondary animation owner.
    entry.poseResetParts=this.visualPoseResetParts(entry);
    this.entries.set(unit.id,entry);
    this.rosterPilot?.create(entry,unit);
    this.meshes.set(unit.id,entry.root);
    this.figureBuildStats.entriesCreated++;
    this.figureBuildStats.entryBuildMs+=performance.now()-entryStart;
    return entry;
  }

  ensureHeldBoulder(entry,unit){
    if(entry.heldBoulder&&!entry.heldBoulder.isDisposed?.())return entry.heldBoulder;
    const rock=BABYLON.MeshBuilder.CreateSphere(`held-boulder-${unit.id}`,{diameter:.95,segments:5},this.scene);
    rock.parent=entry.figureParts?.rightArm||entry.root;const bindScale=entry.height/1.74;
    rock.position.set(.21*bindScale,(entry.definition?.figure?.stoneBody?-.44:-.82)*bindScale,.37*bindScale);
    rock.scaling.set(1,.83,.92);rock.material=this.figureMaterial("held-stone","#6d6a60");rock.isPickable=false;
    entry.heldBoulder=rock;entry.heldBoulderLegacy={parent:rock.parent,position:rock.position.clone(),scaling:rock.scaling.clone()};
    entry.meshes.push(rock);return rock;
  }
  restoreHeldBoulder(entry){
    const rock=entry?.heldBoulder,legacy=entry?.heldBoulderLegacy;if(!rock||!legacy||rock.isDisposed?.())return;
    if(rock.parent!==legacy.parent){rock.parent=legacy.parent;rock.position.copyFrom(legacy.position);rock.scaling.copyFrom(legacy.scaling);}
    entry.heldBoulderNativeScale=null;
  }
  disposeEntry(id,{retireTemplate=false}={}){
    const morph=this.formMorphs.get(String(id));
    if(morph){morph.dispose();this.formMorphs.delete(String(id));}
    // Presentation ownership includes queued actions, even when the unit has
    // never had a drawable entry (e.g. an enemy hidden by fog/night).
    this.animationQueues.delete(id);
    this.activeAnimations.delete(id);
    const entry=this.entries.get(id);
    if(!entry)return;
    if(entry.kind==='AQUATIC_MONSTER')this.aquaticMonsterRig.release(entry);
    this.rosterPilot?.drop(entry,true,false,retireTemplate);
    entry.dispose?.();
    entry.deployReadRing?.dispose();
    entry.animationBadge?.dispose?.();
    entry.verticalCue?.dispose?.();
    entry.facingMarker?.root?.dispose?.();
    entry.root?.dispose?.();
    this.entries.delete(id);
    this.figureBuildStats.entriesDisposed++;
    this.meshes.delete(id);
  }

  setVisibility(entry,value){
    if(entry)entry.visualOpacity=value;
    for(const mesh of entry?.meshes||[])mesh.visibility=value;
    for(const mesh of entry?.facingMarker?.meshes||[])mesh.visibility=value;
  }

  applyFacing(entry,unit,definition,facingOverride=null,animationState="IDLE",resolvedAnimation=null){
    const facing=normalizeFacing(facingOverride??unit?.facing),angle=FACING_ANGLE[facing];
    entry.facingMarker.root.rotation.y=angle;
    if(entry.kind==='AQUATIC_MONSTER')entry.targetYaw=angle;
    else if(entry.kind!=="BILLBOARD")entry.root.rotation.y=angle;

    const animation=resolvedAnimation||this.animationDefinition(unit,animationState);
    const ownsFacing=!!(animation?.facingAssets||definition?.facingAssets);
    if(entry.kind==="BILLBOARD"&&entry.plane){
      if(ownsFacing){entry.plane.scaling.x=1;return;}
      const base=String(definition?.baseFacing||"E").toUpperCase();
      if(facing==="E"||facing==="W"){
        const eastSign=base==="W"?-1:1;
        entry.plane.scaling.x=facing==="E"?eastSign:-eastSign;
      }else{
        entry.plane.scaling.x=base==="W"?-1:1;
      }
    }
  }

  setBillboardAsset(entry,unit,state,facing,progress=0,resolvedAnimation=null){
    if(entry.kind!=="BILLBOARD"||!entry.texture)return;
    const animation=resolvedAnimation||this.animationDefinition(unit,state),
      asset=this.animationAsset(unit,entry.definition,state,facing,animation);
    if(asset&&asset!==entry.currentAsset){
      entry.texture.updateURL(asset);
      entry.currentAsset=asset;
    }

    const sheet=animation?.sheet;
    if(!sheet){
      entry.texture.uScale=1;entry.texture.vScale=1;entry.texture.uOffset=0;entry.texture.vOffset=0;
      return;
    }
    const columns=Math.max(1,Number(sheet.columns||1)),rows=Math.max(1,Number(sheet.rows||1));
    const frames=Array.isArray(sheet.frames)&&sheet.frames.length?sheet.frames:Array.from({length:columns*rows},(_,i)=>i);
    const loop=animation?.loop===true;
    const raw=loop?Math.floor((performance.now()/1000)*Number(sheet.fps||animation.fps||8)):Math.min(frames.length-1,Math.floor(clamp01(progress)*frames.length));
    const frame=Number(frames[raw%frames.length]||0),col=frame%columns,row=Math.floor(frame/columns)%rows;
    entry.texture.uScale=1/columns;entry.texture.vScale=1/rows;
    entry.texture.uOffset=col/columns;entry.texture.vOffset=row/rows;
  }

  // BattleTest uses the existing render clock and actual per-unit queues.
  // Preview events never enter Game State, server transport or the effect engine.
  stopMotionPreview(){
    for(const [id,a] of this.activeAnimations)if(a.event?.preview===true)this.activeAnimations.delete(id);
    for(const [id,queue] of this.animationQueues){
      const remaining=queue.filter(e=>e.preview!==true);
      if(remaining.length)this.animationQueues.set(id,remaining);else this.animationQueues.delete(id);
    }
  }
  previewMotion(events,{speed=1}={}){
    this.stopMotionPreview();
    if(this.activeAnimations.size||this.animationQueues.size||!Array.isArray(events)||!events.length)return false;
    if(events.some(e=>!this.entries?.has(String(e.unitId))))return false;
    const allowed=new Set(['IDLE','WALK','ATTACK','CAST','HURT','DODGE','PARRY','BLOCK','DEATH']);
    if(events.some(e=>!allowed.has(e.state)))return false;
    const rate=Math.max(.25,Math.min(2,Number(speed)||1));
    for(let i=0;i<events.length;i++){
      const e=events[i],id=String(e.unitId),sequence=-1000000+i;
      const event={...e,type:'UNIT_ANIMATION',unitId:id,sequence,preview:true,
        duration:this.debugDuration(e)/rate};
      if(Number.isInteger(e.after)&&e.after>=0&&e.after<i)event.afterSequence=-1000000+e.after;
      else delete event.afterSequence;
      const queue=this.animationQueues.get(id)||[];queue.push(event);this.animationQueues.set(id,queue);
    }
    return true;
  }

  // Associate only visible, actorless results in this drain. Never write timing
  // metadata onto authoritative receipts or infer a victim from hidden state.
  cardImpactPending(sequence){
    return this.cardImpactBursts?.()?.some(b=>b.event.sequence===sequence&&b.event.cardId&&!b.impacted)===true;
  }

  cardImpactLinks(events){
    const links=new Map();
    const cardIds=new Set(events.filter(e=>e.type==="CARD_EFFECT").map(e=>e.sequence));
    for(const e of events)if(Number.isSafeInteger(e.forceImpactSequence)&&cardIds.has(e.forceImpactSequence))
      links.set(e,e.forceImpactSequence);
    const free=e=>e&&e.actionSequence==null&&e.afterSequence==null&&!e.skillId&&Number.isSafeInteger(e.sequence);
    const distance=(p,c)=>Math.abs(p.x-c.x)+Math.abs(p.y-c.y);
    const boundary=e=>e.type==="CARD_EFFECT"||e.state==="ATTACK"||e.state==="CAST";
    for(let i=0;i<events.length;i++){
      const card=events[i];
      if(card?.type!=="CARD_EFFECT"||!free(card))continue;
      const data=globalThis.CardDatabase?.get(card.cardId),effect=data?.effect;
      if(effect?.presentation?.type!=="METEOR_STRIKE")continue;
      const wave=effect.shockwave,outer=effect.radius+Number(wave?.outerRadius||0);
      const displaced=new Map(),dead=new Set(),matched=new Set();
      // The reducer commits lethal outcomes and flight paths before CARD_EFFECT.
      // Look back only through the adjacent pre-impact block of this cast.
      for(let j=i-1;j>=0;j--){
        const e=events[j];
        if(!free(e)||e.sequence>=card.sequence||boundary(e))break;
        if(e.state==="DEATH"&&e.causeType==="SPELL"&&e.causeName===data.name&&distance(e,card)<=outer){
          dead.add(e.unitId);
        }else if(e.type==="UNIT_FLOAT_TEXT"&&e.kind==="DAMAGE"&&e.afterDeath&&dead.has(e.unitId)){
          // The capped lethal amount is not necessarily the nominal damage.
        }else if(e.state==="WALK"&&["AIRBORNE_FORCE","FORCED_MOVE"].includes(e.kind)&&e.path?.length>1&&
          distance(e.path[0],card)>effect.radius&&distance(e.path[0],card)<=outer){
          displaced.set(e.unitId,e);
        }else break;
        if(!links.has(e))links.set(e,card.sequence);
      }
      // A state delta has no spell id. Require the canonical matching pair,
      // position, damage and ordering. Never capture an unrelated bare float.
      for(let j=i+1;j<events.length;j++){
        const hit=events[j],text=events[j-1];
        if(!hit||boundary(hit)||!["UNIT_FLOAT_TEXT","UNIT_ANIMATION"].includes(hit.type))break;
        if(!free(hit)||!free(text)||matched.has(hit.unitId)||hit.state!=="HURT"||hit.source!=="STATE_DELTA"||
          text.type!=="UNIT_FLOAT_TEXT"||text.kind!=="DAMAGE"||text.unitId!==hit.unitId||
          text.x!==hit.x||text.y!==hit.y||text.value!==hit.damage||
          !(card.sequence<text.sequence&&text.sequence<hit.sequence))continue;
        const path=displaced.get(hit.unitId),origin=path?.path[0]||hit;
        const d=distance(origin,card);
        if(d>outer||hit.damage!==(d<=effect.radius?effect.damage:wave?.damage))continue;
        matched.add(hit.unitId);links.set(text,card.sequence);links.set(hit,card.sequence);
      }
    }
    return links;
  }

  enqueueEvents(events=[],visibleIds=new Set(),previouslyRenderedIds=new Set()){
    if(events.some(e=>e?.type==='UNIT_ANIMATION'))this.stopMotionPreview();
    // Events are facts about gameplay, NOT an animation history for later
    // discovery. Only play actions for units already visible in the preceding
    // published scene and still visible now. A newly revealed unit starts at
    // its current snapshot pose; it must not replay its unseen enemy turn.
    // Preserve the visible, same-cell combat sequence that precedes a linked
    // lethal contact (including a counter later killed by Ganfan). Do not
    // replay a hidden unit's route or an attack from an undisclosed tile.
    const impacts=this.cardImpactLinks?.(events);
    const deaths=new Map((events||[]).filter(e=>e?.type==="UNIT_ANIMATION"&&e.state==="DEATH"&&Number.isSafeInteger(e.afterSequence)).map(e=>[String(e.unitId),e]));
    for(const event of events||[]){
      if(event?.type!=="UNIT_ANIMATION"||!event.unitId)continue;
      const id=String(event.unitId);
      if(!previouslyRenderedIds.has(id))continue;
      if(event.kind==='TRANSPORT_PASSENGER'&&(!previouslyRenderedIds.has(String(event.transportCarrierId))||
         !visibleIds.has(String(event.transportCarrierId))))continue;
      if(!visibleIds.has(id)&&event.state!=="DEATH"){
        const death=deaths.get(id);
        const carried=event.kind==='TRANSPORT_PASSENGER'&&death&&event.sequence<=death.afterSequence&&
          previouslyRenderedIds.has(String(event.transportCarrierId))&&visibleIds.has(String(event.transportCarrierId));
        const fatalForce=death&&death.afterSequence===event.sequence&&isForcedDisplacement(event)&&
          event.path.at(-1).x===death.x&&event.path.at(-1).y===death.y;
        if(!carried&&!fatalForce&&(!death||event.sequence>=death.sequence||event.x!==death.x||event.y!==death.y||
          !["ATTACK","CAST","PARRY","BLOCK","DODGE","HURT"].includes(event.state)||event.path||
          (event.targetId&&!previouslyRenderedIds.has(String(event.targetId)))))continue;
      }
      const queue=this.animationQueues.get(id)||[];
      // The same committed event can be offered again on a render retry.
      // A repeated sequence must not extend an active movement or replay it.
      if(Number.isSafeInteger(event.sequence)&&
         (this.activeAnimations.get(id)?.event?.sequence===event.sequence||queue.some(e=>e.sequence===event.sequence)))continue;
      if(event.state==="DEATH"&&!Number.isSafeInteger(event.afterSequence))queue.splice(0);
      if(queue.some(e=>e.state==="DEATH"))continue;
      queue.push(impacts?.has(event)?{...event,cardImpactSequence:impacts.get(event)}:{...event});
      this.animationQueues.set(id,queue);
    }
  }

  hasDeathPending(id){
    const active=this.activeAnimations.get(id)?.event;
    if(active?.state==="DEATH"&&!active.preview)return true;
    return (this.animationQueues.get(id)||[]).some(event=>event.state==="DEATH"&&!event.preview);
  }

  debugDuration(event){
    const raw=Math.max(1,Number(event?.duration||300));
    if(event?.preview||!this.animationDebug)return raw;
    return Math.max(raw,Number(DEBUG_MIN_DURATION[event?.state]||0));
  }

  startNext(id,now){
    if(this.activeAnimations.has(id))return this.activeAnimations.get(id);
    const queue=this.animationQueues.get(id)||[];
    if(!queue.length)return null;
    const next=queue[0];
    if(next.cardImpactSequence!=null&&this.cardImpactPending?.(next.cardImpactSequence))return null;
    const waveContact=next?.waveContactSequence??(next?.waveSweep===true&&isWaveSweep(next)?next.waveSequence:null);
    if(Number.isSafeInteger(waveContact)&&isForcedDisplacement(next)&&
       this.waveContactReady?.(waveContact,next.path[0])===false){
      // Bounded renderer-local wait, not a gameplay lock. A stalled or
      // missing wave, reconnect or stale receipt can never hold this queue.
      next.waveWaitAt??=now;
      if(now-next.waveWaitAt<3000)return null;
    }
    if(Number.isSafeInteger(next.afterSequence)&&next.afterSequence<next.sequence){
      for(const active of this.activeAnimations.values()){
        if(active.event.sequence!==next.afterSequence)continue;
        if((now-active.startedAt)/active.duration<clamp01(next.afterProgress??1))return null;
      }
      // A dependency may be omitted by visibility filtering or consumed by
      // another queue. Wait only for a receipt actually queued locally.
      for(const pending of this.animationQueues.values()){
        if(pending.some(e=>e.sequence===next.afterSequence))return null;
      }
    }
    const event=queue.shift();
    if(!queue.length)this.animationQueues.delete(id);
    const active={event,startedAt:now,duration:this.debugDuration(event)};
    this.activeAnimations.set(id,active);
    return active;
  }

  positionFor(entry,point){
    if(entry.kind==='AQUATIC_MONSTER'){
      const unit=entry.lastUnit||point,f=unit.footprint||{width:2,height:2};
      return new BABYLON.Vector3((Number(point.x)+(f.width-1)/2)*TILE_SIZE,
        unit.aquaticStranded===true?Number(point.renderZ??point.z??unit.renderZ??unit.z??0)*ELEVATION_HEIGHT:
          this.aquaticMonsterRig.surfaceY(unit,point),(Number(point.y)+(f.height-1)/2)*TILE_SIZE);
    }
    const footprint=entry.lastUnit?.footprint||point?.footprint||{};
    const x=(Number(point?.x||0)+(Math.max(1,Number(footprint.width)||1)-1)/2)*TILE_SIZE,z=(Number(point?.y||0)+(Math.max(1,Number(footprint.height)||1)-1)/2)*TILE_SIZE;
    const baseY=Number(point?.renderZ??point?.z??0)*ELEVATION_HEIGHT,lift=Number(entry.lift||0);
    const y=entry.kind==="CAPSULE"?baseY+entry.height/2+lift:baseY+lift;
    return new BABYLON.Vector3(x,y,z);
  }

  markerPositionFor(point,entry=null){
    if(entry?.kind==='AQUATIC_MONSTER')return this.positionFor(entry,point);
    const footprint=entry?.lastUnit?.footprint||point?.footprint||{};
    return new BABYLON.Vector3((Number(point?.x||0)+(Math.max(1,Number(footprint.width)||1)-1)/2)*TILE_SIZE,
      Number(point?.renderZ??point?.z??0)*ELEVATION_HEIGHT,(Number(point?.y||0)+(Math.max(1,Number(footprint.height)||1)-1)/2)*TILE_SIZE);
  }

  resetPose(entry,unit){
    entry.root.position.copyFrom(entry.basePosition);
    entry.facingMarker.root.position.copyFrom(entry.baseMarkerPosition);
    entry.root.rotation.x=0;
    entry.root.rotation.z=0;
    entry.root.scaling.setAll(entry.baseScale);
    if(entry.plane)entry.plane.rotation.z=0;
    if(entry.definition?.figure?.sideSword&&entry.figureParts?.sword&&entry.figureParts.sword.parent!==entry.root)
      entry.figureParts.sword.parent=entry.root;
    const parts=entry.figureParts||{};
    for(const side of ['left','right']){
      const lower=parts[side+'Forearm'];if(lower&&lower.parent!==parts[side+'Arm'])lower.parent=parts[side+'Arm'];
    }
    if(parts.weapon?.metadata?.secondaryGrip&&parts.weapon.parent!==parts.rightArm)parts.weapon.parent=parts.rightArm;
    for(const {node,base} of entry.poseResetParts||[]){
      node.position.copyFrom(base.position);
      node.rotation.copyFrom(base.rotation);
      node.scaling.copyFrom(base.scaling);
    }
    // updateFrame() applies the resolved facing exactly once after reset.
    // A second IDLE-facing evaluation here was overwritten immediately.
  }

  gripArmGeometry(entry,side){
    const parts=entry.figureParts,upper=parts[side+'Arm'],lower=parts[side+'Forearm'];
    if(!lower||!upper)return null;
    const arr=v=>[v.x,v.y,v.z];
    const restA=arr(lower.metadata.figureBase.position).map((v,i)=>v*arr(upper.scaling)[i]);
    const restB=lower.metadata.handOffset;
    return {upper,lower,restA,restB,shoulder:arr(upper.position),a:vlen(restA),b:vlen(restB)};
  }
  alignGripBone(node,from,to){
    const a=new BABYLON.Vector3(...vunit(from)),b=new BABYLON.Vector3(...vunit(to));
    const d=Math.max(-1,Math.min(1,BABYLON.Vector3.Dot(a,b)));
    let q;
    if(d<-.999999){const spare=Math.abs(a.x)<.9?BABYLON.Axis.X:BABYLON.Axis.Z;
      q=BABYLON.Quaternion.RotationAxis(BABYLON.Vector3.Cross(a,spare).normalize(),Math.PI);
    }else{const c=BABYLON.Vector3.Cross(a,b);q=new BABYLON.Quaternion(c.x,c.y,c.z,1+d).normalize();}
    node.rotation.copyFrom(q.toEulerAngles());
  }
  solveGripArm(entry,side,target,geometry=this.gripArmGeometry(entry,side)){
    if(!geometry)return null;
    const {upper,lower,restA,restB,shoulder,a,b}=geometry;
    const sol=solveGripElbow(shoulder,target,a,b,[side==='left'?-1:1,-.4,-.4]);
    this.alignGripBone(upper,restA,vsub(sol.elbow,shoulder));
    lower.parent=entry.root;lower.position.set(...sol.elbow);
    this.alignGripBone(lower,restB,vsub(sol.hand,sol.elbow));
    return sol.hand;
  }
  applyGripConstraints(entry,state,event,progress){
    const parts=entry.figureParts,weapon=parts?.weapon;
    if(!parts||!parts.rightForearm)return;
    const root=entry.root,arr=v=>[v.x,v.y,v.z];
    const toRoot=node=>node.computeWorldMatrix(true).multiply(root.computeWorldMatrix(true).clone().invert());
    if(weapon?.metadata?.secondaryGrip&&parts.leftForearm){
      const r=this.gripArmGeometry(entry,'right'),l=this.gripArmGeometry(entry,'left'),matrix=toRoot(weapon);
      const pos=new BABYLON.Vector3(),scale=new BABYLON.Vector3(),rotation=new BABYLON.Quaternion();
      if(!matrix.decompose(scale,rotation,pos))return;
      // Keep the authored weapon rotation, but use true unscaled grip spacing.
      const secondary=BABYLON.Vector3.TransformNormal(new BABYLON.Vector3(...weapon.metadata.secondaryGrip),
        BABYLON.Matrix.Compose(BABYLON.Vector3.One(),rotation,BABYLON.Vector3.Zero()));
      const first=arr(pos),second=vadd(first,arr(secondary));
      const shift=fitGripTranslation(first,second,r.shoulder,l.shoulder,r.a+r.b,l.a+l.b);
      weapon.parent=root;weapon.position.set(...vadd(first,shift));weapon.rotation.copyFrom(rotation.toEulerAngles());
      this.solveGripArm(entry,'right',vadd(first,shift),r);this.solveGripArm(entry,'left',vadd(second,shift),l);
      return;
    }
    const string=entry.meshes?.find(m=>m.metadata?.bowString),bow=parts.bow;
    if(!string||!bow)return;
    const rest=string.metadata.restString;
    const shot=(state==='ATTACK'||state==='CAST')&&this.figureAttackType(entry,event)==='SHOT';
    if(!shot){if(string.metadata.drawn){string.updateVerticesData(BABYLON.VertexBuffer.PositionKind,rest,true);string.metadata.drawn=false;}return;}
    const beat=motionBeat(event,progress),t=beat.phase;
    // Release at the actual contact midpoint; no extra projectile is generated.
    const draw=beat.finished?0:clamp01(t/.42)*(1-clamp01((t-.50)/.10));
    if(draw<=0){if(string.metadata.drawn){string.updateVerticesData(BABYLON.VertexBuffer.PositionKind,rest,true);string.metadata.drawn=false;}return;}
    const matrix=toRoot(bow),mid=rest.slice(3,6),center=arr(BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(...mid),matrix));
    const r=this.gripArmGeometry(entry,'right');
    // Pull toward the drawing shoulder; travel is limited by the actual arm's
    // rest reach rather than guessed offsets in tile/world coordinates.
    const toward=vunit(vsub(r.shoulder,center)),target=vadd(center,vmul(toward,(r.a+r.b)*.48*draw));
    const hand=this.solveGripArm(entry,'right',target,r);
    const local=arr(BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(...hand),matrix.clone().invert()));
    const points=rest.slice();points.splice(3,3,...local);
    string.updateVerticesData(BABYLON.VertexBuffer.PositionKind,points,true);string.metadata.drawn=true;
  }

  applyDrawnSword(entry,state,event){
    const parts=entry.figureParts;
    if(!entry.definition?.figure?.sideSword||!parts?.sword||!parts.rightArm)return;
    const type=this.figureAttackType(entry,event);
    if(state!=="PARRY"&&!(["ATTACK","CAST"].includes(state)&&["SLASH","PIERCE"].includes(type)))return;
    const scale=Number(entry.definition?.height||UNIT_VISUAL_HEIGHT)/1.74;
    const shoulder=parts.rightArm.metadata.figurePivot;
    // Same authored right-glove anchor as the existing arming sword.
    parts.sword.parent=parts.rightArm;
    parts.sword.position.set((.307-shoulder[0])*scale,(.70-shoulder[1])*scale,(.070-shoulder[2])*scale);
  }

  applyFigureWalk(entry,definition,local){
    const parts=entry.figureParts;
    if(entry.kind!=="FIGURE"||!parts)return;

    const motion=definition?.figureMotion||{};
    const cycle=local*Math.PI*2;
    const stride=Math.sin(cycle);
    const followLag=Number(motion.followLag??.65);
    const capeFollow=Math.sin(cycle-followLag);
    const braidFollow=Math.sin(cycle-followLag*.82);

    const legSwing=Number(motion.legSwing??.50);
    const armSwing=Number(motion.armSwing??.34);
    const bowSwing=Number(motion.bowSwing??armSwing*.78);
    const bodySway=Number(motion.bodySway??.025);
    const torsoBob=Number(motion.torsoBob??.018);
    const capeSwing=Number(motion.capeSwing??.11);
    const capeTwist=Number(motion.capeTwist??.045);
    const braidSwing=Number(motion.braidSwing??.16);
    const braidTwist=Number(motion.braidTwist??.07);

    if(parts.leftLeg)parts.leftLeg.rotation.x+=stride*legSwing;
    if(parts.rightLeg)parts.rightLeg.rotation.x-=stride*legSwing;
    if(parts.leftArm)parts.leftArm.rotation.x-=stride*armSwing*(entry.definition?.figure?.fieldTowerShield?.20:1);
    if(parts.rightArm)parts.rightArm.rotation.x+=stride*armSwing;
    if(entry.definition?.figure?.fieldTowerShield&&parts.shield){
      parts.shield.rotation.z+=stride*.024;
      parts.shield.rotation.y+=capeFollow*.017;
    }
    if(parts.bow)parts.bow.rotation.x-=stride*bowSwing;

    if(parts.body){
      parts.body.rotation.z+=stride*bodySway;
      parts.body.position.y+=Math.abs(stride)*torsoBob;
    }
    if(parts.cape){
      parts.cape.rotation.x+=capeFollow*capeSwing;
      parts.cape.rotation.z+=Math.sin(cycle-followLag*.55)*capeTwist;
    }
    if(parts.braid){
      parts.braid.rotation.x+=braidFollow*braidSwing;
      parts.braid.rotation.z+=Math.sin(cycle-followLag*1.15)*braidTwist;
    }
    if(parts.hairBack){
      parts.hairBack.rotation.x+=braidFollow*(braidSwing*.72);
      parts.hairBack.rotation.z+=Math.sin(cycle-followLag)*braidTwist*.62;
    }
    if(parts.skirt)parts.skirt.rotation.x+=capeFollow*(capeSwing*.38);
    if(parts.weapon)parts.weapon.rotation.x+=stride*.055;
    if(parts.leftWeapon)parts.leftWeapon.rotation.x-=stride*Number(motion.leftWeaponSwing??armSwing*.92);
    if(parts.rightWeapon)parts.rightWeapon.rotation.x+=stride*armSwing*.92;
    if(parts.tail){
      parts.tail.rotation.y+=Math.sin(cycle*.72-followLag)*.16;
      parts.tail.rotation.z+=Math.sin(cycle-followLag*.45)*.12;
    }
  }

  applyFigureWingPose(entry,unit,phase,{moving=false,now=performance.now(),attack=false}={}){
    const parts=entry.figureParts,wingMotion=entry.definition?.figure?.wingMotion;
    if(entry.kind!=="FIGURE"||!parts?.leftWing||!parts?.rightWing||!wingMotion)return false;
    const air=String(unit?.verticalMode||unit?.character?.verticalMobility?.defaultMode||"").toUpperCase()==="FLYING";
    const cycle=(moving?phase*3.3:now/1100)*Math.PI*2;
    const flap=Math.sin(cycle)*(air?Number(wingMotion.flightFlap??.25):Number(wingMotion.groundFlap??.04));
    const open=air?Number(wingMotion.flightSpread??.24):Number(wingMotion.groundFold??.38);
    parts.leftWing.rotation.z-=open+flap;
    parts.rightWing.rotation.z+=open+flap;
    parts.leftWing.rotation.y+=air?-.07:.45;
    parts.rightWing.rotation.y+=air?.07:-.45;
    if(parts.halo)parts.halo.rotation.z+=Math.sin(cycle*.42)*.025;
    if(air){
      entry.root.position.y+=Math.sin(cycle*.5)*Number(wingMotion.hoverBob??.045);
      if(parts.hairBack)parts.hairBack.rotation.x+=.12+flap*.15;
      if(parts.skirt)parts.skirt.rotation.x+=.08+flap*.10;
    }
    return true;
  }

  recordHumanoidWaterPose(entry,unit,mode,motion,wave,follow,deep,moving){
    const waterPose=entry.rosterPilot?.waterPose;
    if(waterPose){
      const drowning=mode==="SINKING"&&unit?.waterBreathing!==true;
      const kick=wave*Number(deep?motion.diveKick??.38:motion.surfaceKick??.26);
      waterPose.mode=mode;
      waterPose.pitch=Number(deep?motion.divePitch??-1.02:motion.surfacePitch??-.18);
      waterPose.leftLegX=kick;waterPose.rightLegX=-kick;
      waterPose.leftArmX=(deep?-.42:-.18)-(drowning?.42+wave*.30:moving?wave*.38:0);
      waterPose.rightArmX=(deep?-.48:-.22)+(drowning?-.42+follow*.30:moving?wave*.38:0);
      waterPose.leftArmZ=follow*(drowning?.31:.08);
      waterPose.rightArmZ=-follow*.08-(drowning?wave*.23:0);
      waterPose.headX=drowning?-.28:0;
      waterPose.bodyZ=wave*Number(motion.bodyRoll??.035);
    }
  }

  recordCapsuleWaterPose(entry,unit,phase,moving,now){
    if(entry.kind!=="CAPSULE"||!entry.rosterPilot?.waterPose||entry.rosterPilot.waterRig?.stroke)return;
    const mode=unit?.verticalMode;
    if(mode!=="SWIMMING"&&mode!=="DIVING"&&mode!=="SINKING")return;
    const cycle=(moving?phase:now/1000)*Math.PI*2,motion=entry.definition?.figure?.aquaticMotion||{};
    this.recordHumanoidWaterPose(entry,unit,mode,motion,Math.sin(cycle),Math.sin(cycle-.85),mode!=="SWIMMING",moving);
  }

  applyFigureAquaticPose(entry,unit,phase,{moving=false,now=performance.now()}={}){
    const parts=entry.figureParts;if(entry.kind!=="FIGURE"||!parts)return false;
    const mode=String(unit?.verticalMode||"").toUpperCase();
    if(mode!=="SWIMMING"&&mode!=="DIVING"&&mode!=="SINKING")return false;
    const motion=entry.definition?.figure?.aquaticMotion||{};
    const cycle=(moving?phase:now/1000)*Math.PI*2;
    const wave=Math.sin(cycle),follow=Math.sin(cycle-.85),deep=mode==="DIVING"||mode==="SINKING";
    entry.root.rotation.x+=Number(deep?motion.divePitch??-1.02:motion.surfacePitch??-.18);
    entry.root.position.y+=wave*Number(deep?motion.diveBob??.025:motion.surfaceBob??.045);
    if(parts.body)parts.body.rotation.z+=wave*Number(motion.bodyRoll??.035);
    if(parts.leftLeg)parts.leftLeg.rotation.x+=wave*Number(deep?motion.diveKick??.38:motion.surfaceKick??.26);
    if(parts.rightLeg)parts.rightLeg.rotation.x-=wave*Number(deep?motion.diveKick??.38:motion.surfaceKick??.26);
    if(parts.leftArm){parts.leftArm.rotation.x+=deep?-.42:-.18;parts.leftArm.rotation.z+=follow*.08;}
    if(parts.rightArm){parts.rightArm.rotation.x+=deep?-.48:-.22;parts.rightArm.rotation.z-=follow*.08;}
    if(mode==="SINKING"&&unit?.waterBreathing!==true){
      if(parts.leftArm){parts.leftArm.rotation.x-=.42+wave*.30;parts.leftArm.rotation.z+=follow*.23;}
      if(parts.rightArm){parts.rightArm.rotation.x-=.42-follow*.30;parts.rightArm.rotation.z-=wave*.23;}
      if(parts.head)parts.head.rotation.x-=.28;
    }else if(moving){
      if(parts.leftArm)parts.leftArm.rotation.x-=wave*.38;
      if(parts.rightArm)parts.rightArm.rotation.x+=wave*.38;
    }
    this.recordHumanoidWaterPose(entry,unit,mode,motion,wave,follow,deep,moving);
    if(parts.weapon){parts.weapon.rotation.x+=deep?-.36:-.12;parts.weapon.rotation.z+=wave*.035;}
    if(parts.hairBack){parts.hairBack.rotation.x+=Number(motion.hairFloat??.34)+follow*.16;parts.hairBack.rotation.z+=wave*.10;}
    if(parts.braid){parts.braid.rotation.x+=Number(motion.hairFloat??.34)+follow*.14;parts.braid.rotation.z-=wave*.08;}
    if(parts.skirt){parts.skirt.rotation.x+=Number(motion.drapeFloat??.30)+follow*.18;parts.skirt.rotation.z-=wave*.08;}
    if(parts.cape){parts.cape.rotation.x+=Number(motion.drapeFloat??.30)+follow*.14;parts.cape.rotation.z+=wave*.06;}
    return true;
  }

  applyBirdPose(entry,state,progress,now){
    const parts=entry.birdParts;if(entry.kind!=="BIRD"||!parts)return;
    const moving=state==="WALK",speed=moving?3.0:1.65,phase=(moving?progress:now/1000)*Math.PI*2*speed,flap=Math.sin(phase);
    if(parts.leftWing)parts.leftWing.rotation.z=-.28-flap*.72;
    if(parts.rightWing)parts.rightWing.rotation.z=.28+flap*.72;
    if(parts.tail)parts.tail.rotation.x=.08+Math.sin(phase*.5)*.08;
    if(parts.body)parts.body.rotation.x=-.04+Math.sin(phase*.5)*.035;
    entry.root.position.y+=Math.sin(phase*.5)*.035;
  }

  attackTypeFor(event){
    const id=event?.skillId;if(!id)return"";
    try{return String(globalThis.SkillDatabase?.get?.(id)?.attackType||"").toUpperCase();}
    catch(_error){return"";}
  }

  attackClassFor(event){
    const id=event?.skillId;if(!id)return"";
    try{return String(globalThis.SkillDatabase?.get?.(id)?.attackClass||"").toUpperCase();}
    catch(_error){return"";}
  }

  figureAttackType(entry,event){
    const type=String(event?.audio?.attackType||this.attackTypeFor(event)).toUpperCase();
    // Combat resolves INHERIT from equipment. Reuse the visible weapon's
    // generic FIGURE capability rather than branching on unit/skill IDs.
    // Verdict remains pure HOLY magic for gameplay. Its visible choreography,
    // however, is a physical two-handed sword swing originating at the wielder.
    // Only this presentation mapping changes; BattleResolution never reads it.
    if(event?.skillId==="templar_verdict"&&type==="MAGIC")return "VERDICT_SLASH";
    // A holy magical rain starts with a real bow draw; the canonical damage
    // classification remains MAGIC, only the visible hand motion is SHOT.
    if(event?.skillId==="angel_holy_arrow_rain"&&type==="MAGIC")return "SHOT";
    if(type!=="INHERIT")return type;
    const figure=entry?.definition?.figure||{};
    if(figure.fieldSpear)return"PIERCE";
    if(figure.fieldWarHammer)return"STRIKE";
    if(figure.fieldBow||figure.holyBow||figure.bow===true)return"SHOT";
    if(figure.armingSword||figure.blessedGreatsword||figure.greatsword||figure.arenaGreatsword||figure.fieldGreatsword)return"SLASH";
    return type;
  }

  applyFigureAttack(entry,unit,event,progress){
    const beat=motionBeat(event,progress);
    if(event?.blinkCombo&&event?.transitCommitted&&event.path?.length){
      const point=beat.finished?event.path.at(-1):event.path[Math.min(beat.index,event.path.length-1)];
      entry.root.position.copyFrom(this.positionFor(entry,point));
      entry.facingMarker.root.position.copyFrom(this.markerPositionFor(point,entry));
      if(Number.isFinite(event.targetX)&&Number.isFinite(event.targetY)){
        const facing=facingFromDelta(event.targetX-point.x,event.targetY-point.y,event.facing);
        this.applyFacing(entry,unit,entry.definition,facing,'ATTACK');event={...event,facing};
      }
    }
    if(beat.finished)return true;
    return this.applyFigureAttackBeat(entry,unit,event,beat.phase,beat.index);
  }
  applyFigureAttackBeat(entry,unit,event,progress,contactIndex=0){
    const parts=entry.figureParts;if(entry.kind!=="FIGURE"||!parts)return false;
    const type=this.figureAttackType(entry,event),facing=normalizeFacing(event?.facing??unit?.facing),vector=FACING_VECTOR[facing]||FACING_VECTOR.S;
    const ease=value=>{const t=clamp01(value);return t*t*(3-2*t);};

    if(entry.definition?.figure?.treeBark){
      const wind=ease(progress/.30),release=ease((progress-.30)/.28),recover=ease((progress-.64)/.36);
      const lift=wind*(1-recover),drive=release*(1-recover);
      const throwing=event?.skillId==="treant_boulder_throw";
      if(parts.rightArm){parts.rightArm.rotation.x-=lift*(throwing?1.25:.95)+drive*(throwing?.35:.70);parts.rightArm.rotation.z-=lift*.20-drive*.22;}
      if(parts.leftArm){parts.leftArm.rotation.x-=lift*(throwing?.75:.25);parts.leftArm.rotation.z+=lift*.12;}
      if(parts.head)parts.head.rotation.x+=lift*.06-drive*.14;
      entry.root.rotation.x+=drive*.055;
      return true;
    }

    if(event?.skillId==="lion_flash"&&event.transitCommitted===true&&event.path?.length>=2){
      // Reference: sprint / crouch / low forward dash / recover. The route
      // is the committed LINE transit, not a generated displacement.
      const t=clamp01(progress),drive=ease((t-.20)/.52),wind=Math.sin(Math.PI*clamp01(t/.40)),
        slash=Math.sin(Math.PI*clamp01((t-.20)/.65));
      const route=event.path,scaled=drive*(route.length-1),i=Math.min(route.length-2,Math.floor(scaled)),f=scaled-i;
      const a=route[i],b=route[i+1];
      const point={x:lerp(a.x,b.x,f),y:lerp(a.y,b.y,f),z:lerp(a.z,b.z,f)};
      entry.root.position.copyFrom(this.positionFor(entry,point));
      entry.facingMarker.root.position.copyFrom(this.markerPositionFor(point,entry));
      if(parts.rightArm){parts.rightArm.rotation.x-=wind*.65+slash*.35;parts.rightArm.rotation.z+=slash*1.12-wind*.55;}
      if(parts.leftArm){parts.leftArm.rotation.x-=wind*.54+slash*.20;parts.leftArm.rotation.z-=slash*.72-wind*.42;}
      if(parts.weapon)parts.weapon.rotation.z+=slash*.78-wind*.36;
      if(parts.body){parts.body.rotation.y+=slash*.42;parts.body.rotation.x+=slash*.14;}
      if(parts.leftLeg)parts.leftLeg.rotation.x+=wind*.48-slash*.42;
      if(parts.rightLeg)parts.rightLeg.rotation.x-=wind*.30-slash*.34;
      entry.root.position.y-=wind*.08;
      if(parts.cape)parts.cape.rotation.x+=slash*.32;
      return true;
    }

    const motion=event?.motion||globalThis.UnitAnimationEngine?.motionForSkill?.(globalThis.SKILLS?.[event?.skillId],event);
    if(motion==='SHIELD_BASH'&&parts.shield&&parts.leftArm){
      const wind=ease(progress/.25)*(1-ease((progress-.74)/.26)),drive=Math.sin(Math.PI*clamp01((progress-.24)/.52));
      parts.leftArm.rotation.x-=wind*.55+drive*.82;parts.shield.rotation.x-=wind*.24;
      if(parts.rightArm)parts.rightArm.rotation.x+=drive*.25;
      if(parts.leftLeg)parts.leftLeg.rotation.x-=drive*.38;
      if(parts.rightLeg)parts.rightLeg.rotation.x+=drive*.23;
      if(parts.body)parts.body.rotation.x+=drive*.18;
      entry.root.position.x+=vector.x*drive*.32;entry.root.position.z+=vector.z*drive*.32;
      return true;
    }
    if(['GROUND_SMASH','EXECUTION','SWEEP','RIPOSTE','DANCE_CUT'].includes(motion)&&
       (parts.weapon||parts.sword)&&!entry.definition?.figure?.dualDaggers){
      const figure=entry.definition?.figure||{},weapon=figure.sideSword?parts.sword:parts.weapon;
      if(!weapon)return false;
      const overhead=motion==='GROUND_SMASH'||motion==='EXECUTION',dance=motion==='DANCE_CUT',riposte=motion==='RIPOSTE';
      const side=dance&&Number(event.danceStep??event.deathDanceStep??1)%2===0?-1:1;
      const wind=ease(progress/(riposte?.15:.30))*(1-ease((progress-.70)/.30));
      const strike=Math.sin(Math.PI*clamp01((progress-(riposte?.12:.27))/.48));
      if(parts.rightArm){parts.rightArm.rotation.x-=wind*(overhead?1.30:.46)+strike*(overhead?-.55:.32);parts.rightArm.rotation.z+=side*(strike*(overhead?.38:1.20)-wind*.52);}
      weapon.rotation.x-=wind*(overhead?1.05:.30)-strike*(overhead?1.45:.22);
      weapon.rotation.z+=side*(strike*(overhead?.20:1.24)-wind*.42);
      if(parts.leftArm&&!figure.twoHanded){parts.leftArm.rotation.z-=side*strike*.36;parts.leftArm.rotation.x+=wind*.16;}
      if(parts.body){parts.body.rotation.y+=side*(strike*.52-wind*.20);parts.body.rotation.x+=strike*(overhead?.28:.09);}
      if(parts.leftLeg)parts.leftLeg.rotation.x-=strike*.30;
      if(parts.rightLeg)parts.rightLeg.rotation.x+=wind*.26;
      if(parts.cape)parts.cape.rotation.z+=side*strike*.22;
      entry.root.position.y-=strike*(overhead?.10:.045);
      entry.root.position.x+=vector.x*strike*(riposte?.40:.23);entry.root.position.z+=vector.z*strike*(riposte?.40:.23);
      return true;
    }
    if(type==="VERDICT_SLASH"&&parts.weapon){
      // Draw holy energy into the real sword while it rises, then drive a
      // deliberate two-handed sweep forward. The VFX attaches to this weapon
      // pivot, so sword and light cannot diverge as the figure animates.
      const raise=ease(progress/.39),release=ease((progress-.39)/.34),
        recover=ease((progress-.78)/.22);
      const ready=raise*(1-recover),strike=release*(1-recover);
      const drive=Math.sin(Math.PI*clamp01((progress-.39)/.38));
      if(parts.rightArm){parts.rightArm.rotation.x-=ready*.98-strike*.51;
        parts.rightArm.rotation.z-=ready*.37+strike*1.10;}
      if(parts.leftArm){parts.leftArm.rotation.x-=ready*.74-strike*.34;
        parts.leftArm.rotation.z+=ready*.42-strike*.88;}
      parts.weapon.rotation.x-=ready*.58-strike*.35;
      parts.weapon.rotation.z-=ready*.55+strike*1.46;
      if(parts.body){parts.body.rotation.y-=ready*.20+drive*.44;
        parts.body.rotation.x+=drive*.11;}
      if(parts.cape){parts.cape.rotation.z+=drive*.19;parts.cape.rotation.x+=ready*.10;}
      if(parts.hairBack)parts.hairBack.rotation.z+=drive*.10;
      entry.root.position.x+=vector.x*drive*.32;
      entry.root.position.z+=vector.z*drive*.32;
      return true;
    }

    if(type==="SHOT"&&parts.bow){
      const recover=ease((progress-.66)/.34),raise=ease(progress/.22)*(1-recover),
        draw=ease((progress-.10)/.32)*(1-ease((progress-.50)/.10));
      if(parts.leftArm){parts.leftArm.rotation.x-=raise*1.15;parts.leftArm.rotation.z-=raise*.34;}
      if(parts.rightArm){parts.rightArm.rotation.x-=raise*.84;parts.rightArm.rotation.z+=draw*.92-recover*.16;}
      parts.bow.rotation.x-=raise*.88;parts.bow.rotation.z+=raise*.16;
      if(entry.definition?.figure?.holyBow||entry.definition?.figure?.fieldBow){
        // Pull the free hand toward the nocked string, then release. The held
        // bow remains a child of the left wrist throughout the animation.
        if(parts.rightArm&&!parts.rightForearm){
          parts.rightArm.position.x-=draw*(entry.definition.figure.fieldBow?.40:.28);
          parts.rightArm.position.z+=draw*.10;
        }
        if(entry.definition.figure.holyBow){
          if(parts.leftWing)parts.leftWing.rotation.z-=draw*.28;
          if(parts.rightWing)parts.rightWing.rotation.z+=draw*.28;
          if(parts.bow)parts.bow.rotation.y+=raise*.10;
        }
      }
      if(parts.body){parts.body.rotation.y-=draw*.20;parts.body.rotation.z-=draw*.06;}
      if(parts.cape)parts.cape.rotation.x+=draw*.12-recover*.07;
      if(parts.hairBack)parts.hairBack.rotation.x+=draw*.08;
      if(parts.braid)parts.braid.rotation.x+=draw*.10;
      entry.root.position.x-=vector.x*draw*.08;entry.root.position.z-=vector.z*draw*.08;
      return true;
    }

    const dualDaggers=entry.definition?.figure?.dualDaggers===true;
    if(type==='SLASH'&&dualDaggers&&event?.skillId==='cat_feral_feast'&&
       parts.leftWeapon&&parts.rightWeapon){
      // Four contact beats driven by ONE canonical animation event. The HUD
      // already aligns each server damage event with the quarter of this event.
      // Never teleport the Game State; this is a weapon/pivot-only lunge.
      const step=contactIndex,phase=clamp01(progress);
      const bite=Math.sin(Math.PI*clamp01((phase-.06)/.90));
      const left=step%2===0,drive=bite*(1+.08*step);
      if(parts.leftArm){parts.leftArm.rotation.x+=(left?-1.30:.30)*drive;
        parts.leftArm.rotation.z+=(left?-.66:.15)*drive;}
      if(parts.rightArm){parts.rightArm.rotation.x+=(left?.30:-1.30)*drive;
        parts.rightArm.rotation.z+=(left?-.15:.66)*drive;}
      parts.leftWeapon.rotation.z+=(left?-1.48:.22)*drive;
      parts.rightWeapon.rotation.z+=(left?-.22:1.48)*drive;
      if(parts.body){parts.body.rotation.y+=(left?.27:-.27)*drive;
        parts.body.rotation.x+=drive*.11;}
      if(parts.head)parts.head.rotation.x-=drive*.11;
      if(parts.tail)parts.tail.rotation.y+=(left?-.32:.32)*drive;
      entry.root.position.x+=vector.x*drive*.27;
      entry.root.position.z+=vector.z*drive*.27;
      return true;
    }
    if(type==="PIERCE"&&entry.definition?.figure?.fieldSpear&&parts.leftWeapon){
      // Start upright, level the spear at the wrist, then project the point
      // forward. LEFT glove, shaft and tip remain on one inherited transform.
      const wind=ease(progress/.27);
      const drive=Math.sin(Math.PI*clamp01((progress-.24)/.57));
      const recover=ease((progress-.80)/.20);
      const aim=Math.max(0,wind-recover);
      if(parts.leftArm){
        parts.leftArm.rotation.x-=aim*.48+drive*.24;
        parts.leftArm.rotation.z+=aim*.12;
      }
      parts.leftWeapon.rotation.x+=aim*1.62+drive*.39;
      parts.leftWeapon.rotation.y+=aim*.04;
      if(parts.rightArm){parts.rightArm.rotation.x-=aim*.28;parts.rightArm.rotation.z-=aim*.16;}
      if(parts.body){parts.body.rotation.y+=drive*.12;parts.body.rotation.x+=drive*.07;}
      if(parts.cape){parts.cape.rotation.x+=drive*.16;parts.cape.rotation.z+=drive*.05;}
      entry.root.position.x+=vector.x*drive*.44;
      entry.root.position.z+=vector.z*drive*.44;
      return true;
    }

    if(type==="PIERCE"&&dualDaggers&&parts.rightWeapon){
      const ranged=this.attackClassFor(event)==="RANGED";
      if(ranged){
        const draw=ease(progress/.32),throwPhase=Math.sin(Math.PI*clamp01((progress-.22)/.58));
        if(parts.rightArm){parts.rightArm.rotation.x+=draw*.68-throwPhase*1.34;parts.rightArm.rotation.z-=draw*.44+throwPhase*.18;}
        parts.rightWeapon.rotation.x+=draw*.72-throwPhase*1.55;parts.rightWeapon.rotation.z-=draw*.28;
        if(parts.leftArm)parts.leftArm.rotation.z+=draw*.18;
        if(parts.body)parts.body.rotation.y+=draw*.20-throwPhase*.34;
        if(parts.cape)parts.cape.rotation.z-=throwPhase*.12;
        if(parts.tail)parts.tail.rotation.y-=throwPhase*.18;
        return true;
      }
      const ready=ease(progress/.22),thrust=Math.sin(Math.PI*clamp01((progress-.14)/.70));
      if(parts.rightArm){parts.rightArm.rotation.x-=ready*.46+thrust*1.02;parts.rightArm.rotation.z+=ready*.18;}
      if(parts.leftArm){parts.leftArm.rotation.x+=ready*.18;parts.leftArm.rotation.z-=ready*.36;}
      parts.rightWeapon.rotation.x-=ready*.58+thrust*1.08;parts.rightWeapon.rotation.z-=ready*.10;
      parts.leftWeapon.rotation.z+=ready*.28;
      if(parts.body){parts.body.rotation.x+=thrust*.05;parts.body.rotation.y-=thrust*.16;}
      if(parts.tail)parts.tail.rotation.y+=thrust*.22;
      entry.root.position.x+=vector.x*thrust*.62;entry.root.position.z+=vector.z*thrust*.62;
      return true;
    }

    if(type==="PIERCE"&&parts.weapon){
      const ready=ease(progress/.24),thrust=Math.sin(Math.PI*clamp01((progress-.16)/.68));
      const twoHanded=entry.definition?.figure?.twoHanded===true;
      if(parts.rightArm){parts.rightArm.rotation.x-=ready*(twoHanded?.66:.55)+thrust*(twoHanded?1.04:.92);parts.rightArm.rotation.z+=ready*(twoHanded?.28:.20);}
      if(parts.leftArm){
        if(twoHanded){parts.leftArm.rotation.x-=ready*.48+thrust*.72;parts.leftArm.rotation.z-=ready*.30;}
        else parts.leftArm.rotation.x+=ready*.20;
      }
      parts.weapon.rotation.x-=ready*(twoHanded?.72:.65)+thrust*(twoHanded?1.08:.93);parts.weapon.rotation.z-=ready*.12;
      if(parts.body){parts.body.rotation.x+=thrust*(twoHanded?.08:.06);parts.body.rotation.z-=thrust*.08;}
      if(parts.cape)parts.cape.rotation.x+=thrust*(twoHanded?.20:.16);
      if(parts.hairBack)parts.hairBack.rotation.x+=thrust*.12;
      entry.root.position.x+=vector.x*thrust*(twoHanded?.66:.58);entry.root.position.z+=vector.z*thrust*(twoHanded?.66:.58);
      return true;
    }

    if(type==="STRIKE"&&parts.weapon&&entry.definition?.figure?.fieldWarHammer){
      const brace=ease(progress/.24);
      const impact=Math.sin(Math.PI*clamp01((progress-.24)/.55));
      const recover=ease((progress-.79)/.21);
      if(parts.rightArm){parts.rightArm.rotation.x-=brace*.77+impact*.63-recover*.20;parts.rightArm.rotation.z-=brace*.34+impact*.22;}
      parts.weapon.rotation.x-=brace*.32+impact*.63;
      parts.weapon.rotation.z-=impact*.28;
      if(parts.leftArm&&entry.definition?.figure?.fieldTowerShield)parts.leftArm.rotation.x-=brace*.22;
      if(parts.shield)parts.shield.rotation.x+=brace*.16-impact*.08;
      if(parts.body){parts.body.rotation.y-=brace*.13+impact*.16;parts.body.rotation.x+=impact*.07;}
      if(parts.cape)parts.cape.rotation.x+=impact*.15;
      entry.root.position.x+=vector.x*impact*.24;
      entry.root.position.z+=vector.z*impact*.24;
      return true;
    }

    if(type==="STRIKE"&&parts.weapon&&entry.definition?.figure?.twoHanded===true){
      const wind=ease(progress/.30),impact=Math.sin(Math.PI*clamp01((progress-.22)/.62));
      if(parts.rightArm){parts.rightArm.rotation.x-=wind*.82-impact*.30;parts.rightArm.rotation.z-=wind*.52+impact*.54;}
      if(parts.leftArm){parts.leftArm.rotation.x-=wind*.74-impact*.24;parts.leftArm.rotation.z+=wind*.46-impact*.48;}
      parts.weapon.rotation.x-=wind*.88+impact*.62;parts.weapon.rotation.z-=wind*.44-impact*.78;
      if(parts.body){parts.body.rotation.x-=wind*.10;parts.body.rotation.y-=wind*.24-impact*.28;}
      if(parts.cape)parts.cape.rotation.z+=impact*.24;
      entry.root.position.x+=vector.x*impact*.30;entry.root.position.z+=vector.z*impact*.30;
      return true;
    }

    if(type==="SLASH"&&dualDaggers&&parts.leftWeapon&&parts.rightWeapon){
      const wind=ease(progress/.22);
      const multiple=Number(event?.hitCount)>1;
      const first=multiple?(contactIndex%2===0?Math.sin(Math.PI*clamp01((progress-.12)/.68)):0):Math.sin(Math.PI*clamp01((progress-.12)/.50));
      const second=multiple?(contactIndex%2===1?Math.sin(Math.PI*clamp01((progress-.12)/.68)):0):Math.sin(Math.PI*clamp01((progress-.42)/.50));
      if(parts.rightArm){parts.rightArm.rotation.x-=wind*.36+first*.64;parts.rightArm.rotation.z-=wind*.52-first*1.05+second*.28;}
      if(parts.leftArm){parts.leftArm.rotation.x-=wind*.24+second*.62;parts.leftArm.rotation.z+=wind*.48+second*1.00-first*.22;}
      parts.rightWeapon.rotation.z-=wind*.48-first*1.28+second*.24;
      parts.leftWeapon.rotation.z+=wind*.44+second*1.24-first*.20;
      if(parts.body){parts.body.rotation.y-=first*.34;parts.body.rotation.y+=second*.40;parts.body.rotation.z+=(second-first)*.06;}
      if(parts.cape)parts.cape.rotation.z+=(second-first)*.18;
      if(parts.tail){parts.tail.rotation.y+=(first-second)*.28;parts.tail.rotation.z+=(second-first)*.16;}
      const dash=Math.max(first,second);entry.root.position.x+=vector.x*dash*.34;entry.root.position.z+=vector.z*dash*.34;
      return true;
    }

    if(type==="SLASH"&&(parts.sword||parts.weapon)){
      const figure=entry.definition?.figure||{},twoHanded=figure.twoHanded===true;
      const weapon=(figure.armingSword||figure.blessedGreatsword||figure.greatsword||figure.arenaGreatsword||figure.fieldGreatsword)
        ?parts.weapon:(parts.sword||parts.weapon);
      const wind=ease(progress/(twoHanded?.32:.22))*(1-ease((progress-.70)/.30)),
        swing=Math.sin(Math.PI*clamp01((progress-(twoHanded?.24:.14))/(twoHanded?.60:.66)));
      if(parts.rightArm){parts.rightArm.rotation.x-=wind*(twoHanded?.70:.48);parts.rightArm.rotation.z-=wind*(twoHanded?.78:.64)-swing*(twoHanded?1.42:1.28);}
      if(twoHanded&&parts.leftArm){parts.leftArm.rotation.x-=wind*.60+swing*.18;parts.leftArm.rotation.z+=wind*.55-swing*.96;}
      weapon.rotation.x-=wind*(twoHanded?.44:.30);weapon.rotation.z-=wind*(twoHanded?.72:.55)-swing*(twoHanded?1.52:1.36);
      if(parts.body){parts.body.rotation.y-=wind*(twoHanded?.30:.22)-swing*(twoHanded?.55:.42);parts.body.rotation.z-=swing*(twoHanded?.08:0);}
      if(parts.leftLeg)parts.leftLeg.rotation.x+=wind*(twoHanded?.20:.08)-swing*(twoHanded?.26:.12);
      if(parts.rightLeg)parts.rightLeg.rotation.x-=wind*(twoHanded?.26:.10)-swing*(twoHanded?.18:.08);
      if(twoHanded)entry.root.position.y-=wind*.055+swing*.025;
      if(parts.cape)parts.cape.rotation.z+=swing*(twoHanded?.22:.16);
      if(parts.hairBack)parts.hairBack.rotation.z+=swing*(twoHanded?.12:.06);
      entry.root.position.x+=vector.x*swing*(twoHanded?.34:.26);entry.root.position.z+=vector.z*swing*(twoHanded?.34:.26);
      return true;
    }
    return false;
  }

  transportBodyEnvelope(entry){
    const k=entry?.rosterPilot;
    const height=Math.max(.01,Number(entry?.height)||1),scale=Math.max(.01,Number(entry?.baseScale)||1);
    // The roster model is an independent world-space slot. Reuse its actual
    // loaded geometry bounds and ground normalization, not a guessed unit
    // type or a per-frame CPU skin/vertex pass. Ignore its held weapons.
    if(k?.status==='loaded'&&k.slot&&k.geometry?.length&&globalThis.BABYLON?.Mesh?.MinMax){
      const body=k.geometry.filter(m=>m.isEnabled?.(false)!==false&&m.isVisible!==false&&
        !/war_maul|gear-axe|centaur_axe_weapon|claw|bow|shield|sword|arrow|weapon/i.test(m.name));
      if(body.length){
        for(const m of body)m.computeWorldMatrix?.(true);
        const {min,max}=BABYLON.Mesh.MinMax(body);
        const floor=Number(k.ground||0)*scale+(entry.kind==='CAPSULE'?height/2:0);
        const lower=Number(min?.y)-Number(k.slot.position.y)-floor;
        const upper=Number(max?.y)-Number(k.slot.position.y)-floor;
        if(Number.isFinite(lower)&&Number.isFinite(upper)&&upper>lower&&upper-lower<height*3)
          return {min:lower,max:upper,source:'roster-bounds'};
      }
    }
    return {min:0,max:height*scale,source:'entry-height'};
  }

  transportAttachmentOffset(entry,carrier,event){
    const cached=entry.transportVisualAnchor;
    if(cached&&cached.group===event.transportGroup&&cached.carrier===event.transportCarrierId)return cached.offset;
    const a=this.transportBodyEnvelope(carrier),b=this.transportBodyEnvelope(entry);
    // An aerial passenger stays below the carrier's lowest body point,
    // not intersecting the carrier's boots/head. A seal carries above its
    // back surface. A small positive clearance handles floating precision.
    const clearance=.025;
    const offset=event.transportMode==='AIR'?a.min-b.max-clearance:a.max-b.min+clearance;
    entry.transportVisualAnchor={group:event.transportGroup,carrier:event.transportCarrierId,offset,
      carrierBounds:a,passengerBounds:b};
    return offset;
  }

  applyWalk(entry,unit,event,progress,definition={}){
    const points=event.path||[];
    if(points.length<2)return;
    if(event.kind==="TRANSPORT_PASSENGER"){
      const carrier=this.entries.get(String(event.transportCarrierId));
      if(!carrier)return;
      // Both models are existing visible entries. This only changes passenger
      // transforms; it never allocates a duplicate, skin, material or mesh.
      const sample=(path,p)=>{
        const n=clamp01(p)*(path.length-1),i=Math.min(path.length-2,Math.floor(n)),t=n-i;
        return {x:lerp(path[i].x,path[i+1].x,t),y:lerp(path[i].y,path[i+1].y,t),z:lerp(path[i].z,path[i+1].z,t)};
      };
      const attachment=point=>{
        const p=this.positionFor(entry,point);
        p.y+=this.transportAttachmentOffset(entry,carrier,event);
        return p;
      };
      const t=clamp01(progress);
      if(event.transportStage==='RELEASE'){
        const a=attachment(points[0]),b=this.positionFor(entry,points.at(-1));
        const q=event.transportDrop?t*t:t;
        entry.root.position.copyFrom(BABYLON.Vector3.Lerp(a,b,q));
      }else{
        // Read the actual carrier receipt's phase when still active; don't
        // guess from the passenger's later final snapshot or actor order.
        const driver=this.activeAnimations.get(String(event.transportCarrierId));
        const phase=driver?.event?.sequence===event.afterSequence?clamp01((this.frameNow-driver.startedAt)/driver.duration):t;
        const p=attachment(sample(points,phase));
        if(event.transportOrigin){
          const a=this.positionFor(entry,event.transportOrigin),lift=clamp01(phase/.28);
          entry.root.position.copyFrom(BABYLON.Vector3.Lerp(a,p,lift));
        }else entry.root.position.copyFrom(p);
      }
      entry.facingMarker.root.position.copyFrom(entry.root.position);
      return;
    }
    if(String(event?.kind||"").toUpperCase()==="TELEPORT"){
      // Instant relocation is never interpolated through intervening terrain.
      // The combat position has already been committed by the gameplay engine.
      // Gameplay has already committed the teleport destination. Replaying its
      // origin for the first half of WALK would snap a completed blood drain
      // back to the original tile in the renderer, even while Game State stays
      // at the destination. The origin remains only in the event path for
      // diagnostics; a TELEPORT has no in-between visual positions.
      const point=points[points.length-1];
      entry.root.position.copyFrom(this.positionFor(entry,point));
      entry.facingMarker.root.position.copyFrom(this.markerPositionFor(point,entry));
      return;
    }
    const swept=event?.waveSweep===true&&isWaveSweep(event),t=clamp01(progress);
    const travel=swept?t*t*(3-2*t):t;
    const scaled=travel*(points.length-1),index=Math.min(points.length-2,Math.floor(scaled)),local=scaled-index;
    const a=points[index],b=points[index+1];
    const point={x:lerp(a.x,b.x,local),y:lerp(a.y,b.y,local),z:lerp(a.z,b.z,local)};
    entry.root.position.copyFrom(this.positionFor(entry,point));
    entry.facingMarker.root.position.copyFrom(this.markerPositionFor(point,entry));
    const travelKind=String(event?.kind||'').toUpperCase(),backstep=travelKind==='BACKSTEP',leap=travelKind==='LEAP'||backstep;
    // FIGURE, BIRD and CAPSULE all use the same official coordinate system.
    // An arc in terrain-level units travels from the *original* height to the
    // actual destination height. The ground marker stays on the ground.
    if(leap)entry.root.position.y+=Math.sin(Math.PI*clamp01(progress))*
      Math.max(0,Number(event.arcHeight??.9))*ELEVATION_HEIGHT;
    const facing=backstep||swept||isForcedDisplacement(event)?(event.facing||unit.facing):facingFromDelta(Number(b.x)-Number(a.x),Number(b.y)-Number(a.y),event.facing||unit.facing);
    this.applyFacing(entry,unit,entry.definition,facing,"WALK");
    if(swept&&entry.kind!=='AQUATIC_MONSTER'){
      // Passive loss of footing: one impulse and recovery, never cyclic gait.
      // Preserve actual facing, weapon grip, path and authoritative elevation.
      const force=Math.pow(Math.sin(Math.PI*t),.7);
      const f=FACING_VECTOR[normalizeFacing(facing)],first=points[0],last=points.at(-1);
      const dx=last.x-first.x,dz=last.y-first.y,length=Math.max(1e-6,Math.hypot(dx,dz));
      const forward=(dx*f.x+dz*f.z)/length,side=(dx*f.z-dz*f.x)/length;
      const fallTilt=entry.kind==='QUADRUPED'?.76:1.20;
      entry.root.rotation.x+=force*forward*fallTilt;
      entry.root.rotation.z-=force*side*fallTilt;
      // Floating is visual only and driven by the current deformed water
      // triangle. Keep part of a previously visible body above the surface
      // without changing the path/ground marker or exposing submerged actors.
      // No dry-land bob or arbitrary vertical throw when water is absent.
      const originMode=event.waveOriginMode,canFloat=['GROUND','GROUNDED','LAND','WADING','SWIMMING'].includes(originMode)&&
        !['DIVING','SINKING'].includes(unit.verticalMode);
      const surface=canFloat?this.waveSurfaceY?.(event.waveSequence,point):null;
      if(Number.isFinite(surface)){
        // Cache the actual body envelope once per single receipt. Its
        // projected height shrinks as the existing body rolls over.
        const anchor=entry.waveVisualEnvelope;
        const bounds=anchor?.sequence===event.sequence?anchor.bounds:this.transportBodyEnvelope(entry);
        if(anchor?.sequence!==event.sequence)entry.waveVisualEnvelope={sequence:event.sequence,bounds};
        const projected=Math.max(.05,(bounds.max-bounds.min)*Math.cos(force*fallTilt));
        // Aim for head/upper torso exposed, feet remain below the real water.
        const wetRoot=surface-projected*.30;
        const lift=Math.max(0,wetRoot-entry.root.position.y);
        entry.root.position.y+=force*lift;
      }
      const pose={mode:'WAVE_SWEEP',pitch:0,leftArmX:-.38*force,rightArmX:-.30*force,
        leftArmZ:.72*force,rightArmZ:-.62*force,leftLegX:.52*force,rightLegX:-.32*force,
        headX:-.18*force,bodyZ:.12*force,
        fl:-.55*force,fr:-.34*force,hl:.50*force,hr:.28*force,
        fll:.20*force,frr:.13*force,hll:-.16*force,hrr:-.12*force,head:-.16*force};
      if(entry.rosterPilot?.waterPose)Object.assign(entry.rosterPilot.waterPose,pose);
      const p=entry.figureParts||{};
      if(p.leftArm){p.leftArm.rotation.x+=pose.leftArmX;p.leftArm.rotation.z+=pose.leftArmZ;}
      if(p.rightArm){p.rightArm.rotation.x+=pose.rightArmX;p.rightArm.rotation.z+=pose.rightArmZ;}
      if(p.leftLeg)p.leftLeg.rotation.x+=pose.leftLegX;
      if(p.rightLeg)p.rightLeg.rotation.x+=pose.rightLegX;
      if(p.head)p.head.rotation.x+=pose.headX;
      if(p.body)p.body.rotation.z+=pose.bodyZ;
      for(const [id,n] of [['front-l','fl'],['front-r','fr'],['rear-l','hl'],['rear-r','hr']])
        if(entry.quadParts?.[id])entry.quadParts[id].rotation.x+=pose[n];
      return;
    }
    if(entry.kind==='AQUATIC_MONSTER')return;
    if(leap){
      // The unit is in flight, not taking WALK steps on an invisible floor.
      // Pose uses the existing FIGURE articulated pivots; no Magda-only mesh.
      if(entry.kind==='QUADRUPED'){
        const air=Math.sin(Math.PI*clamp01(progress));
        for(const side of ['l','r']){
          const fore=entry.quadParts?.[`front-${side}`];
          const hind=entry.quadParts?.[`rear-${side}`];
          if(fore)fore.rotation.x-=air*.82;
          if(hind)hind.rotation.x+=air*.62;
        }
        if(entry.quadParts?.head)entry.quadParts.head.rotation.x-=air*.15;
      }
      if(entry.kind==='FIGURE'){
        const parts=entry.figureParts||{},air=Math.sin(Math.PI*clamp01(progress));
        if(parts.leftLeg)parts.leftLeg.rotation.x+=air*.35;
        if(parts.rightLeg)parts.rightLeg.rotation.x-=air*.30;
        if(parts.leftArm)parts.leftArm.rotation.x-=air*.25;
        if(parts.rightArm)parts.rightArm.rotation.x-=air*.40;
        if(parts.weapon)parts.weapon.rotation.x-=air*.35;
        if(parts.body)parts.body.rotation.x+=air*.14;
        if(parts.hairBack)parts.hairBack.rotation.x+=air*.18;
        if(parts.cape)parts.cape.rotation.x+=air*.24;
        if(parts.skirt)parts.skirt.rotation.x+=air*.12;
      }
      return;
    }

    if(isForcedDisplacement(event)||Number(b.z)<Number(a.z)&&Number(a.x)===Number(b.x)&&Number(a.y)===Number(b.y)){
      // One involuntary displacement has one reaction envelope, not a new
      // walking cycle for every cell. Facing and committed path stay intact.
      const air=event.kind==="AIRBORNE_FORCE",force=Math.pow(Math.sin(Math.PI*t),.75);
      const first=points[0],last=points.at(-1),f=FACING_VECTOR[normalizeFacing(facing)];
      const dx=last.x-first.x,dz=last.y-first.y,length=Math.hypot(dx,dz);
      const forward=length>1e-6?(dx*f.x+dz*f.z)/length:-.60;
      const side=length>1e-6?(dx*f.z-dz*f.x)/length:0;
      entry.root.rotation.x+=force*forward*(air?.82:.48);
      entry.root.rotation.z-=force*side*(air?.92:.55);
      const flail=air?Math.sin(t*Math.PI*3)*.25*force:0;
      const pose={leftArmX:-.48*force-flail,rightArmX:-.32*force+flail,
        leftArmZ:.63*force,rightArmZ:-.55*force,leftLegX:.50*force+flail,rightLegX:-.33*force-flail,
        headX:-.15*force,bodyZ:.10*force,fl:-.38*force,fr:-.30*force,hl:.48*force,hr:.35*force,
        fll:.18*force,frr:.14*force,hll:-.15*force,hrr:-.12*force,head:-.15*force};
      if(entry.rosterPilot)entry.rosterPilot.forcePose=pose;
      const p=entry.figureParts||{};
      if(p.leftArm){p.leftArm.rotation.x+=pose.leftArmX;p.leftArm.rotation.z+=pose.leftArmZ;}
      if(p.rightArm){p.rightArm.rotation.x+=pose.rightArmX;p.rightArm.rotation.z+=pose.rightArmZ;}
      if(p.leftLeg)p.leftLeg.rotation.x+=pose.leftLegX;
      if(p.rightLeg)p.rightLeg.rotation.x+=pose.rightLegX;
      if(p.head)p.head.rotation.x+=pose.headX;
      if(p.body)p.body.rotation.z+=pose.bodyZ;
      for(const [id,n] of [['front-l','fl'],['front-r','fr'],['rear-l','hl'],['rear-r','hr']])
        if(entry.quadParts?.[id])entry.quadParts[id].rotation.x+=pose[n];
      return;
    }

    if(entry.rosterPilot?.waterPose)this.recordCapsuleWaterPose(entry,unit,local,true,performance.now());
    const step=Math.sin(local*Math.PI*2);
    if(entry.kind==='QUADRUPED'){
      // WALK events contain real traveled positions. The visual gait is
      // evaluated from distance traveled within each tile, never wall clock,
      // so a frozen/canceled displacement cannot keep running in place.
      const paddles=entry.rosterPilot?.waterRig?.stroke&&
        !unit.heldObjectType&&!unit.shieldRidingOn&&!unit.shieldPassengerId&&!unit.aquaticStranded&&
        ['SWIMMING','DIVING','SINKING'].includes(unit.verticalMode);
      if(!paddles)this.applyQuadrupedGait(entry,local,{moving:true,leap:false});
      return;
    }
    if(entry.kind==="BIRD"){
      entry.root.position.y+=Math.abs(step)*.08;
      this.applyBirdPose(entry,"WALK",local,performance.now());
      return;
    }
    if(entry.kind==="FIGURE"){
      if(this.applyFigureAquaticPose(entry,unit,local,{moving:true,now:performance.now()}))return;
      const flying=String(unit?.verticalMode||unit?.character?.verticalMobility?.defaultMode||"").toUpperCase()==="FLYING";
      if(flying&&entry.definition?.figure?.wingMotion){
        this.applyFigureWingPose(entry,unit,local,{moving:true});
        const parts=entry.figureParts||{},sway=Math.sin(local*Math.PI*2);
        if(event.kind==="BOSS_AERIAL_SWEEP"){
          if(parts.jaw)parts.jaw.rotation.x+=.55;
          if(parts.head)parts.head.rotation.x+=.24;
        }
        if(parts.leftLeg)parts.leftLeg.rotation.x+=.12+sway*.10;
        if(parts.rightLeg)parts.rightLeg.rotation.x+=.05-sway*.10;
        if(parts.leftArm)parts.leftArm.rotation.x-=sway*.11;
        if(parts.rightArm)parts.rightArm.rotation.x+=sway*.12;
        if(parts.bow)parts.bow.rotation.z+=sway*.04;
        if(parts.cape)parts.cape.rotation.x+=.16;
        return;
      }
      const motion=definition?.figureMotion||{};
      entry.root.position.y+=Math.abs(step)*Number(motion.bodyBob??.065);
      entry.root.rotation.z=step*Number(motion.rootSway??.035);
      this.applyFigureWalk(entry,definition,local);
      return;
    }

    entry.root.position.y+=Math.abs(step)*.17;
    entry.root.rotation.z=step*.11;
  }

  /** Readable four-beat animal locomotion, shared by cheetah and seal.
   *  Paw joints are children of the limb pivots and every transform is restored
   *  by resetPose() before the next frame. Only presentation transforms change.
   */
  applyQuadrupedGait(entry,phase,{moving=true}={}){
    if(entry?.kind!=='QUADRUPED'||!entry.quadParts)return;
    const parts=entry.quadParts,seal=entry.definition?.quadruped?.species==='SEAL';
    const t=clamp01(phase)*Math.PI*2;
    if(seal){
      // Seals propel on land with alternating foreflipper plants and a body
      // undulation. They should not trot on their rear tailfins like a cat.
      const wave=Math.sin(t),bounce=Math.abs(wave);
      if(parts.body)parts.body.rotation.x+=wave*.12;
      if(parts.head)parts.head.rotation.x-=wave*.065;
      if(parts.tail)parts.tail.rotation.y+=wave*.25;
      for(const side of ['l','r']){
        const sign=side==='l'?-1:1,front=parts[`front-${side}`],rear=parts[`rear-${side}`];
        if(front){front.rotation.z+=sign*(.14+.32*Math.sin(t+(sign<0?0:Math.PI)));front.rotation.x+=.18*Math.cos(t+(sign<0?0:Math.PI));}
        if(rear)rear.rotation.y+=sign*.22*Math.sin(t);
      }
      if(moving)entry.root.position.y+=bounce*.045;
      return;
    }
    // Diagonal partners share the same plant/flight phase. The opposite pair
    // swings by PI; the lower ankle flexes only while the paw is airborne.
    const stride=Math.sin(t);
    for(const side of ['l','r'])for(const location of ['front','rear']){
      const diagonal=(side==='l')===(location==='front');
      const offset=diagonal?0:Math.PI;
      const cycle=t+offset,swing=Math.sin(cycle),lift=Math.max(0,Math.cos(cycle));
      const upper=parts[`${location}-${side}`],paw=parts[`${location}-${side}-paw`];
      if(upper){upper.rotation.x+=swing*(location==='front'?.72:.62);upper.rotation.z+=Math.sin(cycle)*.055;}
      if(paw){paw.rotation.x-=swing*.34+lift*.36;paw.position.y+=lift*.080;}
    }
    if(parts.body){parts.body.rotation.x+=Math.sin(t*2)*.047;parts.body.rotation.z+=stride*.026;}
    if(parts.head)parts.head.rotation.x-=Math.sin(t*2)*.045;
    if(parts.tail){parts.tail.rotation.y+=Math.sin(t*.85)*.24;parts.tail.rotation.x+=Math.sin(t*2)*.085;}
    if(moving)entry.root.position.y+=Math.abs(Math.sin(t))*.063;
  }

  /** One official ATTACK event drives the real animal joints. The existing
   *  WildMagicVfx owns claws/teeth marks; it never impersonates body motion.
   */
  applyQuadrupedAttack(entry,event,progress){
    if(entry?.kind!=='QUADRUPED'||!entry.quadParts)return;
    const p=entry.quadParts,t=clamp01(progress),pulse=Math.sin(Math.PI*t),
      skill=String(event?.skillId||''),seal=entry.definition?.quadruped?.species==='SEAL';
    const direction=FACING_VECTOR[normalizeFacing(event?.facing??entry.lastUnit?.facing)]||FACING_VECTOR.S;
    const advance=distance=>{
      entry.root.position.x+=direction.x*distance;
      entry.root.position.z+=direction.z*distance;
    };
    if(seal){
      if(p.body)p.body.rotation.x+=pulse*.28;
      if(p.head)p.head.rotation.x-=pulse*.42;
      for(const side of ['l','r']){
        if(p[`front-${side}`])p[`front-${side}`].rotation.x-=pulse*.35;
      }
      advance(pulse*.19);
      return;
    }
    const frontL=p['front-l'],frontR=p['front-r'],rearL=p['rear-l'],rearR=p['rear-r'];
    // Identified by the authored skill ID, not by arbitrary event ordering.
    if(skill==='avreshi_pounce'){
      const flight=Math.sin(Math.PI*t),launch=Math.max(0,Math.sin(Math.PI*clamp01((t-.10)/.73)));
      if(p.body)p.body.rotation.x-=flight*.23;
      if(p.head)p.head.rotation.x-=launch*.18;
      for(const paw of [frontL,frontR])if(paw)paw.rotation.x-=flight*1.00;
      for(const paw of [rearL,rearR])if(paw)paw.rotation.x+=flight*.74;
      for(const id of ['front-l-paw','front-r-paw'])if(p[id])p[id].rotation.x-=flight*.42;
      if(p.jaw)p.jaw.rotation.x+=Math.sin(Math.PI*clamp01((t-.40)/.46))*.60;
      entry.root.position.y+=flight*.28;
      advance(launch*.70);
    }else if(skill==='avreshi_bite'||event?.audio?.weaponKind==='FANGS'){
      const snap=Math.sin(Math.PI*clamp01((t-.24)/.55));
      if(p.body)p.body.rotation.x+=pulse*.10;
      if(p.head){p.head.rotation.x+=Math.sin(Math.PI*clamp01(t/.30))*.22-snap*.50;p.head.position.z+=snap*.09;}
      if(p.jaw)p.jaw.rotation.x+=Math.sin(Math.PI*clamp01(t/.42))*.96-snap*.62;
      for(const paw of [frontL,frontR])if(paw)paw.rotation.x-=pulse*.26;
      advance(snap*.34);
    }else if(skill==='avreshi_shred'){
      const sequence=Math.sin(t*Math.PI*6)*pulse;
      if(frontL)frontL.rotation.x-=Math.max(0,sequence)*1.16;
      if(frontR)frontR.rotation.x-=Math.max(0,-sequence)*1.16;
      for(const side of ['l','r']){
        const ankle=p[`front-${side}-paw`];if(ankle)ankle.rotation.x-=Math.abs(sequence)*.45;
      }
      if(p.body)p.body.rotation.y+=sequence*.24;
      if(p.head)p.head.rotation.y-=sequence*.18;
      advance(pulse*.28);
    }else{
      // CLAW, or a generic ordinary animal attack: one visibly reaching
      // foreleg while the opposite leg plants and the body follows through.
      const slash=Math.sin(Math.PI*clamp01((t-.14)/.68));
      if(frontL)frontL.rotation.x-=slash*1.20;
      if(frontR)frontR.rotation.x+=slash*.26;
      if(p['front-l-paw'])p['front-l-paw'].rotation.x-=slash*.48;
      if(p.body)p.body.rotation.y-=slash*.19;
      if(p.head)p.head.rotation.y+=slash*.10;
      advance(slash*.31);
    }
    if(p.tail)p.tail.rotation.y+=Math.sin(t*Math.PI*2)*.28;
  }

  applyProcedural(entry,unit,state,progress,now,event,definition){
    const procedural=String(definition?.procedural||"").toUpperCase();
    const facing=normalizeFacing(event?.facing??unit?.facing),vector=FACING_VECTOR[facing]||FACING_VECTOR.S;
    if(state==="WALK"&&event?.path?.length){this.applyWalk(entry,unit,event,progress,definition);return;}
    if(entry.kind==='AQUATIC_MONSTER'){
      if(state==='DEATH'){entry.root.position.y-=progress*entry.height;entry.root.scaling.setAll(Math.max(.01,1-progress));}
      return;
    }
    if(["DODGE","PARRY","BLOCK"].includes(state)){
      const t=clamp01(progress),p=Math.sin(Math.PI*t),parts=entry.figureParts||{};
      if(state==="DODGE"){
        // Visual stance only: the dodge does not claim an adjacent tile.
        entry.root.position.x+=vector.z*p*.23;entry.root.position.z-=vector.x*p*.23;
        entry.root.rotation.z+=p*.20;entry.root.position.y-=p*.065;
        if(parts.leftLeg)parts.leftLeg.rotation.x+=p*.24;
        if(parts.rightLeg)parts.rightLeg.rotation.x-=p*.31;
        if(parts.body)parts.body.rotation.y-=p*.22;
      }else if(state==="PARRY"){
        const weapon=entry.definition?.figure?.sideSword?parts.sword:
          entry.definition?.figure?.fieldSpear?parts.leftWeapon:parts.weapon;
        const arm=entry.definition?.figure?.fieldSpear?parts.leftArm:parts.rightArm;
        if(arm){arm.rotation.x-=p*.70;arm.rotation.z-=p*.66;}
        if(weapon){weapon.rotation.x-=p*.46;weapon.rotation.z+=p*.85;}
        if(entry.definition?.figure?.twoHanded&&parts.leftArm){
          parts.leftArm.rotation.x-=p*.55;parts.leftArm.rotation.z+=p*.44;
        }
        if(parts.body)parts.body.rotation.y+=p*.16;
        entry.root.position.x-=vector.x*p*.09;entry.root.position.z-=vector.z*p*.09;
      }else{
        if(parts.shield&&parts.leftArm){parts.leftArm.rotation.x-=p*.65;parts.shield.rotation.x-=p*.30;}
        else if(parts.rightArm){parts.rightArm.rotation.x-=p*.50;if(parts.weapon)parts.weapon.rotation.x-=p*.24;}
        if(parts.body)parts.body.rotation.x+=p*.11;
        entry.root.position.x-=vector.x*p*.12;entry.root.position.z-=vector.z*p*.12;
      }
      return;
    }
    const aquaticPose=entry.kind==="FIGURE"&&state!=="DEATH"?this.applyFigureAquaticPose(entry,unit,progress,{moving:false,now}):false;
    if(entry.kind==="FIGURE")this.applyFigureWingPose(entry,unit,progress,{now});
    // Only the preview may animate a proposed landing; official combat has a committed BACKSTEP walk.
    if(state==="ATTACK"&&event?.preview&&event?.backstepLanding){
      const landing=event.backstepLanding;
      const start=this.positionFor(entry,{x:event.x,y:event.y,renderZ:event.z});
      const end=this.positionFor(entry,{x:landing.x,y:landing.y,renderZ:landing.z});
      const t=clamp01(progress),ease=t*t*(3-2*t);
      entry.root.position.copyFrom(BABYLON.Vector3.Lerp(start,end,ease));
      entry.root.position.y+=Math.sin(Math.PI*t)*.42;
    }
    if(entry.kind==='QUADRUPED'){
      const p=entry.quadParts||{},sway=Math.sin(now/290);
      if(state==='IDLE'||state==='CAST'){
        if(p.body)p.body.rotation.x+=sway*.035;
        if(p.head)p.head.rotation.y+=Math.sin(now/530)*.045;
        if(p.tail)p.tail.rotation.x+=Math.sin(now/430)*.15;
        return;
      }
      if(state==='WALK'){
        // Non-path WALK previews must still articulate all four limbs rather
        // than falling through to the generic bob-only humanoid animation.
        this.applyQuadrupedGait(entry,progress,{moving:true});
        return;
      }
      if(state==='ATTACK'){
        this.applyQuadrupedAttack(entry,event,progress);
        return;
      }
      if(state==='HURT'){
        const recoil=Math.sin(Math.PI*clamp01(progress));
        if(p.body)p.body.rotation.x-=recoil*.24;
        if(p.head)p.head.rotation.x+=recoil*.32;
        if(p.tail)p.tail.rotation.y+=recoil*.32;
        entry.root.position.y-=recoil*.04;
        return;
      }
    }
    if(entry.definition?.figure?.wingedQuadruped){
      const p=entry.figureParts, air=String(unit?.verticalMode||"").toUpperCase()==="FLYING";
      const move=entry.definition.figure.creatureActions?.[event?.skillId];
      if(air&&state!=="DEATH"){
        for(const name of ["leftArm","rightArm","leftLeg","rightLeg"])p[name].rotation.x+=.47;
      }
      if(state==="ATTACK"||state==="CAST"){
        const energy=Math.sin(Math.PI*clamp01(progress)),drive=Math.sin(Math.PI*clamp01((progress-.25)/.75));
        if(move==="BREATH"){
          p.head.rotation.x+=drive*.19-energy*.36;p.jaw.rotation.x+=drive*.58;
          p.body.rotation.x+=drive*.075;
          if(air)p.head.rotation.x+=drive*.22;
          return;
        }
        if(move==="ROAR"){
          p.head.rotation.x-=energy*.46;p.jaw.rotation.x+=energy*.85;
          p.leftWing.rotation.z-=energy*.35;p.rightWing.rotation.z+=energy*.35;
          return;
        }
        if(move==="TAIL"){
          const swing=energy*Math.cos(Math.PI*progress);
          p.tail.rotation.y+=swing*2.15;p.tailTip.rotation.y+=swing*1.10;
          p.body.rotation.y-=swing*.33;p.head.rotation.y-=swing*.24;return;
        }
        if(move==="WINGS"){
          const slam=energy*Math.cos(Math.PI*progress);
          p.leftWing.rotation.z-=slam*.92;p.rightWing.rotation.z+=slam*.92;
          p.head.rotation.x+=drive*.21;return;
        }
        if(move==="CLAW"){
          p.rightArm.rotation.x-=energy*.70;p.rightArm.rotation.z-=drive*.26;
          p.head.rotation.x+=drive*.22;return;
        }
      }
    }
    const weaponAction=this.figureAttackType(entry,event);
    // A HURT receipt can carry the incoming skillId; it is not an attack
    // by the victim. Only actual attack/cast actions can swing a weapon.
    if(entry.kind==="FIGURE"&&(state==="ATTACK"||state==="CAST")&&(event?.skillId||event?.preview)&&["SHOT","PIERCE","SLASH","STRIKE","VERDICT_SLASH"].includes(weaponAction)&&this.applyFigureAttack(entry,unit,event,progress))return;

    if(entry.kind==="BIRD"&&(state==="IDLE"||procedural==="FLAP")){
      this.applyBirdPose(entry,state,progress,now);return;
    }

    if(procedural==="BREATHE"||state==="IDLE"){
      if(aquaticPose)return;
      if(entry.kind==="FIGURE"&&!entry.definition?.figure?.wingedQuadruped){
        const p=entry.figureParts||{},status=new Set((unit?.effects||[]).flatMap(e=>[e.id,e.type].filter(Boolean).map(v=>String(v).toUpperCase())));
        const wave=Math.sin(now/170);
        if(status.has("STUN")||status.has("STUNNED")){
          if(p.head){p.head.rotation.x+=.22;p.head.rotation.z+=wave*.14;}
          if(p.body)p.body.rotation.z+=wave*.085;
          return;
        }
        if(status.has("FEAR")){
          if(p.body)p.body.rotation.x+=.15;
          if(p.leftArm)p.leftArm.rotation.x-=.35+wave*.035;
          if(p.rightArm)p.rightArm.rotation.x-=.32-wave*.035;
          return;
        }
        if(status.has("SILENCE")){
          if(p.head)p.head.rotation.x+=.15;
          if(p.leftArm)p.leftArm.rotation.x-=.28;
          return;
        }
      }
      const breathe=Math.sin(now/300);
      entry.root.position.y+=breathe*.055;
      entry.root.scaling.y=entry.baseScale*(1+breathe*.035);
      if(entry.kind==="FIGURE"&&entry.figureParts?.tail){
        entry.figureParts.tail.rotation.y+=Math.sin(now/420)*.14;
        entry.figureParts.tail.rotation.z+=Math.sin(now/610+.8)*.09;
      }
      return;
    }

    if(procedural==="STEP"||state==="WALK"){
      entry.root.position.y+=Math.abs(Math.sin(progress*Math.PI*4))*.16;
      entry.root.rotation.z=Math.sin(progress*Math.PI*4)*.11;
      return;
    }

    if(procedural==="LUNGE"||state==="ATTACK"){
      const thrust=Math.sin(Math.PI*progress);
      const distance=thrust*.72;
      entry.root.position.x+=vector.x*distance;
      entry.root.position.z+=vector.z*distance;
      entry.root.rotation.z=thrust*-.30;
      entry.root.scaling.set(
        entry.baseScale*(1-thrust*.08),
        entry.baseScale*(1+thrust*.13),
        entry.baseScale*(1-thrust*.08)
      );
      return;
    }

    if(procedural==="CAST"||state==="CAST"){
      const pulse=Math.sin(Math.PI*progress);
      const motion=event?.motion||globalThis.UnitAnimationEngine?.motionForSkill?.(globalThis.SKILLS?.[event?.skillId],event);
      if(entry.kind==='FIGURE'&&['DANCE_CAST','CHANNEL','HEAL','ENCHANT','AREA_CAST'].includes(motion)){
        const p=entry.figureParts||{},wind=Math.sin(Math.PI*clamp01(progress/.72)),release=Math.sin(Math.PI*clamp01((progress-.34)/.66));
        const open=motion==='AREA_CAST'||motion==='DANCE_CAST',prayer=motion==='HEAL',chant=motion==='CHANNEL';
        if(p.rightArm){p.rightArm.rotation.x-=pulse*(open?.98:.55);p.rightArm.rotation.z-=open?release*.82:wind*.24;}
        if(p.leftArm){p.leftArm.rotation.x-=pulse*(prayer?.88:.63);p.leftArm.rotation.z+=open?release*.82:wind*.28;}
        if(p.body){p.body.rotation.y+=motion==='DANCE_CAST'?Math.sin(progress*Math.PI*2)*.38:release*.10;p.body.rotation.x+=prayer?wind*.14:0;}
        if(p.head)p.head.rotation.x+=prayer?wind*.16:chant?-pulse*.10:-release*.06;
        if(p.leftLeg&&motion==='DANCE_CAST')p.leftLeg.rotation.x+=Math.sin(progress*Math.PI*2)*.27;
        if(p.rightLeg&&motion==='DANCE_CAST')p.rightLeg.rotation.x-=Math.sin(progress*Math.PI*2)*.27;
        if(p.weapon)p.weapon.rotation.x-=open?release*.48:wind*.25;
        if(p.cape)p.cape.rotation.z+=motion==='DANCE_CAST'?Math.sin(progress*Math.PI*2)*.20:release*.07;
        return;
      }
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.fieldTowerShield){
        // Shared guard/support stance: brace the shield instead of the
        // unrelated generic spell spin for a shield-bearing defender.
        const parts=entry.figureParts||{};
        if(parts.leftArm){parts.leftArm.rotation.x-=pulse*.33;parts.leftArm.rotation.z+=pulse*.12;}
        if(parts.shield){parts.shield.rotation.x-=pulse*.18;parts.shield.rotation.y+=pulse*.14;}
        if(parts.rightArm)parts.rightArm.rotation.x-=pulse*.19;
        if(parts.body)parts.body.rotation.x+=pulse*.045;
        entry.root.position.y-=pulse*.035;
        return;
      }
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.holyBow){
        const parts=entry.figureParts||{},ready=Math.sin(Math.PI*progress);
        if(parts.leftArm){parts.leftArm.rotation.x-=ready*.85;parts.leftArm.rotation.z-=ready*.16;}
        if(parts.rightArm){parts.rightArm.rotation.x-=ready*.62;parts.rightArm.rotation.z+=ready*.48;}
        if(parts.bow){parts.bow.rotation.x-=ready*.60;parts.bow.rotation.z+=ready*.12;}
        if(parts.leftWing)parts.leftWing.rotation.z-=ready*.25;
        if(parts.rightWing)parts.rightWing.rotation.z+=ready*.25;
        if(parts.hairBack)parts.hairBack.rotation.x+=ready*.14;
        if(parts.skirt)parts.skirt.rotation.x+=ready*.12;
        entry.root.position.y+=ready*.075;
        return;
      }
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.blessedGreatsword){
        // Shared blessing-and-command stance for an enchanted two-hand
        // weapon; unlike the generic CAST fallback it does not spin the unit.
        const parts=entry.figureParts||{},ready=Math.sin(Math.PI*progress);
        if(parts.rightArm){parts.rightArm.rotation.x-=ready*.45;parts.rightArm.rotation.z-=ready*.22;}
        if(parts.weapon){parts.weapon.rotation.x-=ready*.37;parts.weapon.rotation.z-=ready*.32;}
        if(parts.leftArm){parts.leftArm.rotation.x-=ready*.48;parts.leftArm.rotation.z+=ready*.34;}
        if(parts.body)parts.body.rotation.y+=ready*.09;
        if(parts.cape)parts.cape.rotation.x+=ready*.18;
        if(parts.hairBack)parts.hairBack.rotation.x+=ready*.10;
        if(parts.skirt)parts.skirt.rotation.x+=ready*.09;
        entry.root.position.y+=ready*.040;
        return;
      }
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.arcaneStaff){
        const parts=entry.figureParts||{},skillId=String(event?.skillId||"");
        const intense=skillId.includes("dimension_collapse")||skillId.includes("existence_breakdown")?1.18:1;
        if(parts.rightArm){parts.rightArm.rotation.x-=pulse*.72*intense;parts.rightArm.rotation.z-=pulse*.24;}
        if(parts.leftArm){parts.leftArm.rotation.x-=pulse*.38;parts.leftArm.rotation.z+=pulse*.58;}
        if(parts.weapon){parts.weapon.rotation.x-=pulse*.40*intense;parts.weapon.rotation.z-=pulse*.22;}
        if(parts.body){parts.body.rotation.y-=pulse*.10;parts.body.rotation.z+=Math.sin(progress*Math.PI*2)*.025;}
        if(parts.hairBack){parts.hairBack.rotation.x+=pulse*.20;parts.hairBack.rotation.z+=Math.sin(progress*Math.PI*2)*.08;}
        if(parts.cape){parts.cape.rotation.x+=pulse*.18;parts.cape.rotation.z-=Math.sin(progress*Math.PI*2)*.07;}
        if(parts.skirt){parts.skirt.rotation.x+=pulse*.15;parts.skirt.rotation.z+=Math.sin(progress*Math.PI*2)*.05;}
        entry.root.position.y+=pulse*.10*intense;
        entry.root.scaling.setAll(entry.baseScale*(1+pulse*.045*intense));
        return;
      }
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.holyScepter){
        const parts=entry.figureParts||{};
        const ready=clamp01(progress/.30),release=Math.sin(Math.PI*progress);
        if(parts.rightArm){parts.rightArm.rotation.x-=ready*.33+release*.20;parts.rightArm.rotation.z-=ready*.10;}
        if(parts.weapon){parts.weapon.rotation.x-=ready*.25+release*.18;parts.weapon.rotation.z-=ready*.12;}
        if(parts.leftArm){parts.leftArm.rotation.x-=ready*.88;parts.leftArm.rotation.z+=ready*.38;}
        if(parts.body)parts.body.rotation.y+=release*.06;
        if(parts.hairBack)parts.hairBack.rotation.x+=release*.13;
        if(parts.cape)parts.cape.rotation.x+=release*.16;
        if(parts.skirt)parts.skirt.rotation.x+=release*.035;
        entry.root.position.y+=release*.065;
        return;
      }
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.trident){
        const parts=entry.figureParts||{};
        if(parts.rightArm){parts.rightArm.rotation.x-=pulse*.82;parts.rightArm.rotation.z-=pulse*.18;}
        if(parts.leftArm){parts.leftArm.rotation.x-=pulse*.36;parts.leftArm.rotation.z+=pulse*.28;}
        if(parts.weapon){parts.weapon.rotation.x-=pulse*.72;parts.weapon.rotation.z-=pulse*.18;}
        if(parts.hairBack)parts.hairBack.rotation.x+=pulse*.18;
        if(parts.skirt)parts.skirt.rotation.x+=pulse*.16;
        entry.root.position.y+=pulse*.12;
        entry.root.scaling.setAll(entry.baseScale*(1+pulse*.06));
        return;
      }
      if(entry.kind==="FIGURE"){
        const parts=entry.figureParts||{};
        if(parts.rightArm){parts.rightArm.rotation.x-=pulse*.92;parts.rightArm.rotation.z-=pulse*.22;}
        if(parts.leftArm){parts.leftArm.rotation.x-=pulse*.54;parts.leftArm.rotation.z+=pulse*.36;}
        if(parts.body)parts.body.rotation.x+=pulse*.06;
        if(parts.head)parts.head.rotation.x-=pulse*.08;
        return;
      }
      entry.root.position.y+=pulse*.30;
      entry.root.rotation.y+=progress*Math.PI*2;
      entry.root.scaling.setAll(entry.baseScale*(1+pulse*.18));
      return;
    }

    if(procedural==="RECOIL"||state==="HURT"){
      const recoil=Math.sin(Math.PI*progress);
      if(entry.kind==="FIGURE"&&entry.definition?.figure?.fieldTowerShield){
        const parts=entry.figureParts||{};
        if(parts.leftArm)parts.leftArm.rotation.x-=recoil*.28;
        if(parts.shield){parts.shield.rotation.x-=recoil*.22;parts.shield.rotation.y+=recoil*.10;}
        if(parts.body)parts.body.rotation.x+=recoil*.05;
        entry.root.position.x-=vector.x*recoil*.15;
        entry.root.position.z-=vector.z*recoil*.15;
        return;
      }
      if(entry.kind==="FIGURE"){
        const parts=entry.figureParts||{};
        if(parts.body)parts.body.rotation.x-=recoil*.25;
        if(parts.head)parts.head.rotation.x+=recoil*.16;
        if(parts.rightArm)parts.rightArm.rotation.x+=recoil*.20;
        if(parts.leftArm)parts.leftArm.rotation.z+=recoil*.18;
        if(parts.leftLeg)parts.leftLeg.rotation.x+=recoil*.15;
        entry.root.position.x-=vector.x*recoil*.15;
        entry.root.position.z-=vector.z*recoil*.15;
        return;
      }
      entry.root.position.x-=vector.x*recoil*.48;
      entry.root.position.z-=vector.z*recoil*.48;
      entry.root.rotation.z=recoil*.38;
      entry.root.scaling.set(
        entry.baseScale*(1+recoil*.10),
        entry.baseScale*(1-recoil*.12),
        entry.baseScale*(1+recoil*.10)
      );
      return;
    }

    if(procedural==="FALL"||state==="DEATH"){
      const p=clamp01(progress),side=facing==="W"||facing==="N"?-1:1;
      if(entry.kind==="FIGURE"){
        const parts=entry.figureParts||{},fall=p*p*(3-2*p),kneel=Math.sin(Math.PI*p);
        if(parts.leftLeg)parts.leftLeg.rotation.x+=kneel*.42;
        if(parts.rightLeg)parts.rightLeg.rotation.x-=kneel*.28;
        if(parts.leftArm)parts.leftArm.rotation.z+=fall*.32;
        if(parts.rightArm)parts.rightArm.rotation.z-=fall*.32;
        if(parts.head)parts.head.rotation.x+=fall*.20;
        entry.root.rotation.z=side*fall*Math.PI*.5;
        entry.root.position.y-=fall*.32;
        return;
      }
      entry.root.rotation.z=side*p*Math.PI*.5;
      entry.root.position.y-=p*.34;
      entry.root.scaling.set(entry.baseScale,entry.baseScale*(1-p*.30),entry.baseScale);
    }
  }

  applyColinShieldPose(entry,unit,active,now){
    if(entry.kind!=="FIGURE"||!entry.definition?.figure?.fieldTowerShield)return;
    const parts=entry.figureParts||{};
    if(!parts.shield||!parts.leftArm)return;
    const route=active?.event,travel=String(route?.kind||"");
    let mode=String(unit.shieldMobilityMode||"");
    if(travel==="SHIELD_BOAT")mode="BOAT";
    else if(travel==="SHIELD_SNOW_SLED")mode="SNOW_SLED";
    else if(travel==="SHIELD_ICE_SLED")mode="ICE_SLED";
    let supporting=false,supportDirection=null,supportAnimation=null;
    for(const animation of this.activeAnimations.values()){
      if(animation.event?.kind!=="SHIELD_STEP"||animation.event?.shieldSupportId!==unit.id)continue;
      supporting=true;supportAnimation=animation;supportDirection=animation.event.shieldSupportFacing;
      break;
    }
    if(supporting){
      // An animation-facing change does NOT change the canonical unit facing.
      if(supportDirection&&Object.hasOwn(FACING_ANGLE,supportDirection))
        entry.root.rotation.y=FACING_ANGLE[supportDirection];
    }
    if(!supporting&&!['BOAT','SNOW_SLED','ICE_SLED','BOARD_READY'].includes(mode))return;
    const scale=Number(entry.definition?.height||UNIT_VISUAL_HEIGHT)/1.74;
    // The real left-hand-attached shield rotates around its existing grip.
    // Painted front normal points UP after -90 deg X; the elongated shield
    // axis points fore/aft in Colin's facing direction, never crossways.
    parts.shield.rotation.x-=Math.PI/2;
    parts.shield.position.x+=.31*scale;
    parts.shield.position.z+=.22*scale;
    if(supporting){
      parts.shield.position.y+=.18*scale; // raised at the one-H step plane
      parts.leftArm.rotation.x-=.25;
      parts.leftArm.rotation.z+=.20;
    }else{
      parts.shield.position.y-=.56*scale;
      parts.leftArm.rotation.x+=.24;
      parts.leftArm.rotation.z-=.27;
      if(parts.body)parts.body.rotation.x+=mode==='BOAT'?.25:.19;
      if(parts.leftLeg)parts.leftLeg.rotation.x-=.68;
      if(parts.rightLeg)parts.rightLeg.rotation.x-=.70;
      if(mode==='BOAT'&&parts.rightArm)
        parts.rightArm.rotation.x+=.46+Math.sin(now/180)*.29;
      if(mode==='SNOW_SLED'&&parts.body)parts.body.rotation.x+=.12;
    }
    return supportAnimation;
  }

  syncShieldStepContact(now){
    for(const [id,active] of this.activeAnimations){
      const event=active.event;
      if(event?.kind!=="SHIELD_STEP"||event.path?.length!==3||!event.shieldSupportId)continue;
      const k=this.entries.get(event.shieldSupportId)?.rosterPilot,rider=this.entries.get(id);
      const supportPoint=k?.integratedSupport?.supportPoint??k?.native?.supportPoint;
      if(!rider||!k?.show||k.clipName!==k.spec.mobility?.support||!supportPoint)continue;
      const t=clamp01((now-active.startedAt)/active.duration);
      // Blend only around the midpoint of the committed three-waypoint route.
      // The tactical tile, marker and approach/landing remain authoritative.
      const a=clamp01((.30-Math.abs(t-.5))/.25),w=a*a*(3-2*a);
      if(!w)continue;
      const via=event.path[1],deck=supportPoint();
      const delta=deck.subtract(new BABYLON.Vector3(via.x*TILE_SIZE,via.z*ELEVATION_HEIGHT,via.y*TILE_SIZE)).scale(w);
      rider.root.position.addInPlace(delta);
      if(rider.rosterPilot?.show)rider.rosterPilot.slot.position.addInPlace(delta);
    }
  }

  syncShieldPassengers(){
    for(const entry of this.entries.values()){
      const rider=entry.lastUnit;
      if(!rider?.shieldRidingOn)continue;
      const carrier=this.entries.get(rider.shieldRidingOn);
      if(!carrier||!carrier.lastUnit)continue;
      // Bind the passenger to Colin's PRESENTATION transform, including
      // interpolation, heading and shield motion; never teleport ahead.
      const frame=carrier.root.computeWorldMatrix(true);
      const local=new BABYLON.Vector3(0,.26,-.22);
      const position=BABYLON.Vector3.TransformCoordinates(local,frame);
      entry.root.position.copyFrom(position);
      entry.root.rotation.y=carrier.root.rotation.y;
      if(entry.kind==='FIGURE'){
        const parts=entry.figureParts||{};
        if(parts.leftLeg)parts.leftLeg.rotation.x-=.95;
        if(parts.rightLeg)parts.rightLeg.rotation.x-=.95;
        if(parts.body)parts.body.rotation.x+=.09;
      }
      entry.facingMarker.root.position.copyFrom(carrier.facingMarker.root.position);
      for(const marker of entry.facingMarker.meshes||[])marker.visibility=0;
    }
  }

  startFormMorph(entry,event){
    if(!entry?.root||!event?.unitId)return false;
    const id=String(event.unitId),old=this.formMorphs.get(id);
    old?.dispose();
    // Use Babylon mesh primitives, no canvas sprite, HTML overlay or fake
    // character movement. Moonlight is SILVER WHITE regardless of the moon phase.
    const material=this.figureMaterial('holy-form-moonlight','#e8f3fb');
    material.alpha=.74;
    material.disableLighting=true;
    material.emissiveColor=this.figureColor('#c0dae8').scale(.85);
    const root=new BABYLON.TransformNode(`form-moonlight-${id}`,this.scene);
    root.parent=entry.root;
    root.position.set(0,.22,0);
    const ring=BABYLON.MeshBuilder.CreateTorus(`form-moon-ring-${id}`,{
      diameter:1.20,thickness:.045,tessellation:24},this.scene);
    ring.parent=root;ring.material=material;ring.isPickable=false;
    const sparks=[];
    for(let k=0;k<6;k++){
      const spark=BABYLON.MeshBuilder.CreateSphere(`form-moon-spark-${id}-${k}`,
        {diameter:.065,segments:5},this.scene);
      spark.parent=root;spark.material=material;spark.isPickable=false;
      sparks.push(spark);
    }
    const dispose=()=>root.dispose(false,false);
    this.formMorphs.set(id,{root,ring,sparks,dispose,startedAt:performance.now()});
    return true;
  }

  updateFormMorphs(now){
    for(const [id,morph] of this.formMorphs){
      const t=Math.max(0,(now-morph.startedAt)/680);
      if(t>=1){morph.dispose();this.formMorphs.delete(id);continue;}
      const fade=(1-t);
      morph.ring.scaling.setAll(.55+t*1.15);
      morph.ring.visibility=fade*.82;
      morph.ring.rotation.y=t*Math.PI*.65;
      for(let k=0;k<morph.sparks.length;k++){
        const a=k*Math.PI/3+t*1.65;
        morph.sparks[k].position.set(Math.cos(a)*(.26+t*.39),
          .18+t*.96+(k%2)*.11,Math.sin(a)*(.26+t*.39));
        morph.sparks[k].visibility=fade;
      }
    }
  }

  updateFrame(now=performance.now()){
    this.frameNow=now;
    this.aquaticMonsterRig?.restoreOffsets();
    // Deleting a finished DEATH entry during Map iteration is safe and avoids
    // allocating a fresh array of all visible units every rendered frame.
    for(const[id,entry]of this.entries){
      let unit=entry.lastUnit||{};
      let active=this.activeAnimations.get(id)||this.startNext(id,now);
      if(active&&now-active.startedAt>=active.duration){
        this.rosterPilot?.captureBowRelease(entry,active,now);
        const wasDeath=active.event.state==="DEATH"&&!active.event.preview;
        this.activeAnimations.delete(id);
        if(wasDeath){this.disposeEntry(id,{retireTemplate:Number.isSafeInteger(active.event.sequence)&&active.event.sequence>0});continue;}
        active=this.startNext(id,now);
      }

      const waitingEvent=!active&&this.animationQueues?.get?.(id)?.[0];
      const waveWaiting=waitingEvent?.waveSweep===true&&isWaveSweep(waitingEvent);
      if(waveWaiting&&waitingEvent.waveOriginMode)unit={...unit,verticalMode:waitingEvent.waveOriginMode};
      if(entry.rosterPilot?.waterRig)entry.rosterPilot.waterPose.mode=null;
      if(entry.rosterPilot)entry.rosterPilot.forcePose=null;
      this.resetPose(entry,unit);
      const waitingOrigin=waitingEvent&&(isForcedDisplacement(waitingEvent)?waitingEvent.path[0]:
        waitingEvent.state!=='WALK'&&[waitingEvent.x,waitingEvent.y,waitingEvent.z].every(Number.isFinite)?waitingEvent:null);
      if(waitingOrigin){
        const origin=waitingOrigin;
        entry.root.position.copyFrom(this.positionFor(entry,origin));
        entry.facingMarker.root.position.copyFrom(this.markerPositionFor(origin,entry));
      }
      const state=active?.event?.state||"IDLE",duration=active?.duration||1200;
      const progress=active?clamp01((now-active.startedAt)/duration):((now%duration)/duration);
      const definition=this.animationDefinition(unit,state);
      const event=active?.event||{state,facing:unit.facing};
      if(event.preview&&event.previewPose)unit={...unit,...event.previewPose};
      // The final Game State snapshot can be two sword contacts ahead of the
      // pose currently playing. Re-anchor non-WALK actions to their own
      // committed event coordinates; path-based WALK owns its interpolation.
      if(active&&state!=="WALK"&&Number.isFinite(event.x)&&
        Number.isFinite(event.y)&&Number.isFinite(event.z)){
        if(event.kind==="TELEPORT"&&event.transitCommitted===true&&event.path?.length===2&&
          progress>=Number(event.transitAt??.5)){
          const landing=event.path[1];
          entry.root.position.copyFrom(this.positionFor(entry,landing));
          entry.facingMarker.root.position.copyFrom(this.markerPositionFor(landing,entry));
        }else{
          entry.root.position.copyFrom(this.positionFor(entry,event));
          entry.facingMarker.root.position.copyFrom(this.markerPositionFor(event,entry));
        }
      }
      const facing=event.facing??unit.facing;
      this.applyFacing(entry,unit,entry.definition,facing,state,definition);
      this.setBillboardAsset(entry,unit,state,facing,progress,definition);
      this.applyDrawnSword(entry,state,event);
      // An authored death already falls in rig space. Applying the old
      // procedural fall to its root as well would tilt/sink the body twice.
      if(state!=="DEATH"||!this.rosterPilot?.usesAuthoredDeath(entry,unit,event))
        this.applyProcedural(entry,unit,state,progress,now,event,definition);
      // While the carrier is still approaching, retain the passenger's
      // original visible pose rather than snapping the final snapshot early.
      const waitingTransport=waitingEvent;
      if(entry.waveVisualEnvelope&&event.waveSweep!==true&&!waveWaiting)entry.waveVisualEnvelope=null;
      if(event.kind!=="TRANSPORT_PASSENGER"&&waitingTransport?.kind!=="TRANSPORT_PASSENGER")
        entry.transportVisualAnchor=null;
      if(waitingTransport?.kind==="TRANSPORT_PASSENGER")
        this.applyWalk(entry,unit,waitingTransport,0,definition);
      if(entry.kind==='AQUATIC_MONSTER')this.aquaticMonsterRig.pose(entry,now,state,progress);
      // Authoritative resource snapshot drives the catkin pose in all modes.
      // Overlay the pose AFTER the existing animation; no new mesh or material.
      const feral=unit.characterId==='cat_thief_hero'?unit.resources?.ferality:null;
      if(feral&&entry.kind==='FIGURE'&&state!=='DEATH'){
        const value=Number(feral.value||0),max=Math.max(1,Number(feral.max||100));
        const intensity=feral.berserk?1:value>=max?0.65:value>=max*0.8?0.34:0;
        if(intensity>0){
          const p=entry.figureParts||{};
          if(p.body){p.body.rotation.x+=intensity*.24;p.body.position.y-=intensity*.035;}
          if(p.head)p.head.rotation.x-=intensity*.17;
          if(p.leftArm)p.leftArm.rotation.x-=intensity*.16;
          if(p.rightArm)p.rightArm.rotation.x-=intensity*.16;
          if(p.leftLeg)p.leftLeg.rotation.x+=intensity*.13;
          if(p.rightLeg)p.rightLeg.rotation.x-=intensity*.13;
          if(p.tail)p.tail.rotation.y+=Math.sin(now/190)*intensity*.21;
        }
      }
      const shieldSupport=this.applyColinShieldPose(entry,unit,active,now);
      // Only a fully hidden legacy two-handed weapon is safe to skip.
      // Bow, held/riding and shield-specific paths keep their original order.
      const parts=entry.figureParts;
      const twoHandOnly=entry.kind==='FIGURE'&&parts?.rightForearm&&parts.leftForearm&&
        parts.weapon?.metadata?.secondaryGrip&&!entry.definition?.figure?.bow&&!entry.definition?.figure?.holyBow&&
        !entry.definition?.figure?.fieldBow&&!shieldSupport&&
        !unit.shieldRidingOn&&!unit.shieldPassengerId&&!unit.heldObjectType;
      if(!twoHandOnly&&parts?.rightForearm)this.applyGripConstraints(entry,state,event,progress);
      if(state!=="DEATH"&&!(event.waveSweep===true&&isWaveSweep(event))&&entry.rosterPilot?.waterPose&&!entry.rosterPilot.waterPose.mode)
        this.recordCapsuleWaterPose(entry,unit,progress,state==="WALK",now);
      // The game already committed the object removal. Keep only its visible
      // receipt's prop until contact; no new inventory or re-created world object.
      const object=event?.presentationObject,realBoulder=active&&event?.type==='UNIT_ANIMATION'&&!event.preview&&object?.type==='BOULDER'&&object.id!=null;
      if((entry.definition?.figure?.treeBark||entry.definition?.figure?.stoneBody)&&(unit.heldObjectType==='BOULDER'||realBoulder))this.ensureHeldBoulder(entry,unit);
      if(entry.heldBoulder){
        const shown=unit.heldObjectType==='BOULDER'||!!(realBoulder&&progress<.5);
        entry.heldBoulder.setEnabled(shown);
        if(shown)entry.heldBoulder.isVisible=true;
      }
      this.rosterPilot?.tick(entry,unit,state,progress,event,active,now,shieldSupport);
      if(twoHandOnly){
        const k=entry.rosterPilot;
        const fullyHidden=k?.status==='loaded'&&k.show===true&&k.source?.length>0&&
          k.source.every(m=>m.isVisible===false);
        if(!fullyHidden)this.applyGripConstraints(entry,state,event,progress);
      }
      if(entry.deployModelPending||entry.deployReadRing)this.updateDeployReadCue(entry);
      this.updateAnimationBadge(entry,unit,state);
    }
    this.syncShieldPassengers();
    this.syncShieldStepContact(now);
    this.aquaticMonsterRig?.poseGrabs(now);
    for(const entry of this.entries.values())this.refreshGroundMarker(entry);
    this.updateFormMorphs(now);
  }

  // Rim/reflective readability only: no individual PointLight, so unit count
  // cannot grow the mobile lighting cost. Invisible enemies are not rendered.
  syncNightReadability(state){
    const env=state?.presentation?.environment||{};
    const night=env.timeOfDay==="NIGHT",moon=String(env.moonlight||"PARTIAL").toUpperCase();
    const reflection=night?(moon==="FULL"?.13:moon==="NONE"?.23:.18):.02;
    for(const material of this.figureMaterials.values()){
      // Existing genuinely luminous magic stays authoritative. The shared
      // white material's emissive term is multiplied by each vertex's paint
      // colour in StandardMaterial, preserving the old night tint per part.
      if(String(material.name).includes("figure-holy-")||String(material.name).includes("figure-arcane-"))continue;
      material.emissiveColor.copyFrom(material.diffuseColor.scale(reflection));
    }
    for(const material of [this.materials.PLAYER,this.materials.ENEMY,this.materials.NEUTRAL])
      material.emissiveColor.copyFrom(material.diffuseColor.scale(reflection));
    for(const entry of this.entries.values())if(entry.kind==="BILLBOARD"&&entry.plane?.material)
      {const amount=night?(moon==="NONE"?.20:.14):.08;entry.plane.material.emissiveColor.set(amount,amount,amount);}
  }

  retireInvisibleEntries(visible){
    for(const id of [...this.entries.keys()]){
      if(visible.has(String(id)))continue;
      // A previously visible death may still animate, but its locator must
      // disappear as soon as the authoritative snapshot removes the unit.
      if(this.hasDeathPending(id)){this.hideGroundMarker(this.entries.get(id));continue;}
      this.disposeEntry(id);
    }
  }

  sync(state,events=[]){
    this.syncGroundMarkerSurface(state);
    this.aquaticMonsterRig?.restoreOffsets();
    if(!this.aquaticMonsterRig&&(state?.units||[]).some(u=>this.battleVisual(u)?.kind==='AQUATIC_MONSTER'))
      this.aquaticMonsterRig=new AquaticMonsterRig(this.scene,this);
    this.aquaticMonsterRig?.prepare(state);
    // Snapshot.units is already filtered by TacticalEngine's authoritative
    // viewer visibility. Never inspect the unfiltered game-state roster here.
    const visible=new Set((state?.units||[]).map(unit=>String(unit.id)));
    const releaseFirst=this.rosterPilot?.configureMapLoadPressure?.(state?.map?.tiles?.length??0)===true;
    if(this.groundHealthTarget!==null&&!visible.has(this.groundHealthTarget))this.groundHealthTarget=null;
    const previouslyRendered=new Set([...this.entries.keys()].map(String));
    // Local single-player receives the same authoritative snapshot but not
    // the Worker event filter. Hide the WHOLE enemy transport if any part
    // crosses an unidentified tile; do not disclose its intermediate path.
    if(events.some(e=>e?.kind==='TRANSPORT_PASSENGER')){
      const tiles=new Map((state?.map?.tiles||[]).map(t=>[t.x+','+t.y,t]));
      const units=new Map((state?.units||[]).map(u=>[String(u.id),u]));
      const blocked=new Set();
      for(const e of events){
        if(e?.kind!=='TRANSPORT_PASSENGER')continue;
        const carrier=units.get(String(e.transportCarrierId));
        const passenger=units.get(String(e.unitId))??this.entries.get(String(e.unitId))?.lastUnit;
        const own=carrier?.friendlyToViewer===true&&passenger?.friendlyToViewer===true;
        const known=p=>p&&tiles.get(p.x+','+p.y)?.atmosphericVisible===true;
        if(!carrier||!passenger||!own&&(!e.path?.every(known)||e.transportOrigin&&!known(e.transportOrigin)))
          blocked.add(e.transportGroup);
      }
      events=events.filter(e=>e?.kind!=='TRANSPORT_PASSENGER'||!blocked.has(e.transportGroup));
    }
    // For a lethal force preserve only the already identified body's path.
    // In local mode (unfiltered receipt drain), never replay undisclosed
    // enemy waypoints behind fog. Worker uses the same visibility contract.
    const fatalPaths=new Set(events.filter(e=>e?.type==="UNIT_ANIMATION"&&e.state==="DEATH"&&Number.isSafeInteger(e.afterSequence)).map(e=>e.afterSequence));
    if(fatalPaths.size){
      const known=new Set((state?.map?.tiles||[]).filter(t=>t.atmosphericVisible===true).map(t=>t.x+','+t.y));
      events=events.filter(e=>!fatalPaths.has(e.sequence)||!isForcedDisplacement(e)||
        this.entries.get(String(e.unitId))?.lastUnit?.friendlyToViewer===true||
        e.path.every(p=>known.has(p.x+','+p.y)));
    }
    this.enqueueEvents(events,visible,previouslyRendered);
    // Purge pending and active animations for disappeared units, including
    // units that never had a mesh. Preserve only visible deaths in progress.
    for(const id of new Set([...this.animationQueues.keys(),...this.activeAnimations.keys()])){
      const wasRendered=previouslyRendered.has(id);
      if(wasRendered&&(visible.has(id)||this.hasDeathPending(id)))continue;
      this.animationQueues.delete(id);
      this.activeAnimations.delete(id);
    }

    // The snapshot and queued death animation remain authoritative. Release
    // only absent actors before allocating new visual entries on mobile XL.
    if(releaseFirst)this.retireInvisibleEntries(visible);
    for(const unit of state?.units||[]){
      const definition=this.battleVisual(unit),signature=this.visualSignature(unit,definition);
      let entry=this.entries.get(unit.id);
      if(entry?.signature!==signature){this.disposeEntry(unit.id);entry=null;}
      if(!entry)entry=this.createEntry(unit,definition,signature);
      entry.lastUnit={...unit};
      entry.definition=definition;
      if(definition?.figure?.treeBark||definition?.figure?.stoneBody){
        if(unit.heldObjectType==="BOULDER")this.ensureHeldBoulder(entry,unit);
        entry.heldBoulder?.setEnabled(unit.heldObjectType==="BOULDER");
      }
      if(entry.kind==='AQUATIC_MONSTER')this.aquaticMonsterRig.syncEntry(entry,unit);
      this.applyFacing(entry,unit,definition,null,"IDLE");

      if(entry.kind==="CAPSULE"&&entry.meshes[0])entry.meshes[0].material=this.materials[unit.team]??this.materials.NEUTRAL;

      const verticalMode=String(unit.verticalMode||""),submerged=verticalMode==="DIVING"||verticalMode==="SINKING";
      const scale=(unit.selected?1.13:unit.finished?.92:1)*(submerged?.9:1);
      entry.baseScale=entry.kind==='AQUATIC_MONSTER'?1:scale;
      // Stealth affects the figure, while the friendly facing/locator marker
      // remains readable. Render opacity does not grant detection to enemies.
      const stealthOpacity=unit.stealthed&&unit.friendlyToViewer?.50:1;
      const verticalOpacity=submerged?.48:1;
      // Finished is a turn-command state, not physical transparency. Real 3D
      // figures/birds/capsules already have the finished-state scale above.
      // Sending every independently hinged material batch through Babylon's
      // alpha-blend sorter makes opaque head/hair/clothing overlap incorrectly,
      // especially after animations settle to IDLE. Retain the historical
      // finished-state translucency only on billboards, whose single image
      // plane already belongs to the transparent pipeline. Stealth and diving
      // continue to own optical opacity for all visual kinds.
      const actionOpacity=unit.finished&&entry.kind==="BILLBOARD"
        ?(unit.friendlyToViewer?.88:.62):1;
      this.setVisibility(entry,actionOpacity*stealthOpacity*(entry.kind==='AQUATIC_MONSTER'?1:verticalOpacity));
      if(unit.friendlyToViewer&&unit.stealthed)
        for(const marker of entry.facingMarker?.meshes||[])marker.visibility=Math.max(.85,verticalOpacity);
      entry.basePosition.copyFrom(this.positionFor(entry,unit));
      entry.baseMarkerPosition.copyFrom(this.markerPositionFor(unit,entry));
      if(!this.activeAnimations.has(unit.id)&&!(this.animationQueues.get(String(unit.id))?.length)){
        entry.root.position.copyFrom(entry.basePosition);
        entry.facingMarker.root.position.copyFrom(entry.baseMarkerPosition);
      }
      this.syncGroundMarker(entry,unit);
      this.updateVerticalCue(entry,unit);
    }

    if(!releaseFirst)this.retireInvisibleEntries(visible);
    // The gameplay transition is already committed. Draw only one bounded
    // morph pulse on the NEW shape, never keep an old humanoid ghost behind.
    for(const event of events||[]){
      if(event?.type!=='UNIT_FORM_CHANGED'||!event.unitId)continue;
      const id=String(event.unitId),sequence=Number(event.sequence);
      const key=Number.isSafeInteger(sequence)?`${id}:${sequence}`:null;
      if(key&&this.formMorphReceipts.has(key))continue;
      const entry=this.entries.get(id);
      if(!entry)continue;
      if(event.to&&entry.lastUnit?.currentForm&&
         String(entry.lastUnit.currentForm)!==String(event.to))continue;
      if(key){this.formMorphReceipts.add(key);
        while(this.formMorphReceipts.size>256)this.formMorphReceipts.delete(this.formMorphReceipts.values().next().value);}
      this.startFormMorph(entry,event);
    }
    this.aquaticMonsterRig?.queueOfficialGrabs(events);
    // Drop bindings immediately when the official snapshot no longer permits
    // them; a later frame must not revive a hidden/dead/selected victim.
    for(const fx of this.entries.values())if(fx.kind==='AQUATIC_MONSTER'){
      if(fx.grab&&!this.aquaticMonsterRig.matchingMove(fx,fx.grab))this.aquaticMonsterRig.release(fx);
      fx.pendingGrabs=fx.pendingGrabs.filter(g=>this.aquaticMonsterRig.visibleUnitIds.has(g.targetId)&&
        !this.entries.get(g.targetId)?.lastUnit?.selected);
    }
    this.syncNightReadability(state);
    // The one BabylonRenderer render loop advances unit poses immediately
    // before scene.render(). Running updateFrame() inside sync() duplicated
    // the same animation/pose work during presentation publication.
  }

  setAnimationDebug(value){
    this.animationDebug=!!value;
    if(!this.animationDebug){
      for(const entry of this.entries.values()){if(entry.deployModelPending!==true&&entry.animationBadge){entry.animationBadge.dispose();entry.animationBadge=null;}}
    }
    return this.animationDebug;
  }

  diagnostics(){
    const states={};
    for(const active of this.activeAnimations.values())states[active.event.state]=(states[active.event.state]||0)+1;
    return{
      units:this.entries.size,
      groundMarkers:{healthEnabled:this.groundHealthEnabled!==false,
        team:[...this.entries.values()].filter(e=>e.groundMarker?.outer?.enabled).length,
        health:[...this.entries.values()].filter(e=>e.groundMarker?.health?.enabled).length},
      aquaticMonsters:this.aquaticMonsterRig?.diagnostics()||{visible:0,grabbing:0,queuedGrabs:0,meshes:0},
      activeAnimations:this.activeAnimations.size,
      queuedAnimations:[...this.animationQueues.values()].reduce((n,q)=>n+q.length,0),
      animationDebug:this.animationDebug,
      activeFormMorphs:this.formMorphs.size,
      visualKinds:Object.fromEntries([...this.entries.values()].reduce((map,entry)=>{
        map.set(entry.kind,(map.get(entry.kind)||0)+1);return map;
      },new Map())),
      figureGeometry:{...this.figureBuildStats,cachedAppearances:this.figureTemplates.size,
        averageEntryBuildMs:this.figureBuildStats.entriesCreated
          ?this.figureBuildStats.entryBuildMs/this.figureBuildStats.entriesCreated:0},
      states
    };
  }
}
