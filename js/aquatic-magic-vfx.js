/** Visual-only spear, water bolt, dive-grab and water-cast choreography.
 * WaterRenderer exclusively draws the actual TSUNAMI_WAVE and WHIRLPOOL,
 * and hydrology/forced movement own all gameplay effects. No duplicate wave.
 */
import {HeroCombatVfxBase,VFX_TAU,vfxClamp,vfxSmooth,vfxLerp,vfxVec} from './hero-combat-vfx-common.js';
import {VfxDatabase} from './vfx-database.js';
import {getSceneGraphicsProfile} from './graphics-profile.js';
const MODULE='aquatic-magic',IDS=VfxDatabase.skillIds(MODULE);
const WATER_SHIELD_ID=VfxDatabase.statusId(MODULE,'WATER_SHIELD');
const DURATION={THRUST:670,THROW:850,BULLET:920,WHIRLPOOL:900,TSUNAMI:1040,DRAG:850};
export class AquaticMagicVfx extends HeroCombatVfxBase{
  constructor(scene,{units=null}={}){
    super(scene,{name:'aquatic-magic',maxActive:7,colors:{
      ocean:[[.13,.64,.92],.90],water:[[.42,.92,1],.88],foam:[[.85,.99,1],.82],
      shaft:[[.17,.39,.56],.87],trident:[[.86,.94,1],.94],
      waveShell:[[.12,.54,.85],.36],waveRim:[[.33,.78,.98],.56],wardFoam:[[.58,.94,.99],.60]
    }});
    this.units=units;
    this.shieldTexture=null;
    // A sphere rendered with additive blending is almost invisible against
    // water or a bright sky; combine a translucent fill with emissive edges.
    if(BABYLON.Engine?.ALPHA_COMBINE!==undefined)
      this.materials.waveShell.alphaMode=BABYLON.Engine.ALPHA_COMBINE;
    this.materials.waveShell.fogEnabled=false;
    this.materials.waveRim.fogEnabled=false;
  }
  sync(snapshot,events=[]){
    this.prepare(snapshot);
    const now=performance.now();
    for(const event of events){
      if(!this.acceptEvent(snapshot,event,IDS))continue;
      this.cast(VfxDatabase.roleFor(MODULE,event.skillId),event,snapshot,now);
    }
    const wanted=new Set();
    for(const unit of snapshot?.units||[]){
      // Only actual applied shield effects. Water contact itself does not
      // grant a shield; it is published by the official effect engine.
      if((unit.effects||[]).some(e=>e.id===WATER_SHIELD_ID&&e.type==='SHIELD'&&
        (e.shieldHp==null||Number(e.shieldHp)>0))){
        const id=`WATER_SHIELD:${unit.id}`;wanted.add(id);
        this.status(id,unit,()=>this.makeShield(id));
      }
    }
    this.pruneStatuses(wanted);
    if(this.auras.size)this.ensureShieldTexture();
    else this.releaseShieldTexture();
  }
  ensureShieldTexture(){
    if(this.shieldTexture||typeof BABYLON.Texture!=='function')return;
    // A single scene-owned water pattern for all visible shield recipients.
    // Use the official CC0 author texture; no extra mesh, emitter, or atlas.
    // Keep the existing bubble visible until the texture has actually loaded.
    const profile=getSceneGraphicsProfile(this.scene).id==='high'?'high':'performance';
    const url=new URL(`../assets/vfx/source/water-ward-${profile}.webp`,import.meta.url).href;
    try{
      const texture=new BABYLON.Texture(url,this.scene,false,false,BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
      texture.name='aquatic-shared-water-ward-pattern';
      texture.wrapU=texture.wrapV=BABYLON.Texture.WRAP_ADDRESSMODE;
      texture.uScale=1.5;texture.vScale=1;
      this.shieldTexture=texture;
    }catch(_error){/* Keep the established untextured shield on load failure. */}
  }
  releaseShieldTexture(){
    if(!this.shieldTexture)return;
    if(this.materials.waveShell.emissiveTexture===this.shieldTexture)
      this.materials.waveShell.emissiveTexture=null;
    this.shieldTexture.dispose?.();
    this.shieldTexture=null;
  }
  clear(){super.clear();this.releaseShieldTexture();}

  makeTrident(root,kind){
    const shaft=this.mesh(root,`${kind}-staff`,'CreateCylinder',
      {height:1.12,diameter:.06,tessellation:7},'shaft');shaft.rotation.x=Math.PI/2;
    const neck=this.mesh(root,`${kind}-neck`,'CreateCylinder',
      {height:.18,diameter:.15,tessellation:6},'trident');neck.rotation.x=Math.PI/2;neck.position.z=.65;
    const tines=[];
    for(let i=-1;i<=1;i++){
      const prong=this.mesh(root,`${kind}-prong-${i}`,'CreateCylinder',
        {height:.37,diameterTop:0,diameterBottom:.09,tessellation:6},'trident');
      prong.rotation.x=Math.PI/2;prong.position.set(i*.18,0,.83);tines.push(prong);
    }
    return {shaft,neck,tines};
  }
  makeShield(id){
    const root=this.node(`water-ward-${id}`);
    // The previous effect drew only two thin rings (no actual water shield).
    // 3D translucent ocean bubble is unmistakable beside golden holy wards.
    const shell=this.mesh(root,'water-ward-ocean-shell','CreateSphere',
      {diameter:2.02,segments:20},'waveShell');
    shell.scaling.y=1.07;
    // A fluid membrane, not three mechanical meridians. The authored moving
    // surface carries the water detail; two thin foam lines and four bubbles
    // establish the silhouette and reduce the old per-unit mesh count.
    const outer=this.mesh(root,'water-ward-wave-equator','CreateTorus',
      {diameter:2.06,thickness:.027,tessellation:24},'waveRim');
    const crest=this.mesh(root,'water-ward-crest','CreateTorus',
      {diameter:1.12,thickness:.025,tessellation:20},'wardFoam');
    crest.position.y=.72;
    const bubbles=Array.from({length:4},(_,i)=>this.orb(root,`water-ward-bubble-${i}`,.085,'wardFoam'));
    return {root,above:1.04,shell,outer,crest,bubbles};
  }
  cast(kind,e,s,now){
    const fx=this.createEffect(kind,e,s,now,DURATION[kind]);
    fx.root.position.copyFrom(kind==='WHIRLPOOL'||kind==='TSUNAMI'?fx.from:fx.to);
    fx.ring=this.ring(fx.root,`${kind}-water-spell-circle`,kind==='TSUNAMI'?1.7:1.1,'water',16);
    fx.ring.rotation.x=Math.PI/2;
    fx.spray=Array.from({length:7},(_,i)=>this.orb(fx.root,`${kind}-spray-${i}`,.14,i%2?'foam':'ocean'));
    const actor=this.units?.entries?.get(e.unitId)?.rosterPilot;
    const realThrust=kind==='THRUST'&&actor?.status==='loaded'&&actor.groups?.has(actor.spec?.skills?.[e.skillId]);
    // The imported trident already performs the thrust. Only the legacy
    // renderer without an authored clip needs the duplicate spear silhouette.
    if(kind==='THROW'||kind==='THRUST'&&!realThrust){
      fx.weapon=this.node(`${kind}-trident-weapon`,fx.from);this.makeTrident(fx.weapon,kind);
      // The weapon node itself is parented to the effect's root. It is a
      // presentation duplicate of the caster's existing held trident only
      // during the attack; no equipment changes and no second hit roll.
      fx.weapon.parent=fx.root;fx.weapon.position.copyFrom(fx.from.subtract(fx.root.position));
      if(kind==='THROW'&&this.units){
        fx.pendingRelease=true;fx.root.setEnabled(false);
      }
    }
    if(kind==='BULLET')fx.bullet=this.orb(fx.root,'aquatic-bullet',.35,'ocean');
    if(kind==='DRAG'){
      // This represents only the confirmed grab's connecting current. The
      // authoritative forced-movement result still owns actual unit motion.
      const relativeFrom=fx.from.subtract(fx.root.position);
      const relativeTo=fx.to.subtract(fx.root.position);
      const mid=relativeFrom.add(relativeTo).scale(.5);mid.y+=.15;
      fx.current=this.tube(fx.root,'deep-drag-current',[relativeFrom,mid,relativeTo],'water',.055);
      fx.bubbles=Array.from({length:4},(_,i)=>this.orb(fx.root,`deep-drag-bubble-${i}`,.09,'foam'));
    }
    return fx;
  }
  updateFrame(now=performance.now()){
    HeroCombatVfxBase.prototype.advancePendingThrowRelease.call(this,now);
    super.updateFrame(now);
  }
  updateEffect(fx,elapsed,p){
    if(fx.pendingRelease)return;
    fx.ring.scaling.setAll(.45+1.45*vfxSmooth(p));
    fx.ring.visibility=(1-p)*.82;
    fx.spray.forEach((orb,i)=>{
      const angle=VFX_TAU*i/fx.spray.length+elapsed*.003;
      const radius=.20+1.0*vfxSmooth(p);
      orb.position.set(Math.cos(angle)*radius,.20+Math.sin(angle*2)*.28,Math.sin(angle)*radius);
      orb.visibility=(1-p)*.8;
    });
    const travel=vfxSmooth(p);
    if(fx.weapon){
      const delta=fx.to.subtract(fx.from);
      const world=fx.from.add(delta.scale(fx.kind==='THRUST'?.65*travel:travel));
      const direction=fx.to.subtract(fx.from);
      const pitch=Math.atan2(direction.y,Math.hypot(direction.x,direction.z));
      fx.weapon.position.copyFrom(world.subtract(fx.root.position));
      fx.weapon.rotation.y=Math.atan2(direction.x,direction.z);
      fx.weapon.rotation.x=-pitch;
      fx.weapon.scaling.setAll((1-p)*.9+.1);
    }
    if(fx.bullet){const pos=fx.from.add(fx.to.subtract(fx.from).scale(travel));
      pos.y+=Math.sin(Math.PI*p)*.42;
      fx.bullet.position.copyFrom(pos.subtract(fx.root.position));
      fx.bullet.visibility=1-vfxSmooth((p-.72)/.28);
    }
    if(fx.current){fx.current.visibility=(1-p)*.88;
      fx.bubbles.forEach((bubble,i)=>{
        const pos=fx.from.add(fx.to.subtract(fx.from).scale(vfxClamp(p+i*.18)));
        pos.y+=Math.sin(p*VFX_TAU+i)*.2;
        bubble.position.copyFrom(pos.subtract(fx.root.position));bubble.visibility=(1-p)*.85;
      });
    }
  }
  updateAuras(now){
    const texture=this.shieldTexture;
    if(texture?.isReady?.()){
      if(this.materials.waveShell.emissiveTexture!==texture)this.materials.waveShell.emissiveTexture=texture;
      texture.uOffset=(now*.00012)%1;
      texture.vOffset=(now*.00005)%1;
    }
    for(const fx of this.auras.values()){
    const p=(now%6800)/6800*VFX_TAU;
    fx.shell.visibility=.85+.13*Math.sin(p*2);
    fx.outer.visibility=.78+.12*Math.cos(p*2);
    fx.outer.rotation.x=.10*Math.sin(p);
    fx.outer.rotation.z=.09*Math.cos(p);
    fx.crest.rotation.y=p*.7;
    fx.crest.position.y=.72+.08*Math.sin(p*2);
    fx.crest.visibility=.82;
    fx.bubbles.forEach((bubble,i)=>{
      const a=p+i*VFX_TAU/fx.bubbles.length;
      bubble.position.set(.82*Math.cos(a),.66*Math.sin(a*.9),.82*Math.sin(a));
      bubble.visibility=.68+.20*Math.sin(a*2);
    });
  }}
}
