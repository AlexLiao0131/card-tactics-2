import {getSceneLightShaderCapacity} from "./graphics-profile.js";
import { TILE_SIZE,ELEVATION_HEIGHT,SURFACE_RENDER_ORDER } from "./coordinate-system.js";
import { VisualSurfaceResolver } from "./visual-surface-resolver.js";
import { VfxDatabase } from "./vfx-database.js";

const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value||0)));
const keyOf=(tile,type)=>`${tile.x},${tile.y}:${type}`;
const surfaceOf=tile=>tile.waterSurfaceZ==null
  ?Number(tile.elevation||0)
  :Math.max(Number(tile.elevation||0),Number(tile.waterSurfaceZ));
const waterDepth=tile=>Math.max(0,Number(tile?.waterDepth||0));
const snowDepth=tile=>Math.max(0,Number(tile?.snowDepth||0));
const iceThickness=tile=>Math.max(0,Number(tile?.iceThickness||0));
const isSolidIce=tile=>waterDepth(tile)>0&&iceThickness(tile)>=.45;
const SURFACE_TYPES=new Set(["SNOW","ICE","CURRENT"]);
const SURFACE_EPSILON=.001;
// Render-pass ownership stays with the ONE published snow / ice / LOS mesh.
// Discard triangles whose interpolated coverage is identically zero; they
// contribute no colour, depth or visibility. Only entirely covered snow
// triangles qualify for opaque rendering. Partial snow remains alpha-blended.
function coverageClasses(colors,{opaque=false}={}){
  const classes=new Uint8Array(colors.length/4);
  for(let i=0;i<classes.length;i++){
    const alpha=colors[i*4+3];
    classes[i]=alpha<=0?0:opaque&&alpha>=1?2:1;
  }
  return classes;
}
function sameCoverageClasses(before,after){
  if(!before||before.length!==after.length)return false;
  for(let i=0;i<after.length;i++)if(before[i]!==after[i])return false;
  return true;
}
function surfaceCoverageIndices(indices,colors,{opaque=false}={}){
  const solid=[],blended=[];
  for(let i=0;i<indices.length;i+=3){
    const a=colors[indices[i]*4+3],b=colors[indices[i+1]*4+3],c=colors[indices[i+2]*4+3];
    if(a<=0&&b<=0&&c<=0)continue;
    const target=opaque&&a>=1&&b>=1&&c>=1?solid:blended;
    target.push(indices[i],indices[i+1],indices[i+2]);
  }
  return{indices:solid.concat(blended),solidCount:solid.length,blendedCount:blended.length,
    skippedTriangles:(indices.length-solid.length-blended.length)/3};
}
const RAIN_PARTICLE_CAPACITY=760;
const SNOW_PARTICLE_CAPACITY=920;
const MIST_PARTICLE_CAPACITY=120;
const IMPACT_POOL_SIZE=18;
const NO_MIST=Object.freeze({
  emitRate:0,minSize:.75,maxSize:1.35,minLifeTime:1,maxLifeTime:2,
  height:.55,boxHeight:.8,drift:.16,rise:.03,
  color1:Object.freeze([.68,.76,.81,0]),color2:Object.freeze([.60,.69,.75,0])
});
const WEATHER_MIST_PROFILE=Object.freeze({
  FOG:Object.freeze({
    emitRate:44,minSize:1.05,maxSize:2.15,minLifeTime:1.7,maxLifeTime:3.2,
    height:.50,boxHeight:.92,drift:.13,rise:.024,
    color1:Object.freeze([.72,.79,.83,.15]),color2:Object.freeze([.66,.73,.78,.075])
  }),
  BLIZZARD:Object.freeze({
    emitRate:32,minSize:.62,maxSize:1.28,minLifeTime:.72,maxLifeTime:1.45,
    height:1.08,boxHeight:1.65,drift:.48,rise:.012,
    color1:Object.freeze([.84,.90,.95,.13]),color2:Object.freeze([.76,.84,.90,.060])
  }),
  HEAVY_RAIN:Object.freeze({
    emitRate:10,minSize:.68,maxSize:1.28,minLifeTime:.90,maxLifeTime:1.70,
    height:.62,boxHeight:.92,drift:.21,rise:.018,
    color1:Object.freeze([.50,.59,.65,.085]),color2:Object.freeze([.42,.51,.58,.040])
  }),
  THUNDERSTORM:Object.freeze({
    emitRate:13,minSize:.66,maxSize:1.25,minLifeTime:.82,maxLifeTime:1.55,
    height:.64,boxHeight:.96,drift:.26,rise:.016,
    color1:Object.freeze([.42,.51,.58,.095]),color2:Object.freeze([.34,.43,.50,.045])
  }),
  TYPHOON:Object.freeze({
    emitRate:18,minSize:.68,maxSize:1.38,minLifeTime:.78,maxLifeTime:1.48,
    height:.68,boxHeight:1.04,drift:.34,rise:.014,
    color1:Object.freeze([.35,.44,.51,.11]),color2:Object.freeze([.27,.36,.43,.055])
  })
});
const WEATHER_MIST_PROFILE_NIGHT=Object.freeze({
  FOG:Object.freeze({...WEATHER_MIST_PROFILE.FOG,color1:Object.freeze([.16,.19,.22,.15]),color2:Object.freeze([.10,.13,.16,.075])}),
  BLIZZARD:Object.freeze({...WEATHER_MIST_PROFILE.BLIZZARD,color1:Object.freeze([.22,.27,.32,.13]),color2:Object.freeze([.15,.20,.25,.060])}),
  HEAVY_RAIN:Object.freeze({...WEATHER_MIST_PROFILE.HEAVY_RAIN,color1:Object.freeze([.10,.14,.18,.085]),color2:Object.freeze([.07,.10,.14,.040])}),
  THUNDERSTORM:Object.freeze({...WEATHER_MIST_PROFILE.THUNDERSTORM,color1:Object.freeze([.08,.12,.17,.095]),color2:Object.freeze([.055,.09,.13,.045])}),
  TYPHOON:Object.freeze({...WEATHER_MIST_PROFILE.TYPHOON,color1:Object.freeze([.07,.12,.14,.11]),color2:Object.freeze([.045,.08,.10,.055])})
});
const SCENE_FOG_PROFILE=Object.freeze({
  DAY:Object.freeze({
    FOG:Object.freeze({density:.009,color:Object.freeze([.53,.59,.62])}),
    BLIZZARD:Object.freeze({density:.008,color:Object.freeze([.42,.49,.55])}),
    RAIN:Object.freeze({density:.0018,color:Object.freeze([.30,.39,.45])}),
    HEAVY_RAIN:Object.freeze({density:.0042,color:Object.freeze([.21,.29,.35])}),
    THUNDERSTORM:Object.freeze({density:.0052,color:Object.freeze([.14,.21,.29])}),
    TYPHOON:Object.freeze({density:.0062,color:Object.freeze([.13,.21,.25])})
  }),
  NIGHT:Object.freeze({
    FOG:Object.freeze({density:.009,color:Object.freeze([.070,.088,.110])}),
    BLIZZARD:Object.freeze({density:.008,color:Object.freeze([.080,.095,.110])}),
    RAIN:Object.freeze({density:.0018,color:Object.freeze([.040,.058,.078])}),
    HEAVY_RAIN:Object.freeze({density:.0042,color:Object.freeze([.027,.040,.058])}),
    THUNDERSTORM:Object.freeze({density:.0052,color:Object.freeze([.020,.032,.050])}),
    TYPHOON:Object.freeze({density:.0062,color:Object.freeze([.020,.036,.046])})
  })
});
// Per-cell optical obscuration is composed from the existing tactical sight
// field. All climate profiles share the same mesh, LOS mask and blend logic.
// Outside the observers' sight the haze carries the strong weather veil;
// inside sight it remains a thin atmospheric layer, not an opaque wall.
const VISIBILITY_HAZE_PROFILE=Object.freeze({
  DAY:Object.freeze({
    FOG:Object.freeze({color:Object.freeze([.53,.59,.62]),alpha:.64,edgeFactor:.24,height:.42}),
    BLIZZARD:Object.freeze({color:Object.freeze([.58,.64,.69]),alpha:.62,edgeFactor:.28,height:.48})
  }),
  NIGHT:Object.freeze({
    FOG:Object.freeze({color:Object.freeze([.10,.13,.16]),alpha:.65,edgeFactor:.24,height:.42}),
    BLIZZARD:Object.freeze({color:Object.freeze([.14,.17,.20]),alpha:.63,edgeFactor:.28,height:.48}),
    VOLCANIC:Object.freeze({color:Object.freeze([.24,.105,.080]),alpha:.45,edgeFactor:.26,height:.44}),
    // The darkness field must contrast with the existing low-light scene.
    // Within TacticalEngine LOS it fades out, without illuminating enemies.
    DARKNESS:Object.freeze({color:Object.freeze([.035,.045,.065]),alpha:.86,edgeFactor:.26,height:.44})
  })
});

function hash01(value){
  const text=String(value||"");let h=2166136261;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
  return(h>>>0)/4294967295;
}


// Light colours are serialized from equipment as CSS hex and from effects as
// RGB triplets. Normalize both through the same rendering path; the equipment
// data remains the sole authority for tint, range, and strength.
function lightColor(color,fallback=[1,.5,.25]){
  if(Array.isArray(color)&&color.length>=3){
    const rgb=color.slice(0,3).map(value=>Number(value));
    if(rgb.every(Number.isFinite))return rgb.map(value=>clamp(value,0,1));
  }
  if(typeof color==="string"){
    const hex=color.trim().replace(/^#/,"");
    if(/^[0-9a-f]{3}$/i.test(hex))return[0,1,2].map(i=>parseInt(hex[i]+hex[i],16)/255);
    if(/^[0-9a-f]{6}$/i.test(hex))return[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  }
  return fallback;
}

export class EnvironmentRenderer{
  constructor(scene,surfaceResolver=null){
    this.scene=scene;
    this.surfaceResolver=surfaceResolver||new VisualSurfaceResolver();
    this.nodes=new Map();
    this.animated=new Map();
    this.surfaceMeshes=new Map();
    this.surfaceSignature="";
    this.surfaceLayerMetrics={rebuilds:0,vertexUpdates:0};
    this.surfaceLayerTypeSignatures=new Map();
    this.surfacePatchStencil=null;
    this.visibilityHazeMetrics={meshBuilds:0,geometryUpdates:0};
    this.visibilityHazeTopologySignature="";
    this.visibilityHazeMesh=null;
    this.visibilityHazeSignature="";
    this.visibilityHazeSightSignature="";
    this.visibilityHazeSamples=[];
    this.lastState=null;
    this.weatherTime=0;
    this.impactAccumulator=0;
    this.lightningBursts=[];
    this.massFlowEffects=[];this.massFlowMaterials=new Map();this.massFlowPool=[];this.massFlowTokens=new Set();
    this.massFlowStats={started:0,warnings:0,completed:0};
    this.lastLightningToken="";
    // Physical structure lights are stable. Unlimited flame/character cells use
    // one aggregated colour field instead of one GPU PointLight per map tile.
    this.fireLights=[];
    this.physicalLightsById=new Map();
    // Fire clusters retain the same physical-light identity as cells spread,
    // split, or unrelated clusters are inserted earlier in map scan order.
    this.fireClusterMembership=new Map();
    this.nextFireClusterId=0;
    this.lightFieldMesh=null;
    this.lightFieldMaterial=this.makeLightFieldMaterial();
    this.lightFieldSignature="";
    this.lightFieldTerrain=null;
    this.lightFieldCells=0;
    this.fireGlows=new Map();
    this.structureGlowMaterials=new Map();
    this.fireCameraKey="";
    this.friendlyMaterialSignature="";
    this.meteorBursts=[];
    this.cardEffectPulses=[];
    this.magicFieldDomes=new Map();
    scene.onDisposeObservable?.addOnce?.(()=>{this.clearCardEffectPulses();this.clearMagicFieldDomes();this.clearMeteorBursts();});
    this.seenPresentationSequences=new Set();
    this.tornadoClusters=new Map();
    this.tornadoClusterSignature="";
    this.smokeClusters=new Map();
    this.smokeClusterSignature="";
    this.fireFields=new Map();
    this.fireFieldSignature="";


    this.materials={
      fire:this.mat("env-fire",new BABYLON.Color3(1,.28,.04),.76,new BABYLON.Color3(.9,.12,.01)),
      fireWind:this.mat("env-fire-wind",new BABYLON.Color3(1,.32,.05),.56,new BABYLON.Color3(.75,.08,.01)),
      waterWind:this.mat("env-water-wind",new BABYLON.Color3(.30,.74,1),.48,new BABYLON.Color3(.08,.32,.52)),
      wind:this.mat("env-wind",new BABYLON.Color3(.68,.82,.90),.36,new BABYLON.Color3(.14,.22,.28)),
      woodDebris:this.mat("env-tornado-wood",new BABYLON.Color3(.28,.16,.075),.96,new BABYLON.Color3(.035,.018,.006)),
      electric:this.mat("env-electric",new BABYLON.Color3(.45,.80,1),.68,new BABYLON.Color3(.22,.55,.95)),
      lightningBolt:this.mat("weather-lightning-bolt",new BABYLON.Color3(.88,.95,1),1,new BABYLON.Color3(.94,.98,1)),
      snow:this.surfaceMat("env-snow",new BABYLON.Color3(.92,.96,1),.94),
      ice:this.surfaceMat("env-ice",new BABYLON.Color3(.48,.82,.96),.45,new BABYLON.Color3(.12,.28,.36)),
      fragments:this.mat("env-fragments",new BABYLON.Color3(.48,.46,.43),.9),
      boiling:this.mat("env-boiling",new BABYLON.Color3(.72,.90,1),.48,new BABYLON.Color3(.16,.36,.5)),
      rainRipple:this.mat("weather-rain-ripple",new BABYLON.Color3(.66,.90,1),.72,new BABYLON.Color3(.18,.42,.58)),
      groundSplash:this.mat("weather-ground-splash",new BABYLON.Color3(.80,.90,.96),.58,new BABYLON.Color3(.12,.20,.24)),
      meteorRock:this.mat("meteor-rock",new BABYLON.Color3(.20,.16,.14),1,new BABYLON.Color3(.20,.035,.005)),
      meteorHot:this.mat("meteor-hot",new BABYLON.Color3(1,.28,.035),.82,new BABYLON.Color3(1,.18,.015)),
      meteorBlast:this.mat("meteor-blast",new BABYLON.Color3(1,.48,.08),.74,new BABYLON.Color3(1,.36,.04)),
      shockwave:this.mat("meteor-shockwave",new BABYLON.Color3(1,.72,.34),.62,new BABYLON.Color3(.72,.32,.05)),
      meteorDust:this.mat("meteor-dust",new BABYLON.Color3(.31,.25,.20),.72)
    };
    // Fully covered snow writes depth normally. Only its fractional boundary
    // retains the original translucent blend; both use the SAME snow vertices.
    this.solidSnowMaterial=this.materials.snow.clone("env-snow-solid");
    this.solidSnowMaterial.alpha=1;
    this.solidSnowMaterial.transparencyMode=BABYLON.Material.MATERIAL_OPAQUE;
    this.snowPassMaterial=new BABYLON.MultiMaterial("env-snow-coverage-passes",this.scene);
    this.snowPassMaterial.subMaterials=[this.solidSnowMaterial,this.materials.snow];
    this.surfaceLayerMetrics.opaqueSnowTriangles=0;
    this.surfaceLayerMetrics.blendedSnowTriangles=0;
    this.surfaceLayerMetrics.transparentTrianglesSkipped=0;
    // Ice is composited after its EXACT supporting water triangles; sharing
    // world XYZ must not compete for writing the same depth buffer.
    this.materials.ice.disableDepthWrite=true;
    this.materials.lightningBolt.disableLighting=true;
    this.materials.lightningBolt.fogEnabled=false;
    this.visibilityHazeMaterial=this.makeVisibilityHazeMaterial();
    this.rainTexture=this.makeRainTexture();
    this.snowTexture=this.makeSnowTexture();
    this.mistTexture=this.makeMistTexture();
    this.smokeTexture=this.makeSmokeTexture();
    this.gasHazeMaterials=Object.fromEntries(["SMOKE","VOLCANIC_ASH","STEAM","SULFUR_GAS"].map(type=>[type,this.makeSmokeHazeMaterial(type)]));
    this.fireFieldMaterial=this.makeFireFieldMaterial();
    this.rainSystem=this.makeRainSystem();
    this.snowSystem=this.makeSnowSystem();
    this.mistSystem=this.makeMistSystem();
    this.rainImpacts=this.makeRainImpactPool();
    this.rainImpactTiles=[];
    this.lightningFlash=new BABYLON.HemisphericLight("weather-lightning-flash",new BABYLON.Vector3(0,1,0),this.scene);
    this.lightningFlash.diffuse=new BABYLON.Color3(.72,.88,1);
    this.lightningFlash.groundColor=new BABYLON.Color3(.30,.38,.52);
    // Keep the lightning light registered in Babylon; a zero intensity is
    // visually identical to off, without changing shader light defines.
    this.lightningFlash.intensity=0;

    this.beforeRender=this.scene.onBeforeRenderObservable.add(()=>{
      const dt=Math.min(.05,Math.max(0,Number(this.scene.getEngine().getDeltaTime()||16)/1000));
      this.weatherTime+=dt;
      for(const entry of this.animated.values()){
        const {node,speed=0,spin=true}=entry;
        if(entry.tornadoCluster){
          if(entry.moveTarget){const q=1-Math.exp(-dt*8);node.position.x+=(entry.moveTarget.x-node.position.x)*q;node.position.y+=(entry.moveTarget.y-node.position.y)*q;node.position.z+=(entry.moveTarget.z-node.position.z)*q;if(BABYLON.Vector3.DistanceSquared(node.position,entry.moveTarget)<.0004){node.position.copyFrom(entry.moveTarget);entry.moveTarget=null;}}
          const pulse=.96+Math.sin(this.weatherTime*4.2+Number(entry.phase||0))*.035;
          node.scaling.set(pulse,1,pulse);
          for(let i=0;i<(entry.rings||[]).length;i++){
            const ring=entry.rings[i];
            ring.rotation.y+=Number(entry.ringSpeeds?.[i]||speed)*(i%2?-1:1)*dt;
            ring.rotation.x=Math.sin(this.weatherTime*2.1+i*.8)*.045;
          }
          for(let i=0;i<(entry.orbiters||[]).length;i++){
            const orb=entry.orbiters[i],meta=orb.metadata||{},a=this.weatherTime*Number(meta.speed||1.5)+Number(meta.phase||0),r=Number(meta.radius||.5);
            orb.position.x=Math.cos(a)*r;orb.position.z=Math.sin(a)*r;
            orb.position.y=Number(meta.baseY||.6)+Math.sin(a*1.7)*Number(meta.bob||.12);
            orb.rotation.x+=dt*(meta.tornadoLog?7.2:4.2);orb.rotation.y+=dt*(meta.tornadoLog?8.4:6.1);if(meta.tornadoLog)orb.rotation.z+=dt*5.6;
          }
        }else if(entry.fire){
          for(let i=0;i<(entry.flames||[]).length;i++){
            const flame=entry.flames[i],meta=flame.metadata||{},wave=Math.sin(this.weatherTime*Number(meta.speed||8)+Number(meta.phase||0)),flutter=Math.sin(this.weatherTime*(Number(meta.speed||8)*1.73)+Number(meta.phase||0)*.7);
            const sx=Number(meta.scaleX||1),sy=Number(meta.scaleY||1),sz=Number(meta.scaleZ||1);
            flame.scaling.set(sx*(.88+wave*.10),sy*(.92+wave*.16+flutter*.055),sz*(.90-wave*.07));
            flame.position.y=Number(meta.baseY||.35)+wave*.045;
            flame.rotation.z=Number(meta.baseTilt||0)+flutter*.10;
            flame.visibility=clamp(Number(meta.baseVisibility||1)*(.86+wave*.11),.25,1);
          }
        }else if(entry.smokeCluster){
          const wave=Math.sin(this.weatherTime*.9+entry.phase);
          for(const mesh of entry.meshes)mesh.visibility=.94+wave*.055;
        }else if(entry.fireField){
          const pulse=.93+Math.sin(this.weatherTime*Number(entry.speed||3.6)+Number(entry.phase||0))*.07;
          for(const field of entry.fields||[]){const meta=field.metadata||{};field.scaling.x=Number(meta.baseScaleX||1)*pulse;field.scaling.y=Number(meta.baseScaleY||1)*pulse;field.visibility=clamp(Number(meta.baseVisibility||.2)*(1.02+Math.sin(this.weatherTime*5.7+Number(meta.phase||0))*.13),0,.55);}
        }else if(spin)node.rotation.y+=speed*dt;
        if(entry.electricArc){
          const pulse=.72+Math.sin(this.weatherTime*13+entry.phase)*.22;
          node.scaling.setAll(.88+pulse*.16);
          for(const mesh of node.getChildMeshes())mesh.visibility=clamp(.38+pulse*.58,0,1);
        }
      }
      this.syncFriendlyVisibility(this.lastState);
      this.updateWeatherFrame(dt);
      this.updateMassFlows(dt);
    });
  }

  makeRainTexture(){
    const texture=new BABYLON.DynamicTexture("weather-rain-streak",{width:24,height:96},this.scene,false);
    texture.hasAlpha=true;const ctx=texture.getContext();ctx.clearRect(0,0,24,96);
    const gradient=ctx.createLinearGradient(12,0,12,96);gradient.addColorStop(0,"rgba(220,242,255,0)");gradient.addColorStop(.18,"rgba(220,242,255,.35)");gradient.addColorStop(.72,"rgba(235,248,255,.92)");gradient.addColorStop(1,"rgba(235,248,255,0)");
    ctx.strokeStyle=gradient;ctx.lineWidth=3;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(12,4);ctx.lineTo(12,91);ctx.stroke();texture.update();return texture;
  }

  makeSnowTexture(){
    const texture=new BABYLON.DynamicTexture("weather-snow-flake",{width:48,height:48},this.scene,false);texture.hasAlpha=true;
    const ctx=texture.getContext();ctx.clearRect(0,0,48,48);
    const g=ctx.createRadialGradient(24,24,1,24,24,20);g.addColorStop(0,"rgba(255,255,255,1)");g.addColorStop(.35,"rgba(244,250,255,.92)");g.addColorStop(1,"rgba(220,238,255,0)");
    ctx.fillStyle=g;ctx.fillRect(0,0,48,48);
    ctx.strokeStyle="rgba(248,253,255,.72)";ctx.lineWidth=2;ctx.lineCap="round";
    for(let i=0;i<3;i++){const a=i*Math.PI/3,dx=Math.cos(a)*15,dy=Math.sin(a)*15;ctx.beginPath();ctx.moveTo(24-dx,24-dy);ctx.lineTo(24+dx,24+dy);ctx.stroke();}
    texture.update();return texture;
  }

  makeMistTexture(){
    const texture=new BABYLON.DynamicTexture("weather-mist-soft",{width:64,height:64},this.scene,false);texture.hasAlpha=true;
    const ctx=texture.getContext(),g=ctx.createRadialGradient(32,32,2,32,32,31);g.addColorStop(0,"rgba(205,222,232,.32)");g.addColorStop(.55,"rgba(190,210,222,.14)");g.addColorStop(1,"rgba(180,200,214,0)");ctx.fillStyle=g;ctx.fillRect(0,0,64,64);texture.update();return texture;
  }

  makeSmokeTexture(){
    const texture=new BABYLON.DynamicTexture("environment-smoke-soft",{width:96,height:96},this.scene,false);texture.hasAlpha=true;
    const ctx=texture.getContext();ctx.clearRect(0,0,96,96);
    const blobs=[[48,52,40,.82],[32,48,25,.54],[64,43,28,.52],[54,30,22,.36]];
    for(const [x,y,r,a] of blobs){const g=ctx.createRadialGradient(x,y,2,x,y,r);g.addColorStop(0,`rgba(255,255,255,${a})`);g.addColorStop(.52,`rgba(240,244,246,${a*.52})`);g.addColorStop(1,"rgba(225,232,236,0)");ctx.fillStyle=g;ctx.fillRect(0,0,96,96);}
    texture.update();return texture;
  }

  makeSmokeHazeMaterial(type){
    const material=new BABYLON.StandardMaterial(`environment-gas-${type.toLowerCase()}`,this.scene);
    material.diffuseTexture=this.smokeTexture;material.useAlphaFromDiffuseTexture=true;
    const tint=type==="STEAM"?[.74,.78,.79]:type==="VOLCANIC_ASH"?[.39,.36,.36]:type==="SULFUR_GAS"?[.62,.59,.36]:[.43,.45,.47];
    material.diffuseColor=new BABYLON.Color3(...tint);
    material.emissiveColor=new BABYLON.Color3(...tint.map(v=>v*.34));
    material.disableLighting=true;material.specularColor=BABYLON.Color3.Black();material.alpha=.88;
    material.disableDepthWrite=true;material.backFaceCulling=false;
    if(BABYLON.Material?.MATERIAL_ALPHABLEND!=null)material.transparencyMode=BABYLON.Material.MATERIAL_ALPHABLEND;
    return material;
  }

  makeFireFieldMaterial(){
    const texture=new BABYLON.DynamicTexture("environment-fire-radiance-soft",{width:96,height:96},this.scene,false);texture.hasAlpha=true;
    const ctx=texture.getContext(),g=ctx.createRadialGradient(48,48,2,48,48,47);g.addColorStop(0,"rgba(255,255,255,.92)");g.addColorStop(.38,"rgba(255,220,170,.48)");g.addColorStop(.72,"rgba(255,170,90,.18)");g.addColorStop(1,"rgba(255,120,40,0)");ctx.fillStyle=g;ctx.fillRect(0,0,96,96);texture.update();
    const material=new BABYLON.StandardMaterial("environment-fire-radiance",this.scene);material.diffuseTexture=texture;material.opacityTexture=texture;material.useAlphaFromDiffuseTexture=true;
    material.diffuseColor=new BABYLON.Color3(1,.22,.025);material.emissiveColor=new BABYLON.Color3(1,.16,.015);material.specularColor=BABYLON.Color3.Black();
    material.alpha=.34;material.disableLighting=true;material.disableDepthWrite=true;material.backFaceCulling=false;material.fogEnabled=true;material.alphaMode=BABYLON.Engine.ALPHA_ADD;
    return material;
  }

  makeRainSystem(){
    const system=new BABYLON.ParticleSystem("weather-rain",RAIN_PARTICLE_CAPACITY,this.scene);system.particleTexture=this.rainTexture;
    system.emitter=new BABYLON.Vector3(0,7,0);system.minEmitBox=new BABYLON.Vector3(-4,0,-4);system.maxEmitBox=new BABYLON.Vector3(4,.4,4);
    system.color1=new BABYLON.Color4(.72,.88,1,.72);system.color2=new BABYLON.Color4(.88,.96,1,.86);system.colorDead=new BABYLON.Color4(.7,.85,1,0);
    system.minSize=.09;system.maxSize=.16;system.minLifeTime=.34;system.maxLifeTime=.62;system.emitRate=0;system.minEmitPower=10;system.maxEmitPower=14;system.updateSpeed=.012;system.blendMode=BABYLON.ParticleSystem.BLENDMODE_STANDARD;system.start();return system;
  }

  makeSnowSystem(){
    const system=new BABYLON.ParticleSystem("weather-snow",SNOW_PARTICLE_CAPACITY,this.scene);system.particleTexture=this.snowTexture;
    system.emitter=new BABYLON.Vector3(0,7,0);system.minEmitBox=new BABYLON.Vector3(-4,0,-4);system.maxEmitBox=new BABYLON.Vector3(4,.6,4);
    system.color1=new BABYLON.Color4(.94,.98,1,.95);system.color2=new BABYLON.Color4(.82,.92,1,.80);system.colorDead=new BABYLON.Color4(.84,.92,1,0);
    system.minSize=.055;system.maxSize=.13;system.minLifeTime=2.1;system.maxLifeTime=4.2;system.emitRate=0;
    system.minEmitPower=1.2;system.maxEmitPower=2.2;system.updateSpeed=.016;system.blendMode=BABYLON.ParticleSystem.BLENDMODE_STANDARD;
    system.gravity=new BABYLON.Vector3(0,-.22,0);system.start();return system;
  }

  makeMistSystem(){
    const system=new BABYLON.ParticleSystem("weather-heavy-mist",MIST_PARTICLE_CAPACITY,this.scene);system.particleTexture=this.mistTexture;
    system.emitter=new BABYLON.Vector3(0,1.2,0);system.minEmitBox=new BABYLON.Vector3(-4,0,-4);system.maxEmitBox=new BABYLON.Vector3(4,.5,4);
    system.color1=new BABYLON.Color4(.72,.80,.84,.18);system.color2=new BABYLON.Color4(.62,.72,.78,.10);system.colorDead=new BABYLON.Color4(.6,.7,.76,0);
    system.minSize=.75;system.maxSize=1.55;system.minLifeTime=1.1;system.maxLifeTime=2.3;system.emitRate=0;system.minEmitPower=.12;system.maxEmitPower=.45;system.updateSpeed=.018;system.blendMode=BABYLON.ParticleSystem.BLENDMODE_STANDARD;system.start();return system;
  }

  makeRainImpactPool(){
    const pool=[];
    for(let i=0;i<IMPACT_POOL_SIZE;i++){
      const ring=BABYLON.MeshBuilder.CreateTorus(`rain-impact-ring-${i}`,{diameter:.16,thickness:.012,tessellation:12},this.scene);ring.material=this.materials.rainRipple;ring.isPickable=false;ring.visibility=0;
      const splash=BABYLON.MeshBuilder.CreateCylinder(`rain-impact-splash-${i}`,{height:.055,diameterTop:.025,diameterBottom:.08,tessellation:6},this.scene);splash.material=this.materials.groundSplash;splash.isPickable=false;splash.visibility=0;
      pool.push({ring,splash,age:0,duration:0,active:false,water:false});
    }
    return pool;
  }

  weatherSettings(state){
    const environment=state?.presentation?.environment||{},weather=String(environment.weather||"CLEAR").toUpperCase(),wind=environment.wind||{},timeOfDay=environment.timeOfDay==="NIGHT"?"NIGHT":"DAY";
    const raining=weather==="RAIN"||weather==="HEAVY_RAIN"||weather==="THUNDERSTORM"||weather==="TYPHOON";
    const snowing=weather==="SNOW"||weather==="BLIZZARD";
    const mistTable=timeOfDay==="NIGHT"?WEATHER_MIST_PROFILE_NIGHT:WEATHER_MIST_PROFILE;
    return{
      weather,timeOfDay,wind,raining,snowing,blizzard:weather==="BLIZZARD",
      heavy:weather==="HEAVY_RAIN"||weather==="THUNDERSTORM"||weather==="TYPHOON",
      thunder:weather==="THUNDERSTORM"||weather==="TYPHOON",
      mist:mistTable[weather]||NO_MIST
    };
  }

  syncWeatherParticles(state){
    const settings=this.weatherSettings(state),tiles=state?.map?.tiles||[],width=Math.max(1,Number(state?.map?.width||1)),height=Math.max(1,Number(state?.map?.height||1));
    const centerX=(width-1)*TILE_SIZE*.5,centerZ=(height-1)*TILE_SIZE*.5;
    // Read-only presentation cache: the original tiles stay the only source of
    // terrain, fog and hydrology. Recompute when a new snapshot is published.
    this.rainImpactTiles=[];
    let maxSurface=tiles.length?-Infinity:0;
    for(const tile of tiles){
      if(!tile.fogged)this.rainImpactTiles.push(tile);
      maxSurface=Math.max(maxSurface,surfaceOf(tile)*ELEVATION_HEIGHT);
    }
    const windX=Number(settings.wind?.x||0),windZ=Number(settings.wind?.y||0),rawStrength=Math.max(0,Number(settings.wind?.strength||0)),strength=globalThis.EnvironmentEngine?.windVisualStrength?.(rawStrength)??Math.min(8,rawStrength),mist=settings.mist||NO_MIST;
    this.rainSystem.emitter.set(centerX,maxSurface+7.2,centerZ);this.rainSystem.minEmitBox.set(-width*TILE_SIZE*.56,0,-height*TILE_SIZE*.56);this.rainSystem.maxEmitBox.set(width*TILE_SIZE*.56,.5,height*TILE_SIZE*.56);
    const horizontal=.11+strength*.13;this.rainSystem.direction1.set(windX*horizontal,-1,windZ*horizontal);this.rainSystem.direction2.set(windX*horizontal*.82,-1,windZ*horizontal*.82);this.rainSystem.minEmitPower=10+strength*1.4;this.rainSystem.maxEmitPower=13+strength*1.8;
    this.rainSystem.emitRate=settings.weather==="RAIN"?170:settings.weather==="HEAVY_RAIN"?390:settings.weather==="THUNDERSTORM"?470:settings.weather==="TYPHOON"?620:0;

    this.snowSystem.emitter.set(centerX,maxSurface+6.6,centerZ);
    this.snowSystem.minEmitBox.set(-width*TILE_SIZE*.56,0,-height*TILE_SIZE*.56);this.snowSystem.maxEmitBox.set(width*TILE_SIZE*.56,.7,height*TILE_SIZE*.56);
    if(settings.snowing){
      const blizzard=settings.blizzard;
      const baseX=Math.abs(windX)+Math.abs(windZ)>.001?windX:1,baseZ=Math.abs(windX)+Math.abs(windZ)>.001?windZ:.18,norm=Math.max(.001,Math.hypot(baseX,baseZ));
      const nx=baseX/norm,nz=baseZ/norm;
      if(blizzard){
        // In an isometric camera, world-horizontal motion projects very strongly onto
        // the screen. Keep downward velocity dominant so a blizzard still reads as
        // falling snow, with wind bending the fall instead of turning it into a side scroll.
        const cross=clamp(.24+strength*.085,.34,.52);
        this.snowSystem.direction1.set(nx*cross,-1.28,nz*cross);this.snowSystem.direction2.set(nx*cross*1.22,-1.02,nz*cross*1.22);
        this.snowSystem.minEmitPower=3.25+strength*.22;this.snowSystem.maxEmitPower=4.65+strength*.30;
        this.snowSystem.minLifeTime=1.15;this.snowSystem.maxLifeTime=1.85;this.snowSystem.minSize=.05;this.snowSystem.maxSize=.12;this.snowSystem.emitRate=520;
        this.snowSystem.gravity.set(0,-1.35,0);
      }else{
        const drift=.045+strength*.045;
        this.snowSystem.direction1.set(nx*drift+.018,-1.16,nz*drift);this.snowSystem.direction2.set(nx*drift-.018,-1.04,nz*drift);
        this.snowSystem.minEmitPower=1.05;this.snowSystem.maxEmitPower=1.72;this.snowSystem.minLifeTime=2.7;this.snowSystem.maxLifeTime=4.6;this.snowSystem.minSize=.065;this.snowSystem.maxSize=.15;this.snowSystem.emitRate=190;
        this.snowSystem.gravity.set(0,-.24,0);
      }
    }else this.snowSystem.emitRate=0;

    this.mistSystem.emitter.set(centerX,maxSurface+Number(mist.height||.55),centerZ);
    this.mistSystem.minEmitBox.set(-width*TILE_SIZE*.5,0,-height*TILE_SIZE*.5);
    this.mistSystem.maxEmitBox.set(width*TILE_SIZE*.5,Number(mist.boxHeight||.8),height*TILE_SIZE*.5);
    const drift=Number(mist.drift||0)*(1+strength*.22);
    this.mistSystem.direction1.set(windX*drift,Number(mist.rise||0),windZ*drift);
    this.mistSystem.direction2.set(windX*drift*1.35,Number(mist.rise||0)*1.8,windZ*drift*1.35);
    this.mistSystem.minEmitPower=.10+strength*.035;this.mistSystem.maxEmitPower=.28+strength*.09;
    this.mistSystem.minSize=Number(mist.minSize||.75);this.mistSystem.maxSize=Number(mist.maxSize||1.35);
    this.mistSystem.minLifeTime=Number(mist.minLifeTime||1);this.mistSystem.maxLifeTime=Number(mist.maxLifeTime||2);
    this.mistSystem.color1=new BABYLON.Color4(...mist.color1);this.mistSystem.color2=new BABYLON.Color4(...mist.color2);
    this.mistSystem.colorDead=new BABYLON.Color4(mist.color2[0],mist.color2[1],mist.color2[2],0);
    this.mistSystem.emitRate=Math.max(0,Number(mist.emitRate||0));

    this.weatherPresentation={
      rainActive:settings.raining,
      rainEmitRate:this.rainSystem.emitRate,
      snowActive:settings.snowing,
      snowEmitRate:this.snowSystem.emitRate,
      snowMode:settings.blizzard?"BLIZZARD":settings.snowing?"SNOW":null,
      mistActive:this.mistSystem.emitRate>0,
      mistType:this.mistSystem.emitRate>0?settings.weather:null,
      mistEmitRate:this.mistSystem.emitRate,
      atmosphereTimeOfDay:settings.timeOfDay,
      mistTone:settings.timeOfDay==="NIGHT"?"NIGHT_SKY_MATCHED":"DAY_SKY_MATCHED",
      globalSceneFog:false,
      wind:{x:windX,y:windZ,strength:rawStrength,visualStrength:strength}
    };
  }

  spawnRainImpact(){
    const state=this.lastState,settings=this.weatherSettings(state);if(!settings.raining)return;
    const tiles=this.rainImpactTiles;if(!tiles?.length)return;
    const slot=this.rainImpacts.find(item=>!item.active)||this.rainImpacts.reduce((oldest,item)=>item.age>oldest.age?item:oldest,this.rainImpacts[0]);if(!slot)return;
    const tile=tiles[Math.floor(Math.random()*tiles.length)],water=waterDepth(tile)>.025&&!isSolidIce(tile),surface=surfaceOf(tile)*ELEVATION_HEIGHT;
    slot.active=true;slot.age=0;slot.duration=water?.48:.24;slot.water=water;slot.ring.visibility=water?1:0;slot.splash.visibility=water?0:1;
    slot.ring.position.set(tile.x*TILE_SIZE+(Math.random()-.5)*TILE_SIZE*.64,surface+.035,tile.y*TILE_SIZE+(Math.random()-.5)*TILE_SIZE*.64);slot.ring.scaling.setAll(.65);
    slot.splash.position.copyFrom(slot.ring.position);slot.splash.position.y=surface+.04;slot.splash.scaling.setAll(.75);
  }

  updateRainImpacts(dt){
    const settings=this.weatherSettings(this.lastState),rate=settings.weather==="RAIN"?5:settings.weather==="TYPHOON"?14:settings.heavy?11:0;this.impactAccumulator+=dt*rate;
    while(this.impactAccumulator>=1){this.impactAccumulator-=1;this.spawnRainImpact();}
    for(const slot of this.rainImpacts){if(!slot.active)continue;slot.age+=dt;const p=clamp(slot.age/Math.max(.01,slot.duration),0,1),visibility=1-p;if(slot.water){slot.ring.visibility=visibility*.78;slot.ring.scaling.setAll(.65+p*1.9);}else{slot.splash.visibility=visibility*.70;slot.splash.scaling.set(.75+p*.35,.75+p*.85,.75+p*.35);}if(p>=1){slot.active=false;slot.ring.visibility=0;slot.splash.visibility=0;}}
  }

  lightningTargetY(state,x,y){const tile=(state?.map?.tiles||[]).find(value=>value.x===x&&value.y===y);return surfaceOf(tile||{})*ELEVATION_HEIGHT+.08;}

  createLightningBurst(event,state){
    const x=Number(event?.x),y=Number(event?.y);if(!Number.isFinite(x)||!Number.isFinite(y))return;
    const wx=x*TILE_SIZE,wz=y*TILE_SIZE,targetY=this.lightningTargetY(state,x,y),points=[],segments=10;
    for(let i=0;i<=segments;i++){const t=i/segments,envelope=Math.sin(Math.PI*t),seed=hash01(`${state?.revision||0}:${x}:${y}:${i}`),seed2=hash01(`z:${state?.revision||0}:${x}:${y}:${i}`);points.push(new BABYLON.Vector3(wx+(seed-.5)*.42*envelope,targetY+6.3*(1-t),wz+(seed2-.5)*.42*envelope));}
    const bolt=BABYLON.MeshBuilder.CreateLines(`weather-lightning-${state?.revision||0}-${x}-${y}`,{points},this.scene);bolt.color=new BABYLON.Color3(.78,.91,1);bolt.alpha=.98;bolt.isPickable=false;
    // Camera-independent bolt width; LinesMesh alone can be subpixel on iPhone.
    const body=BABYLON.MeshBuilder.CreateTube(`weather-lightning-body-${event.sequence||0}`,{path:points,radius:.055,tessellation:6,cap:BABYLON.Mesh.CAP_ALL},this.scene);
    body.material=this.materials.lightningBolt;body.isPickable=false;body.visibility=.98;
    const branchPoints=[points[6],new BABYLON.Vector3(points[6].x+.34,targetY+1.65,points[6].z-.22),new BABYLON.Vector3(points[6].x+.55,targetY+1.18,points[6].z-.33)];const branch=BABYLON.MeshBuilder.CreateLines(`weather-lightning-branch-${state?.revision||0}-${x}-${y}`,{points:branchPoints},this.scene);branch.color=new BABYLON.Color3(.58,.82,1);branch.alpha=.72;branch.isPickable=false;
    // Weather flashes retain the original short profile. A deliberate spell
    // needs a visible strike AND impact after the flash, on the same renderer.
    const spell=event.skillId==='avreshi_lightning';
    const duration=spell?1.22:.62;
    let impact=null;
    if(spell){
      impact=BABYLON.MeshBuilder.CreateTorus(`avreshi-lightning-ground-${event.sequence||0}`,
        {diameter:1.20,thickness:.10,tessellation:28},this.scene);
      impact.rotation.x=Math.PI/2;impact.position.set(wx,targetY+.07,wz);
      impact.material=this.materials.lightningBolt;impact.isPickable=false;impact.visibility=0;
      // Roots and points of the electrical fan share the existing lightning
      // material; they are visual-only and do not alter water conduction.
      const fan=BABYLON.MeshBuilder.CreateLines(`avreshi-lightning-ground-fan-${event.sequence||0}`,
        {points:[new BABYLON.Vector3(wx-.6,targetY+.055,wz+.22),
          new BABYLON.Vector3(wx,targetY+.06,wz),
          new BABYLON.Vector3(wx+.52,targetY+.055,wz-.30)]},this.scene);
      fan.color=new BABYLON.Color3(.74,.90,1);fan.isPickable=false;
      impact.metadata={fan};
    }
    this.lightningBursts.push({meshes:[bolt,branch,body,...(impact?[impact,impact.metadata.fan]:[])],
      impact,age:0,duration,spell,flashes:[
      {start:0,end:.07,power:2.75,alpha:1},
      {start:.11,end:.19,power:1.55,alpha:.72},
      {start:.23,end:.34,power:2.35,alpha:.94}
    ]});this.lightningFlash.intensity=Math.max(this.lightningFlash.intensity,2.75);
  }

  meteorTargetY(state,x,y){
    const tile=(state?.map?.tiles||[]).find(value=>Number(value.x)===Number(x)&&Number(value.y)===Number(y));
    const lava=Number(tile?.lavaDepth||0);
    const level=lava>0?Number(tile.elevation||0)+lava:surfaceOf(tile||{});
    return level*ELEVATION_HEIGHT+.08;
  }

  createMeteorStrike(event,state){
    const x=Number(event?.x),y=Number(event?.y);if(!Number.isFinite(x)||!Number.isFinite(y))return;
    // The druid uses the EXACT original meteor geometry and fall/impact
    // timeline, but moon-white materials instead of the fire-card palette.
    const lunar=event?.lunar===true;
    const impactTile=(state?.map?.tiles||[]).find(t=>Number(t.x)===x&&Number(t.y)===y);
    const molten=Number(impactTile?.lavaDepth)>0;
    const lunarImpact=lunar&&!molten;
    if(lunar&&!this.materials.lunarMeteorRock){
      this.materials.lunarMeteorRock=this.mat('meteor-moon-rock',
        new BABYLON.Color3(.38,.51,.72),1,new BABYLON.Color3(.17,.27,.49));
      this.materials.lunarMeteorHot=this.mat('meteor-moon-trail',
        new BABYLON.Color3(.75,.88,1),.82,new BABYLON.Color3(.57,.78,1));
      this.materials.lunarMeteorBlast=this.mat('meteor-moon-blast',
        new BABYLON.Color3(.94,.97,1),.74,new BABYLON.Color3(.71,.84,1));
      this.materials.lunarShockwave=this.mat('meteor-moon-wave',
        new BABYLON.Color3(.70,.84,1),.62,new BABYLON.Color3(.42,.67,1));
      this.materials.lunarMeteorDust=this.mat('meteor-moon-dust',
        new BABYLON.Color3(.58,.69,.84),.60);
    }
    const material=(normal,moon)=>this.materials[lunar?moon:normal];
    const fallDuration=Math.max(.2,Number(event.fallDuration||650)/1000),impactDuration=Math.max(.25,Number(event.impactDuration||700)/1000);
    const innerRadius=Math.max(0,Number(event.innerRadius||0)),shockwaveRadius=Math.max(innerRadius,Number(event.shockwaveRadius||innerRadius));
    const target=new BABYLON.Vector3(x*TILE_SIZE,this.meteorTargetY(state,x,y),y*TILE_SIZE),angle=hash01(`meteor:${event.sequence||0}:${x}:${y}`)*Math.PI*2;
    const start=new BABYLON.Vector3(target.x+Math.cos(angle)*3.2,target.y+8.4,target.z+Math.sin(angle)*3.2),trailDirection=start.subtract(target).normalize();
    const root=this.root(`meteor-fall-${event.sequence||state?.revision||0}`);root.position.copyFrom(start);root.metadata={castShadow:false,presentationType:"METEOR_STRIKE"};
    const body=this.addMesh(root,BABYLON.MeshBuilder.CreatePolyhedron(`meteor-body-${event.sequence||0}`,{type:2,size:.72},this.scene),material('meteorRock','lunarMeteorRock'));body.metadata={castShadow:false};
    body.scaling.set(1.18,1.02,1.24);
    // The unchanged Starfall card keeps its fiery meteor. Only the druid's
    // moon-aspected reuse adds a rotating celestial crown to the SAME body.
    let moonHalo=null;
    if(lunar){
      moonHalo=this.addMesh(root,BABYLON.MeshBuilder.CreateTorus(
        `avreshi-starfall-orbit-${event.sequence||0}`,{diameter:1.85,thickness:.075,tessellation:30},
        this.scene),this.materials.lunarShockwave);
      moonHalo.rotation.x=Math.PI/2;moonHalo.visibility=.88;
    }
    const tails=[];
    for(let i=0;i<4;i++){
      const tail=this.addMesh(root,BABYLON.MeshBuilder.CreateSphere(`meteor-tail-${event.sequence||0}-${i}`,{diameter:.72-i*.10,segments:7},this.scene),material('meteorHot','lunarMeteorHot'));
      tail.position.copyFrom(trailDirection.scale(.55*(i+1)));tail.scaling.set(1.18,.84,1.18);tail.visibility=.78-i*.12;tail.metadata={castShadow:false};tails.push(tail);
    }

    const impactRoot=this.root(`meteor-impact-${event.sequence||state?.revision||0}`);impactRoot.position.copyFrom(target);impactRoot.metadata={castShadow:false,presentationType:"METEOR_IMPACT",surface:molten?"MOLTEN":"GROUND_OR_WATER"};
    const blast=this.addMesh(impactRoot,BABYLON.MeshBuilder.CreateSphere(`meteor-blast-${event.sequence||0}`,{diameter:1,segments:9},this.scene),this.materials[lunarImpact?'lunarMeteorBlast':'meteorBlast']);blast.position.y=.20;blast.visibility=0;blast.metadata={castShadow:false};
    const ring=this.addMesh(impactRoot,BABYLON.MeshBuilder.CreateTorus(`meteor-wave-${event.sequence||0}`,{diameter:1,thickness:.075,tessellation:28},this.scene),this.materials[lunarImpact?'lunarShockwave':'shockwave']);ring.position.y=.055;ring.visibility=0;ring.metadata={castShadow:false};
    let moonImpactRing=null;
    if(lunarImpact){
      moonImpactRing=this.addMesh(impactRoot,BABYLON.MeshBuilder.CreateTorus(
        `avreshi-starfall-celestial-impact-${event.sequence||0}`,{diameter:1.7,
          thickness:.095,tessellation:32},this.scene),this.materials.lunarMeteorBlast);
      moonImpactRing.rotation.x=0;moonImpactRing.position.y=.088;
      moonImpactRing.visibility=0;
    }
    const dust=[];
    for(let i=0;i<8;i++){
      const puff=this.addMesh(impactRoot,BABYLON.MeshBuilder.CreateSphere(`meteor-dust-${event.sequence||0}-${i}`,{diameter:.42+(i%3)*.08,segments:5},this.scene),this.materials[lunarImpact?'lunarMeteorDust':'meteorDust']);
      const a=i*Math.PI/4+hash01(`meteor-dust:${event.sequence||0}:${i}`)*.35;puff.metadata={castShadow:false,angle:a,reach:.55+(i%4)*.13};puff.visibility=0;dust.push(puff);
    }
    const debris=[];
    for(let i=0;i<8;i++){
      const chip=this.addMesh(impactRoot,BABYLON.MeshBuilder.CreatePolyhedron(`meteor-debris-${event.sequence||0}-${i}`,{type:2,size:.09+(i%3)*.025},this.scene),this.materials.fragments);
      const a=i*Math.PI/4+hash01(`meteor-chip:${event.sequence||0}:${i}`)*.42;chip.metadata={castShadow:false,angle:a,speed:1.15+(i%4)*.18,lift:1.5+(i%3)*.28};chip.visibility=0;debris.push(chip);
    }
    const flash=new BABYLON.PointLight(`meteor-flash-${event.sequence||0}`,target.clone(),this.scene);flash.diffuse=lunarImpact?new BABYLON.Color3(.78,.90,1):new BABYLON.Color3(1,.42,.08);flash.specular=lunarImpact?new BABYLON.Color3(.30,.45,.70):new BABYLON.Color3(.32,.10,.015);flash.range=Math.max(3,(shockwaveRadius+1)*TILE_SIZE*1.8);flash.intensity=0;
    const now=globalThis.performance?.now?.()??Date.now(),startedAt=Number(event?.startedAt),age=Number.isFinite(startedAt)?Math.max(0,(now-startedAt)/1000):0;
    // Compile transparent blast/dust shaders during descent, not on impact.
    for(const mesh of [blast,ring,dust[0],debris[0]])mesh?.material?.forceCompilationAsync?.(mesh).catch(error=>console.warn("Impact material warmup",error));
    const baseRecipe=(!lunarImpact&&this.particlePool?.available)?VfxDatabase.explosionRecipe():null;
    const sourceRecipe=baseRecipe?{...baseRecipe,atlas:{...baseRecipe.atlas,size:Math.min(12,Math.max(4,(innerRadius+.65)*TILE_SIZE*2.8))*(144/256)}}:null;
    this.particlePool?.prepare(sourceRecipe);
    this.meteorBursts.push({event,root,body,tails,moonHalo,impactRoot,blast,ring,moonImpactRing,dust,debris,flash,start,target,trailDirection,age,startedAt:Number.isFinite(startedAt)?startedAt:now,fallDuration,impactDuration,innerRadius,shockwaveRadius,impacted:false,sourceRecipe});
  }

  disposeMeteor(entry){
    if(entry.sourceSlot)this.particlePool?.release(entry.sourceSlot);
    entry.flash?.dispose?.();entry.root?.dispose?.();entry.impactRoot?.dispose?.();
  }
  clearMeteorBursts(){for(const entry of this.meteorBursts||[])this.disposeMeteor(entry);this.meteorBursts=[];}
  updateMeteor(dt){
    const now=globalThis.performance?.now?.()??Date.now();
    const keep=[];
    for(const entry of this.meteorBursts){
      entry.age=Math.max(0,(now-entry.startedAt)/1000);
      if(entry.age<entry.fallDuration){
        const p=clamp(entry.age/entry.fallDuration,0,1),q=p*p;entry.lastFallProgress=p;
        entry.root.position.copyFrom(BABYLON.Vector3.Lerp(entry.start,entry.target,q));
        entry.body.rotation.x+=dt*5.2;entry.body.rotation.y+=dt*7.4;entry.body.rotation.z+=dt*3.6;
        if(entry.moonHalo){entry.moonHalo.rotation.y+=dt*3.4;
          entry.moonHalo.visibility=.75+.18*Math.sin(entry.age*9); }
        const pulse=.92+.10*Math.sin(entry.age*26);entry.body.scaling.set(1.18*pulse,1.02*pulse,1.24*pulse);
        for(let i=0;i<entry.tails.length;i++)entry.tails[i].visibility=(.76-i*.11)*(.72+.28*Math.sin(entry.age*19+i));
        keep.push(entry);continue;
      }

      // If our actual fire atlas is still decoding, keep the visible descent moving
      // for a bounded grace period. Hit/HUD receipts remain gated by the same
      // actual impact flag; gameplay, damage and turn state are never delayed here.
      if(!entry.impacted&&this.particlePool?.sourcePending?.(entry.sourceRecipe)){
        entry.impactWaitStartedAt??=now;
        const waiting=now-entry.impactWaitStartedAt;
        if(waiting<350){
          const p=Math.max(entry.lastFallProgress||0,.92+.07*clamp(waiting/350,0,1));entry.lastFallProgress=p;
          entry.root.position.copyFrom(BABYLON.Vector3.Lerp(entry.start,entry.target,p*p));
          entry.body.rotation.x+=dt*5.2;entry.body.rotation.y+=dt*7.4;entry.body.rotation.z+=dt*3.6;
          keep.push(entry);continue;
        }
      }
      if(!entry.impacted){entry.impacted=true;entry.impactStartedAt=now;entry.root.setEnabled(false);entry.blast.visibility=1;entry.ring.visibility=1;
        if(entry.moonImpactRing)entry.moonImpactRing.visibility=1;
        for(const puff of entry.dust)puff.visibility=.72;for(const chip of entry.debris)chip.visibility=1;entry.flash.intensity=4.2;
        if(entry.sourceRecipe){const point=entry.target.clone();entry.sourceSlot=this.particlePool.start(entry.sourceRecipe,point);}}
      const t=clamp((now-entry.impactStartedAt)/(entry.impactDuration*1000),0,1),ease=1-Math.pow(1-t,3);
      const blastScale=.35+Math.max(1,entry.innerRadius+.65)*TILE_SIZE*1.15*ease;entry.blast.scaling.setAll(blastScale);entry.blast.visibility=entry.sourceSlot?0:(1-t)*.88;
      if(entry.sourceSlot)this.particlePool.advance(entry.sourceSlot,t);
      const waveDiameter=Math.max(TILE_SIZE*1.4,(entry.shockwaveRadius*2+1)*TILE_SIZE);entry.ring.scaling.set(.35+waveDiameter*ease,.24,.35+waveDiameter*ease);entry.ring.visibility=(1-t)*.82;
      if(entry.moonImpactRing){entry.moonImpactRing.scaling.set(.45+waveDiameter*.70*ease,.24,.45+waveDiameter*.70*ease);
        entry.moonImpactRing.visibility=(1-t)*.90;entry.moonImpactRing.rotation.y+=dt*2.6;}
      const seconds=t*entry.impactDuration;
      // The authored additive explosion already has a natural luminous plume.
      // Do not render the eight flat-looking translucent spheres on top of it;
      // keep the existing dust fallback for lunar, missing or busy source atlases.
      for(const puff of entry.dust){
        if(entry.sourceSlot?.sprite){puff.visibility=0;continue;}
        const a=puff.metadata.angle,r=puff.metadata.reach*TILE_SIZE*(.25+ease*1.65);puff.position.set(Math.cos(a)*r,.10+ease*.72,Math.sin(a)*r);puff.scaling.setAll(.55+ease*1.05);puff.visibility=(1-t)*(entry.sourceSlot?.40:.66);
      }
      for(const chip of entry.debris){const a=chip.metadata.angle,speed=chip.metadata.speed,lift=chip.metadata.lift,r=speed*seconds;chip.position.set(Math.cos(a)*r,.14+lift*seconds-2.4*seconds*seconds,Math.sin(a)*r);chip.rotation.x+=dt*8;chip.rotation.y+=dt*11;chip.visibility=1-t;}
      entry.flash.intensity=Math.max(0,4.2*(1-t*3.4));
      if(t>=1)this.disposeMeteor(entry);else keep.push(entry);
    }
    this.meteorBursts=keep;
  }

  // One bounded environmental playback, driven by the canonical path. Visual
  // effects never write to the gameplay map or the published terrain resolver.
  massFlowMaterial(kind,part){
    const id=kind+":"+part;
    if(this.massFlowMaterials.has(id))return this.massFlowMaterials.get(id);
    const palettes={SOIL:[[.33,.19,.09],[.51,.34,.19],[.34,.30,.24]],
      ROCK:[[.35,.31,.27],[.55,.48,.39],[.55,.49,.42]],
      SNOW:[[.83,.90,.94],[.97,.98,1],[.72,.83,.91]],
      MOLTEN_ROCK:[[.80,.26,.03],[1,.34,.055],[.58,.13,.025]]};
    const mat=new BABYLON.StandardMaterial("mass-flow-"+id,this.scene);
    mat.diffuseColor=new BABYLON.Color3(...(palettes[kind]||palettes.ROCK)[part]);
    mat.specularColor=new BABYLON.Color3(.035,.035,.035);mat.backFaceCulling=false;
    if(kind==="MOLTEN_ROCK")mat.emissiveColor=new BABYLON.Color3(.91,.27,.035);
    if(part===2){mat.alpha=.36;mat.disableDepthWrite=true;}
    this.massFlowMaterials.set(id,mat);return mat;
  }

  borrowMassFlowMesh(kind,part){
    let item=this.massFlowPool.find(m=>!m.busy&&m.part===part);
    if(!item){
      if(this.massFlowPool.length>=72)return null;
      const mesh=part===1
        ?BABYLON.MeshBuilder.CreatePolyhedron("mass-flow-debris",{type:1,size:1},this.scene)
        :BABYLON.MeshBuilder.CreateSphere("mass-flow-front",{diameter:1,segments:6},this.scene);
      mesh.isPickable=false;item={mesh,part,busy:false};this.massFlowPool.push(item);
    }
    item.busy=true;item.contact=null;item.fan=null;item.arc=null;item.impact=null;item.jet=null;item.mesh.material=this.massFlowMaterial(kind,part);
    item.mesh.setEnabled(false);return item;
  }

  releaseMassFlow(effect){
    for(const item of effect.pieces||[]){item.busy=false;item.mesh.setEnabled(false);}
    for(const patch of effect.patches||[])patch.mesh.dispose();
    for(const line of effect.lines||[])line.dispose();
  }

  clearMassFlows(){
    for(const effect of this.massFlowEffects)this.releaseMassFlow(effect);
    this.massFlowEffects=[];
  }

  // Query the same final D/Q triangles already used by ice/snow, including
  // real clipped shores. A wet tile label alone is not a wet footprint.
  massFlowUnderWater(x,y,z){
    const published=this.water?.publishedWaterTileTriangles;
    if(!published?.size)return false;
    const ix=Math.round(x/TILE_SIZE),iz=Math.round(z/TILE_SIZE);
    // Published rugged cliff shoulders can extend beyond the nominal cell.
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      if(!published.has(this.surfaceResolver.keyOf(ix+dx,iz+dz)))continue;
      const surface=this.publishedWaterYAt({x:ix+dx,y:iz+dz},x,z);
      if(surface!=null&&surface>y)return true;
    }
    return false;
  }

  createMassFlow(event,state,previousState){
    const kind=event.material==="SNOW"?"SNOW":event.material==="SOIL"?"SOIL":"ROCK";
    const byKey=new Map((state?.map?.tiles||[]).map(t=>[`${t.x},${t.y}`,t]));
    const path=event.path;
    if(!Array.isArray(path)||path.length<2||!path.every(p=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&byKey.has(`${p.x},${p.y}`)))return;
    if(path.some((p,i)=>i>0&&Math.abs(p.x-path[i-1].x)+Math.abs(p.y-path[i-1].y)!==1))return;
    if(this.massFlowEffects.length>=4)this.releaseMassFlow(this.massFlowEffects.shift());
    const warning=event.type==="MASS_FLOW_WARNING";
    const duration=warning?1.8:.45+(path.length-1)*.28;
    const effect={kind,path,age:0,duration,warning,pieces:[],patches:[],lines:[]};
    const previousByKey=new Map((previousState?.map?.id===state?.map?.id?previousState?.map?.tiles||[]:[]).map(t=>[`${t.x},${t.y}`,t]));
    const cells=(event.cells||path).filter(p=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&byKey.has(`${p.x},${p.y}`));
    const oldByKey=new Map(byKey);
    for(const p of cells){
      const k=`${p.x},${p.y}`,t=byKey.get(k),previous=previousByKey.get(k);
      oldByKey.set(k,{...t,elevation:Number(p.elevationBefore??p.elevation??previous?.elevation??t.elevation),
        snowDepth:Number(p.snowDepthBefore??previous?.snowDepth??t.snowDepth??0)});
    }
    // Sample the SAME rendered ground/snow height at fixed route points once.
    // Linear centre-to-centre elevation would tunnel through steep cliff lips.
    const heightAt=(tile,lookup,ox,oz)=>{
      const h=this.surfaceResolver.sampleRenderedHeight(tile,lookup,ox,oz);
      if(kind!=="SNOW")return h*ELEVATION_HEIGHT;
      return this.layerVertexY("SNOW",tile,{height:h,x:(tile.x+ox)*TILE_SIZE,z:(tile.y+oz)*TILE_SIZE});
    };
    effect.nodes=path.map(p=>({x:p.x*TILE_SIZE,z:p.y*TILE_SIZE}));
    effect.segments=path.slice(0,-1).map((p,i)=>{
      const next=path[i+1],dx=next.x-p.x,dz=next.y-p.y;
      return Array.from({length:9},(_,j)=>{
        const q=j/8,cell=q<=.5?p:next,k=`${cell.x},${cell.y}`;
        const ox=p.x+dx*q-cell.x,oz=p.y+dz*q-cell.y;
        const old=oldByKey.get(k),tile=byKey.get(k);
        return{start:heightAt(old,oldByKey,ox,oz),end:heightAt(tile,byKey,ox,oz)};
      });
    });
    // Register immediately so errors cannot leave borrowed meshes permanently busy.
    this.massFlowEffects.push(effect);
    try{
      if(warning){
        const p=path[0],tile=byKey.get(`${p.x},${p.y}`);
        const points=[[-.37,-.30],[-.13,-.08],[-.24,.06],[.08,.20],[.32,.37]].map(([ox,oz])=>
          new BABYLON.Vector3((p.x+ox)*TILE_SIZE,
            this.surfaceResolver.sampleRenderedHeight(tile,byKey,ox,oz)*ELEVATION_HEIGHT+.025,(p.y+oz)*TILE_SIZE));
        const crack=BABYLON.MeshBuilder.CreateLines("mass-flow-warning",{points},this.scene);
        crack.color=new BABYLON.Color3(...(kind==="SNOW"?[.46,.62,.71]:[.24,.15,.09]));crack.isPickable=false;effect.lines.push(crack);
        this.massFlowStats.warnings++;return;
      }
      // The final TerrainRenderer mesh is still the single authority. A local
      // collapsing surface fragment uses the same pre/post 4x4 height sampler;
      // only eroded portions above the final terrain are drawn. No cliff mesh
      // topology interpolation and no per-frame map rebuild.
      for(let i=0;i<cells.length;i++){
        const p=cells[i],k=`${p.x},${p.y}`,tile=byKey.get(k),old=oldByKey.get(k);
        const lost=kind==="SNOW"?Number(old.snowDepth)>Number(tile.snowDepth):Number(old.elevation)>Number(tile.elevation);
        if(!lost)continue;
        const before=this.surfaceResolver.patchGrid(old,oldByKey).flat();
        const after=this.surfaceResolver.patchGrid(tile,byKey).flat();
        const positions=[],target=[],indices=[];
        // Snow is a surface cover, not an eroding terrain height. Animate the
        // released fraction of the local cover as the existing flow passes.
        const snowCoverLoss=kind==="SNOW"
          ?clamp((Number(old.snowDepth)-Number(tile.snowDepth))/Number(old.snowDepth),0,1)
          :null;
        for(let n=0;n<before.length;n++){
          const a=before[n],b=after[n],y=heightAt(tile,byKey,b.ox,b.oz);
          positions.push(b.x,Math.max(y,heightAt(old,oldByKey,a.ox,a.oz))+.012,b.z);target.push(b.x,y+.012,b.z);
        }
        for(let r=0;r<3;r++)for(let c=0;c<3;c++){
          const n=r*4+c;
          const triangles=((p.x+p.y+r+c)&1)===0?[[n,n+1,n+5],[n,n+5,n+4]]:[[n,n+1,n+4],[n+1,n+5,n+4]];
          for(const tri of triangles){
            if(snowCoverLoss===null&&!tri.some(v=>positions[v*3+1]-target[v*3+1]>.001))continue;
            // Submerged sediment/erosion is already expressed by canonical
            // ground material and water optics, not a travelling solid cap.
            if(kind==="SOIL"&&tri.every(v=>this.massFlowUnderWater(target[v*3],target[v*3+1],target[v*3+2])))continue;
            indices.push(...tri);
          }
        }
        if(!indices.length)continue;
        const mesh=new BABYLON.Mesh("mass-flow-erosion-fragment",this.scene),data=new BABYLON.VertexData(),normals=[];
        BABYLON.VertexData.ComputeNormals(positions,indices,normals);
        data.positions=positions;data.indices=indices;data.normals=normals;data.applyToMesh(mesh,true);
        mesh.material=this.massFlowMaterial(kind,0);mesh.isPickable=false;
        if(snowCoverLoss!==null)mesh.visibility=snowCoverLoss;
        effect.patches.push({mesh,positions,target,indices,normals,buffer:positions.slice(),snowCoverLoss,at:Math.max(0,Math.min(path.length-1,Number(p.at??i)||0)),lastQ:-1});
      }
      // A local splash at a canonical contact starts in the same presentation
      // frame as the original forced movement/hit. No delayed gameplay.
      const contactKeys=new Set();
      for(const c of Array.isArray(event.contacts)?event.contacts:[]){
        if(!c)continue;const k=`${c.x},${c.y}`;
        if(contactKeys.has(k)||!path.some(p=>p.x===c.x&&p.y===c.y))continue;
        contactKeys.add(k);if(effect.pieces.length>=12)break;
        const item=this.borrowMassFlowMesh(kind,2);if(!item)continue;
        item.contact={x:c.x*TILE_SIZE,z:c.y*TILE_SIZE,y:heightAt(byKey.get(k),byKey,0,0)};effect.pieces.push(item);
      }
      // Visual budgets only, unrelated to mass-flow physics or damage.
      const remaining=18-effect.pieces.length;
      for(let i=0;i<Math.min(remaining,path.length*3);i++){
        const item=this.borrowMassFlowMesh(kind,i%3);if(!item)continue;
        item.index=i;effect.pieces.push(item);
      }
      const pathKeys=new Set(path.map(p=>`${p.x},${p.y}`));
      const sides=cells.filter(p=>!pathKeys.has(`${p.x},${p.y}`)&&Number(p.deposit)>0&&Number.isInteger(p.at)&&path[p.at]&&Math.abs(p.x-path[p.at].x)+Math.abs(p.y-path[p.at].y)===1);
      // Reassign existing pieces rather than growing the allocation budget.
      const free=effect.pieces.filter(item=>!item.contact);
      for(let i=0;i<Math.min(sides.length,Math.floor(free.length/2));i++){
        const p=sides[i],a=path[p.at],item=free[free.length-1-i],from=byKey.get(`${a.x},${a.y}`),to=byKey.get(`${p.x},${p.y}`);
        item.fan={at:p.at,x0:a.x*TILE_SIZE,z0:a.y*TILE_SIZE,x1:p.x*TILE_SIZE,z1:p.y*TILE_SIZE,y0:heightAt(from,byKey,0,0),y1:heightAt(to,byKey,0,0),deposit:Number(p.deposit)};
      }
      effect.scale=Math.min(1.35,Math.max(.35,Math.sqrt(Math.max(0,Number(event.mass||0)))));
      this.massFlowStats.started++;
    }catch(error){this.releaseMassFlow(effect);this.massFlowEffects=this.massFlowEffects.filter(e=>e!==effect);throw error;}
  }

  createVolcanicFallout(event,state){
    const indexed=new Map((state?.map?.tiles||[]).map(t=>[`${t.x},${t.y}`,t]));
    const effect={kind:"ROCK",age:0,duration:1.25,flight:true,pieces:[],patches:[],lines:[]};
    for(const shot of event.shots||[]){
      const from=indexed.get(`${shot.fromX},${shot.fromY}`),to=indexed.get(`${shot.x},${shot.y}`);
      if(!from||!to)continue;
      const heightAt=p=>this.surfaceResolver.sampleRenderedHeight(p,indexed,0,0)*ELEVATION_HEIGHT;
      const launch={x:from.x*TILE_SIZE,y:Math.max(heightAt(from),(Number(from.elevation||0)+Number(from.lavaDepth||0))*ELEVATION_HEIGHT),z:from.y*TILE_SIZE};
      const impact={x:to.x*TILE_SIZE,y:heightAt(to),z:to.y*TILE_SIZE};
      const main=this.borrowMassFlowMesh("ROCK",1);
      if(main){main.arc={launch,impact,height:Number(shot.height||0)*ELEVATION_HEIGHT};effect.pieces.push(main);}
      const dust=this.borrowMassFlowMesh("ROCK",2);
      if(dust){dust.impact=impact;effect.pieces.push(dust);}
    }
    if(!effect.pieces.length)return;
    if(this.massFlowEffects.length>=4)this.releaseMassFlow(this.massFlowEffects.shift());
    this.massFlowEffects.push(effect);this.massFlowStats.started++;
  }

  createVolcanicEruption(event,state){
    const vents=event.vents||[],indexed=new Map((state?.map?.tiles||[]).map(tile=>[`${tile.x},${tile.y}`,tile]));
    const effect={kind:"ROCK",age:0,duration:1.40,flight:true,pieces:[],patches:[],lines:[]};
    // Visual spray never creates additional targets or changes molten volume.
    // Reuse the fixed debris pool rather than raising the mobile particle limit.
    const count=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches?16:40;
    for(let i=0;i<count&&vents.length;i++){
      const v=vents[i%vents.length],tile=indexed.get(`${v.x},${v.y}`);
      if(!tile)continue;
      const hot=i%4!==0,piece=this.borrowMassFlowMesh(hot?"MOLTEN_ROCK":"ROCK",hot&&i%3===0?0:1);
      if(!piece)continue;
      const seed=`eruption:${event.turn}:${i}`,spread=hash01(seed+":spread");
      piece.jet={x:v.x*TILE_SIZE,z:v.y*TILE_SIZE,
        y:Math.max(this.surfaceResolver.sampleRenderedHeight(tile,indexed,0,0),
          Number(tile.elevation||0)+Number(tile.lavaDepth||0))*ELEVATION_HEIGHT,
        angle:hash01(seed+":angle")*Math.PI*2,delay:hash01(seed+":delay")*.22,
        reach:TILE_SIZE*(.42+spread*1.45),height:.90+hash01(seed+":height")*3.10,
        size:TILE_SIZE*(.085+hash01(seed+":size")*.13),hot};
      effect.pieces.push(piece);
    }
    if(effect.pieces.length){
      if(this.massFlowEffects.length>=4)this.releaseMassFlow(this.massFlowEffects.shift());
      this.massFlowEffects.push(effect);this.massFlowStats.started++;
    }
    this.onVolcanicEruption?.();
  }

  updateVolcanicFallout(effect,t){
    for(const piece of effect.pieces){
      if(piece.jet){
        const m=piece.mesh,j=piece.jet,p=(t-j.delay)/(1-j.delay);
        m.setEnabled(p>=0&&p<1);
        if(p>=0&&p<1){
          m.position.set(j.x+Math.cos(j.angle)*j.reach*p,j.y+.10+j.height*4*p*(1-p),j.z+Math.sin(j.angle)*j.reach*p);
          m.scaling.set(j.size,j.size*(j.hot?1.5:1),j.size);
          m.rotation.set(p*7,p*6,j.angle);
          m.visibility=clamp((1-p)*2.5,0,1);
        }
        continue;
      }
      const m=piece.mesh,p=piece.arc?clamp(t/.72,0,1):clamp((t-.72)/.28,0,1);
      const show=piece.arc?t<.72:t>=.72&&t<1;
      m.setEnabled(show);if(!show)continue;
      if(piece.arc){
        const {launch:a,impact:b,height}=piece.arc;
        m.position.set(a.x+(b.x-a.x)*p,a.y+(b.y-a.y)*p+height*4*p*(1-p)+.21,b.z+(a.z-b.z)*(1-p));
        m.rotation.set(p*6,p*5,p*7);m.scaling.setAll(.37*TILE_SIZE);m.visibility=1;
      }else{
        const at=piece.impact,size=TILE_SIZE*(.32+p*.63);
        m.position.set(at.x,at.y+.2+p*.18,at.z);m.rotation.set(0,0,0);m.scaling.set(size,size*.54,size);m.visibility=1-p;
      }
    }
  }

  updateMassFlows(dt){
    const keep=[];
    for(const effect of this.massFlowEffects){
      effect.age+=dt;const t=clamp(effect.age/effect.duration,0,1);
      if(effect.flight)this.updateVolcanicFallout(effect,t);
      else if(effect.warning){
        for(const line of effect.lines)line.visibility=.3+.7*Math.abs(Math.sin(t*Math.PI*3));
      }else{
        const steps=effect.nodes.length-1,front=t*(steps+1);
        for(const patch of effect.patches){
          const q=clamp((front-patch.at)*1.5,0,1);
          if(q===patch.lastQ)continue;patch.lastQ=q;
          if(q>=1){patch.mesh.setEnabled(false);continue;}
          if(patch.snowCoverLoss!==null){
            patch.mesh.visibility=patch.snowCoverLoss*(1-q);
            continue;
          }
          for(let i=1;i<patch.buffer.length;i+=3)patch.buffer[i]=patch.positions[i]+(patch.target[i]-patch.positions[i])*q;
          BABYLON.VertexData.ComputeNormals(patch.buffer,patch.indices,patch.normals);
          patch.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,patch.buffer,true,false);
          patch.mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind,patch.normals,false,false);
        }
        for(const item of effect.pieces){
          if(item.contact){
            const q=clamp(effect.age/.36,0,1),m=item.mesh,c=item.contact;
            if(q>=1||(effect.kind!=="SNOW"&&this.massFlowUnderWater(c.x,c.y,c.z))){m.setEnabled(false);continue;}
            const size=effect.scale*TILE_SIZE*(.28+.65*q);
            m.setEnabled(true);m.position.set(c.x,c.y+size*.36,c.z);
            m.rotation.set(0,0,0);m.scaling.set(size,size*.7,size);m.visibility=1-q;continue;
          }
          if(item.fan){
            const f=item.fan,q=front-f.at,m=item.mesh,part=item.part;
            if(q<0||q>=1){m.setEnabled(false);continue;}
            const x=f.x0+(f.x1-f.x0)*q,z=f.z0+(f.z1-f.z0)*q,y=f.y0+(f.y1-f.y0)*q;
            if(effect.kind!=="SNOW"&&this.massFlowUnderWater(x,y,z)){m.setEnabled(false);continue;}
            const size=Math.cbrt(f.deposit)*TILE_SIZE;
            m.setEnabled(true);m.position.set(x,y+size*.15,z);m.scaling.set(size,size*(1-q),size);m.rotation.set(0,0,0);m.visibility=1-q;continue;
          }
          const i=item.index,part=item.part,m=item.mesh,u=front-i*.12;
          if(u<0||u>steps+.65){m.setEnabled(false);continue;}
          const at=Math.min(steps-1,Math.floor(Math.min(u,steps))),q=clamp(u-at,0,1);
          const a=effect.nodes[at],b=effect.nodes[at+1],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
          const side=(hash01("flow"+i)-.5)*TILE_SIZE*.7;
          const samples=effect.segments[at],f=q*(samples.length-1),index=Math.min(samples.length-2,Math.floor(f)),u2=f-index;
          const sampleY=p=>p.start+(p.end-p.start)*clamp(front-at-q,0,1);
          const height=sampleY(samples[index])*(1-u2)+sampleY(samples[index+1])*u2;
          const bounce=part===1&&effect.kind==="ROCK"?Math.abs(Math.sin(q*Math.PI*2))*TILE_SIZE*.18:0;
          const size=effect.scale*TILE_SIZE*(part===0?.48:part===1?.16:.55);
          const settle=clamp(1-Math.max(0,u-steps)/.65,0,1);
          const x=a.x+dx*q-dz/len*side,z=a.z+dz*q+dx/len*side;
          // Soil/mud and rock dust stop being solid VFX when they enter the
          // published wet footprint. Only discrete rock fragments keep their
          // physical falling presentation. Hydrology owns suspended sediment.
          if((effect.kind==="SOIL"||(effect.kind==="ROCK"&&part!==1))&&this.massFlowUnderWater(x,height,z)){
            m.setEnabled(false);continue;
          }
          m.setEnabled(true);m.position.set(x,height+size*(part===2?.5:.22)+bounce,z);
          m.scaling.set(size,size*(part===0?.42:part===2?.64:.85)*settle,size*(part===0?1.45:1));
          m.rotation.set(part===1?effect.age*7+i:0,Math.atan2(dx,dz)+(part===1?effect.age*5:0),0);
          m.visibility=part===2?Math.max(0,1-t):settle;
        }
      }
      if(t>=1){this.releaseMassFlow(effect);this.massFlowStats.completed++;}else keep.push(effect);
    }
    this.massFlowEffects=keep;
  }

  // A bounded, texture-free acknowledgement at the actual cast cell.
  // Existing weather, fire, water and mass-flow visuals remain authoritative.
  createCardEffectPulse(event,state){
    const card=globalThis.CardDatabase?.get(event.cardId),e=card?.effect;
    if(!e||!Number.isSafeInteger(event.x)||!Number.isSafeInteger(event.y))return;
    const tile=(state?.map?.tiles||[]).find(t=>t.x===event.x&&t.y===event.y);
    if(!tile)return;
    // Independent client rendering guard, including solo AI. PvP seats use the
    // same viewerOwner in their seat-filtered snapshot. Traps are private even
    // when enemy terrain is visible; never show hidden enemy cast coordinates.
    const owner=state?.presentation?.viewerOwner==="ENEMY"?"E":"P";
    if(event.team!==owner&&(e.type==="TRAP"||tile.atmosphericVisible!==true))return;
    if(e.presentation?.type==="DRAGON_BREATH"){
      this.createDragonBreathSweep(event,state,e);return;
    }
    if(e.presentation?.type==="METEOR_STRIKE"){
      this.createMeteorStrike({...event,...e.presentation,innerRadius:Number(e.radius||0),shockwaveRadius:Number(e.radius||0)+Number(e.shockwave?.outerRadius||0)},state);return;
    }
    const kind=e.type,colors=kind==="AREA_HEAL"?[.26,1,.61]:kind==="DISPEL"?[1,.96,.74]:
      ["AREA_BUFF","TEAM_BUFF"].includes(kind)?[1,.73,.22]:kind==="TRAP"?[1,.55,.16]:
      kind==="AREA_RELATION"?[1,.83,.44]:kind==="FIELD_SPELL"?[.72,.48,1]:[.38,.79,1];
    const y=this.meteorTargetY(state,event.x,event.y)+.04,points=[];
    for(let i=0;i<=24;i++){const a=i/24*Math.PI*2;points.push(new BABYLON.Vector3(Math.cos(a)*.55*TILE_SIZE,0,Math.sin(a)*.55*TILE_SIZE));}
    const mesh=BABYLON.MeshBuilder.CreateLines("card-effect-"+event.sequence,{points},this.scene);
    mesh.position.set(event.x*TILE_SIZE,y,event.y*TILE_SIZE);mesh.color=new BABYLON.Color3(...colors);
    mesh.isPickable=false;mesh.alpha=1;mesh.metadata={castShadow:false};
    // One draw per event; bounded even during many successive AI casts.
    while(this.cardEffectPulses.length>=4)this.cardEffectPulses.shift().mesh.dispose();
    this.cardEffectPulses.push({mesh,age:0});
  }
  // Ground-cast flame sweep shares the existing card-event lifetime and fire
  // material. One texture-free batched mesh, not a character model or emitter
  // per tile. Persistent flame/lava remains exclusively snapshot-driven.
  createDragonBreathSweep(event,state,e){
    const r=Math.max(0,Math.min(5,Number(e.radius||0)));
    const authorized=Array.isArray(event.cells)?new Set(event.cells.map(p=>`${p.x},${p.y}`)):null;
    const cells=(state?.map?.tiles||[]).filter(t=>t.atmosphericVisible===true&&
      Math.abs(t.x-event.x)+Math.abs(t.y-event.y)<=r&&(!authorized||authorized.has(`${t.x},${t.y}`)));
    if(!cells.length)return;
    const positions=[],indices=[],colors=[],uvs=[],waves=[];
    for(const t of cells){
      const x=t.x*TILE_SIZE,y=this.meteorTargetY(state,t.x,t.y),z=t.y*TILE_SIZE;
      const phase=(t.x-event.x+r)/(Math.max(1,r*2))*.48;
      // Three tapered ribbons per tile, all encoded in one draw.
      for(let k=0;k<3;k++){
        const start=positions.length/3,off=(k-1)*TILE_SIZE*.27;
        const h=TILE_SIZE*(1.2+k*.18),w=TILE_SIZE*(.22+k*.07);
        positions.push(x-TILE_SIZE*.48,y+h,z+off,x-TILE_SIZE*.02,y+h*.78,z+off-w,
          x+TILE_SIZE*.45,y+.06,z+off-w*.65,x+TILE_SIZE*.45,y+.06,z+off+w*.65,
          x-TILE_SIZE*.02,y+h*.78,z+off+w);
        indices.push(start,start+1,start+4,start+1,start+2,start+3,start+1,start+3,start+4);
        uvs.push(.5,1,0,.72,.04,0,.96,0,1,.72);
        const a=[.32,1,.64,.64,1];
        for(let i=0;i<5;i++){colors.push(1,i===1||i===4?.60:.27,i===1||i===4?.10:.015,0);waves.push({phase,alpha:a[i]});}
      }
    }
    const mesh=new BABYLON.Mesh("card-flame-sweep-"+event.sequence,this.scene),data=new BABYLON.VertexData();
    const normals=[];BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    Object.assign(data,{positions,indices,normals,colors,uvs});data.applyToMesh(mesh,true);
    if(!this.dragonSweepMaterial){
      this.dragonSweepMaterial=this.mat("card-flame-sweep-shared",new BABYLON.Color3(1,1,1),.98,new BABYLON.Color3(1,.48,.12));
      // Reuse the existing 96px soft fire radiance texture; no new GPU texture.
      if(this.fireFieldMaterial?.diffuseTexture){
        this.dragonSweepMaterial.diffuseTexture=this.fireFieldMaterial.diffuseTexture;
        this.dragonSweepMaterial.useAlphaFromDiffuseTexture=true;
        this.dragonSweepMaterial.alphaMode=BABYLON.Engine.ALPHA_ADD;
      }
      this.dragonSweepMaterial.disableLighting=true;this.dragonSweepMaterial.backFaceCulling=false;
      this.dragonSweepMaterial.disableDepthWrite=true;
      if(BABYLON.Material?.MATERIAL_ALPHABLEND!=null)this.dragonSweepMaterial.transparencyMode=BABYLON.Material.MATERIAL_ALPHABLEND;
    }
    mesh.material=this.dragonSweepMaterial;mesh.hasVertexAlpha=true;mesh.isPickable=false;
    mesh.metadata={castShadow:false,cardFlameSweep:true,cellCount:cells.length,triangles:indices.length/3};
    while(this.cardEffectPulses.length>=4)this.cardEffectPulses.shift().mesh.dispose();
    this.cardEffectPulses.push({mesh,age:0,duration:Math.max(.25,Number(e.presentation?.impactDuration||980)/1000),colors,waves});
  }

  // Only the already-filtered field projection is read by the renderer. A
  // visible fragment without a complete public footprint gets a low rim,
  // never a reconstructed hidden dome. The dome is a single open top mesh,
  // four ring bands, no textures/lights/shadows/physics or per-frame rebuild.
  collectMagicFieldTile(groups,tile){
    for(const f of tile.activeFields||[]){
      if(f.visual!=="MAGIC_BARRIER"||!f.fieldId||!(Number(f.remaining)>0))continue;
      let group=groups.get(f.fieldId);
      if(!group){group={field:f,tiles:[]};groups.set(f.fieldId,group);}
      group.tiles.push(tile);
      if(f.complete===true&&f.center)group.field=f;
    }
  }
  makeMagicFieldDome(group){
    const {field,tiles}=group;
    const full=field.complete===true&&Number.isFinite(field.center?.x)&&Number.isFinite(field.center?.y);
    const cells=new Set(tiles.map(t=>`${t.x},${t.y}`));
    const positions=[],indices=[],colors=[];
    const cx=Number(field.center?.x||0)*TILE_SIZE,cz=Number(field.center?.y||0)*TILE_SIZE;
    const apex=Math.max(...tiles.map(t=>surfaceOf(t)*ELEVATION_HEIGHT))+TILE_SIZE*Math.max(1,Number(field.radius||0))*.83;
    const edges=[[-1,0,-.5,-.5,-.5,.5],[1,0,.5,.5,.5,-.5],[0,-1,.5,-.5,-.5,-.5],[0,1,-.5,.5,.5,.5]];
    for(const tile of tiles){
      const y=surfaceOf(tile)*ELEVATION_HEIGHT+.08;
      for(const [dx,dy,ax,az,bx,bz] of edges){
        if(cells.has(`${tile.x+dx},${tile.y+dy}`))continue;
        const a=[(tile.x+ax)*TILE_SIZE,(tile.y+az)*TILE_SIZE],b=[(tile.x+bx)*TILE_SIZE,(tile.y+bz)*TILE_SIZE];
        const n=full?5:1,start=positions.length/3;
        for(let i=0;i<=n;i++){
          const t=i/n,angle=t*Math.PI*.5,scale=full?Math.cos(angle):1;
          const h=full?y+(apex-y)*Math.sin(angle):y+t*.12*TILE_SIZE;
          for(const pt of [a,b]){
            positions.push(full?cx+(pt[0]-cx)*scale:pt[0],h,full?cz+(pt[1]-cz)*scale:pt[1]);
            const alpha=full?(i===0?.88:i===1?.50:.28):.75;
            colors.push(.20+t*.21,.72+t*.15,1,alpha);
          }
          if(i>0){const j=start+(i-1)*2;indices.push(j,j+1,j+2);if(i<n||!full)indices.push(j+1,j+3,j+2);}
        }
        // Thin bright contact rim, part of the same mesh and material.
        if(full){
          const j=positions.length/3;
          for(const pt of [a,b]){
            const vx=pt[0]-cx,vz=pt[1]-cz,len=Math.hypot(vx,vz)||1;
            positions.push(pt[0],y+.025,pt[1],pt[0]-vx/len*.07*TILE_SIZE,y+.025,pt[1]-vz/len*.07*TILE_SIZE);
            colors.push(.78,.96,1,1,.40,.82,1,.92);
          }
          indices.push(j,j+1,j+2,j+1,j+3,j+2);
        }
      }
    }
    if(!indices.length)return null;
    const mesh=new BABYLON.Mesh("magic-field-"+field.fieldId,this.scene),data=new BABYLON.VertexData(),normals=[];
    BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    Object.assign(data,{positions,indices,normals,colors});data.applyToMesh(mesh,false);
    if(!this.magicDomeMaterial){
      this.magicDomeMaterial=this.mat("magic-field-dome-shared",new BABYLON.Color3(.74,.90,1),.66,new BABYLON.Color3(.20,.53,.78));
      this.magicDomeMaterial.disableLighting=true;this.magicDomeMaterial.backFaceCulling=false;
      this.magicDomeMaterial.disableDepthWrite=true;
      if(BABYLON.Material?.MATERIAL_ALPHABLEND!=null)this.magicDomeMaterial.transparencyMode=BABYLON.Material.MATERIAL_ALPHABLEND;
    }
    mesh.material=this.magicDomeMaterial;mesh.hasVertexAlpha=true;mesh.isPickable=false;
    mesh.metadata={castShadow:false,magicField:true,fullDome:full,cellCount:tiles.length,triangles:indices.length/3};
    return mesh;
  }
  syncMagicFieldDomes(groups){
    this.magicFieldDomes??=new Map();
    for(const [id,group] of groups){
      const f=group.field;
      const signature=JSON.stringify([f.complete===true,f.center,f.radius,group.tiles.map(t=>[t.x,t.y,surfaceOf(t)])]);
      const prior=this.magicFieldDomes.get(id);
      if(prior?.signature===signature)continue;
      prior?.mesh.dispose();this.magicFieldDomes.delete(id);
      const mesh=this.makeMagicFieldDome(group);
      if(mesh)this.magicFieldDomes.set(id,{mesh,signature});
    }
    for(const [id,entry] of this.magicFieldDomes)if(!groups.has(id)){entry.mesh.dispose();this.magicFieldDomes.delete(id);}
  }
  clearMagicFieldDomes(){
    for(const entry of this.magicFieldDomes?.values()||[])if(!entry.mesh.isDisposed?.())entry.mesh.dispose();
    this.magicFieldDomes?.clear();
  }

  clearCardEffectPulses(){
    for(const p of this.cardEffectPulses||[])if(!p.mesh.isDisposed?.())p.mesh.dispose();
    this.cardEffectPulses=[];
  }
  updateCardEffectPulses(dt){
    this.cardEffectPulses=this.cardEffectPulses.filter(p=>{
      p.age+=dt;const t=Math.min(1,p.age/(p.duration||1.2));
      if(p.waves){
        for(let i=0;i<p.waves.length;i++){
          const {phase,alpha}=p.waves[i],l=clamp((t-phase)/.46,0,1);
          p.colors[i*4+3]=Math.sin(l*Math.PI)*alpha;
        }
        p.mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,p.colors);
      }else{p.mesh.alpha=1-t;p.mesh.scaling.setAll(.65+t*1.15);}
      if(t>=1){p.mesh.dispose();return false;}return true;
    });
  }
  syncPresentationEvents(events,state,previousState=null){
    for(const event of events||[]){
      if(event?.type==="CARD_EFFECT"){
        const token="card:"+String(event.sequence??`${state?.revision}:${event.cardId}:${event.x}:${event.y}`);
        if(this.seenPresentationSequences.has(token))continue;
        this.createCardEffectPulse(event,state);this.seenPresentationSequences.add(token);
        while(this.seenPresentationSequences.size>64)this.seenPresentationSequences.delete(this.seenPresentationSequences.values().next().value);
        continue;
      }
      if(event?.type==="VOLCANIC_ERUPTION"){
        const token=`${state?.map?.id}:eruption:${event.turn}`;
        if(!this.massFlowTokens.has(token)){
          this.massFlowTokens.add(token);
          this.createVolcanicEruption(event,state);
          while(this.massFlowTokens.size>128)this.massFlowTokens.delete(this.massFlowTokens.values().next().value);
        }
        continue;
      }
      if(event?.type==="VOLCANIC_FALLOUT"){
        const token=`${state?.map?.id}:${state?.revision}:fallout:${event.sequence??0}`;
        if(!this.massFlowTokens.has(token)){
          this.createVolcanicFallout(event,state);this.massFlowTokens.add(token);
          while(this.massFlowTokens.size>128)this.massFlowTokens.delete(this.massFlowTokens.values().next().value);
        }
        continue;
      }
      if(event?.type==="MASS_FLOW"||event?.type==="MASS_FLOW_WARNING"){
        const token=`${state?.map?.id}:${state?.revision}:${event.sequence??`${event.type}:${event.x},${event.y}`}`;
        if(!this.massFlowTokens.has(token)){
          this.createMassFlow(event,state,previousState);
          this.massFlowTokens.add(token);
          while(this.massFlowTokens.size>128)this.massFlowTokens.delete(this.massFlowTokens.values().next().value);
        }
        continue;
      }
      // Shared environment spell visuals, not duplicate bespoke Babylon VFX.
      // These are authorized UNIT_ANIMATION coordinates from the established
      // single-player / PvP presentation stream; no gameplay mutations.
      if(event?.type==='UNIT_ANIMATION'&&
        (event.skillId==='avreshi_starfall'||event.skillId==='avreshi_lightning')&&
        Number.isFinite(event.targetX)&&Number.isFinite(event.targetY)&&
        (state?.units||[]).some(unit=>String(unit.id)===String(event.unitId))){
        const token=`${state?.map?.id??''}:${event.sequence}:${event.unitId}:${event.skillId}`;
        if(this.seenPresentationSequences.has(token))continue;
        this.seenPresentationSequences.add(token);
        while(this.seenPresentationSequences.size>64)
          this.seenPresentationSequences.delete(this.seenPresentationSequences.values().next().value);
        globalThis.CardTacticsDiagnostics?.push?.('AVRESHI_ENVIRONMENT_VFX',{
          skillId:event.skillId,sequence:event.sequence,
          targetX:event.targetX,targetY:event.targetY,
          casterVisible:true
        });
        if(event.skillId==='avreshi_lightning'){
          this.createLightningBurst({x:event.targetX,y:event.targetY,sequence:event.sequence,
            skillId:event.skillId},state);
        }else{
          const card=globalThis.CardDatabase?.get?.('starfall_card');
          const presentation=card?.effect?.presentation;
          const druidSkill=globalThis.SkillDatabase?.get?.('avreshi_starfall');
          // Every visual duration is inherited from the existing Starfall card,
          // not hard-coded a second time. Missing definitions fail closed.
          if(presentation?.type==='METEOR_STRIKE'&&druidSkill){
            this.createMeteorStrike({x:event.targetX,y:event.targetY,sequence:event.sequence,
              fallDuration:presentation.fallDuration,impactDuration:presentation.impactDuration,
              innerRadius:Math.max(0,Number(druidSkill.radius||0)),
              shockwaveRadius:Math.max(0,Number(druidSkill.radius||0))+
                Math.max(0,Number(card?.effect?.shockwave?.outerRadius||0)),lunar:true},state);
          }
        }
        continue;
      }
      if(event?.type==="LIGHTNING_STRIKE"){const token=String(event.sequence??`${state?.revision||0}:${event.x}:${event.y}:${event.unitId||event.unit?.id||""}`);if(token===this.lastLightningToken)continue;this.lastLightningToken=token;this.createLightningBurst(event,state);continue;}
      if(event?.type==="METEOR_STRIKE"){const token=String(event.sequence??`${state?.revision||0}:${event.x}:${event.y}`);if(this.seenPresentationSequences.has(token))continue;this.seenPresentationSequences.add(token);while(this.seenPresentationSequences.size>64)this.seenPresentationSequences.delete(this.seenPresentationSequences.values().next().value);this.createMeteorStrike(event,state);}
    }
  }

  updateLightning(dt){
    let screenFlash=0;const keep=[];
    for(const burst of this.lightningBursts){
      burst.age+=dt;const p=clamp(burst.age/burst.duration,0,1);
      let boltAlpha=(1-p)*.18;
      for(const flash of burst.flashes||[]){
        if(burst.age<flash.start||burst.age>flash.end)continue;
        const local=(burst.age-flash.start)/Math.max(.001,flash.end-flash.start),pulse=Math.sin(Math.PI*clamp(local,0,1));
        screenFlash=Math.max(screenFlash,Number(flash.power||0)*(.50+.50*pulse));
        boltAlpha=Math.max(boltAlpha,Number(flash.alpha||1)*(.58+.42*pulse));
      }
      for(const mesh of burst.meshes){
        if(mesh===burst.impact||mesh===burst.impact?.metadata?.fan)continue;
        const visible=burst.spell?Math.max(boltAlpha,(1-p)*.68):boltAlpha;
        mesh.alpha=clamp(visible,0,1);mesh.visibility=clamp(visible,0,1);
      }
      if(burst.impact){
        const ring=burst.impact,impact=clamp((p-.17)/.25,0,1);
        ring.scaling.setAll(.40+impact*2.35);
        ring.visibility=impact*(1-clamp((p-.76)/.24,0,1))*.93;
        const fan=ring.metadata.fan;fan.visibility=ring.visibility*.80;fan.alpha=ring.visibility;
      }
      if(p>=1){for(const mesh of burst.meshes)mesh.dispose();}else keep.push(burst);
    }
    this.lightningBursts=keep;
    this.lightningFlash.intensity=screenFlash;
  }

  updateWeatherFrame(dt){
    this.updateRainImpacts(dt);this.updateLightning(dt);this.updateMeteor(dt);this.updateCardEffectPulses(dt);
    const target=this.scene.activeCamera?.getTarget?.(),cameraKey=target?`${Math.round(target.x)},${Math.round(target.z)}`:"";
    // The camera only changes atmospheric glow sorting. Fixed lights and
    // actual lit cells must never blink when the camera moves.
    if(this.lastState&&cameraKey!==this.fireCameraKey){this.fireCameraKey=cameraKey;this.syncFireGlows(this.lastState);}

    for(const light of this.fireLights)if(light.isEnabled()){const phase=Number(light.metadata?.phase||0),flicker=light.metadata?.steady?1:.90+.12*Math.sin(this.weatherTime*8.7+phase)+.035*Math.sin(this.weatherTime*17.3+phase*.6);light.intensity=Number(light.metadata?.baseIntensity||1)*flicker;light.range=Number(light.metadata?.baseRange||light.range)*(light.metadata?.steady?1:.97+.045*Math.sin(this.weatherTime*5.1+phase));}
  }

  // Persistent sites and equipped light-emitting items use the same physical
  // lighting pipeline. Fire groups share a light per connected cluster, while
  // every burning cell independently tints its exact 3x3 ground footprint.
  // No camera-distance ranking, four-light pool, or character-specific branch.
  syncFireLights(state){
    const lights=state?.presentation?.environment?.lightSources||[];
    const structures=lights.filter(source=>source.source==="CORE_LIGHT"||source.source==="CAPTURE_LIGHT");
    // EquipmentDatabase already supplies radius, colour and intensity via the
    // battle snapshot. Keep an equipped item's light attached to its unit and
    // steady across frames, rather than discarding it with the unit-tile glow.
    const equipment=lights.filter(source=>source.source==="EQUIPMENT_LIGHT"&&source.visible!==false&&Number(source.radius||0)>0)
      .map(source=>({...source,steady:true}));
    const priorFireClusters=this.fireClusterMembership;
    const nextFireClusters=new Map();
    const fireGroups=this.groupedEffectTiles(state,["BURNING","FIRE_TORNADO"],
      {diagonal:true,surfaceTolerance:.30});
    const fireCells=fireGroups.map(group=>new Set(group.map(tile=>`${tile.x},${tile.y}`)));
    // Match groups globally by actual overlapping burning cells, not iteration
    // index. Unrelated fires appearing earlier in map order must not dispose
    // existing lights or cause a one-frame lighting/shader identity jump.
    const overlaps=[];
    for(let index=0;index<fireGroups.length;index++)
      for(const [id,previous] of priorFireClusters){
        let count=0;
        for(const cell of fireCells[index])if(previous.has(cell))count++;
        if(count)overlaps.push({index,id,count});
      }
    overlaps.sort((a,b)=>b.count-a.count||a.index-b.index||a.id.localeCompare(b.id));
    const assigned=new Map(),taken=new Set();
    for(const match of overlaps){
      if(assigned.has(match.index)||taken.has(match.id))continue;
      assigned.set(match.index,match.id);taken.add(match.id);
    }
    const fires=fireGroups.map((group,index)=>{
        const identity=assigned.get(index)??`fire-${++this.nextFireClusterId}`;
        nextFireClusters.set(identity,fireCells[index]);
        const x=group.reduce((sum,tile)=>sum+Number(tile.x),0)/group.length;
        const y=group.reduce((sum,tile)=>sum+Number(tile.y),0)/group.length;
        const radius=Math.max(1.5,...group.map(tile=>Math.hypot(tile.x-x,tile.y-y)+1.35));
        const vertical=group.reduce((sum,tile)=>sum+surfaceOf(tile)*ELEVATION_HEIGHT,0)/group.length;
        return {x,y,radius,source:"FIRE_CLUSTER",sourceId:identity,intensity:Math.min(1.4,.72+group.length*.09),
          color:[1,.39,.10],vertical,steady:false};
      });
    this.fireClusterMembership=nextFireClusters;
    const sources=[...structures,...equipment,...fires];
    const byKey=new Map((state?.map?.tiles||[]).map(tile=>[`${tile.x},${tile.y}`,tile]));
    const active=new Set();
    for(const source of sources){
      const identity=`${source.source}:${source.unitId?`${source.unitId}:`:""}${source.sourceId??`${source.x},${source.y}`}`;
      active.add(identity);
      let light=this.physicalLightsById.get(identity);
      if(!light){
        light=new BABYLON.PointLight(`environment-light-${identity}`,BABYLON.Vector3.Zero(),this.scene);
        this.physicalLightsById.set(identity,light);
      }
      const tile=byKey.get(`${source.x},${source.y}`),tint=lightColor(source.color);
      light.diffuse.set(Number(tint[0]),Number(tint[1]),Number(tint[2]));
      light.specular.set(Number(tint[0])*.14,Number(tint[1])*.14,Number(tint[2])*.14);
      light.position.set(source.x*TILE_SIZE,Number(source.vertical??(surfaceOf(tile||{})*ELEVATION_HEIGHT))+1.1,source.y*TILE_SIZE);
      const baseRange=Math.max(1,Number(source.radius||1))*TILE_SIZE*1.28;
      light.range=baseRange;
      light.metadata={source:source.source,sourceId:source.sourceId,
        baseIntensity:(state?.presentation?.environment?.timeOfDay==="NIGHT"?1.55:1.18)*Math.max(0,Number(source.intensity??1)),
        baseRange,phase:source.x*.7+source.y,steady:source.steady===true};
      light.intensity=light.metadata.baseIntensity;
      // Activation is decided after the spatial receivers have been resolved.
      // Babylon treats includedOnlyMeshes=[] as UNRESTRICTED, not as "none".
    }
    for(const [identity,light] of this.physicalLightsById){
      if(active.has(identity))continue;
      light.setEnabled(false);
      light.dispose();
      this.physicalLightsById.delete(identity);
    }
    this.fireLights=[...this.physicalLightsById.values()];
    this.syncSpatialLightMembership();

  }

  // Spatial ownership resolves Babylon's per-mesh light budget without
  // arbitrarily discarding entire capture sites when new lights are added.
  // This is presentation-only: terrain tint is the existing per-cell light field.
  // One lighting authority for all 3D receivers, including vertical rock.
  // Keep each material's authored shader capacity; a wildfire may create more
  // sources, but can never increase shader uniform/UBO declarations.
  syncSpatialLightMembership(){
    const lights=this.fireLights;
    const localSet=new Set(lights);
    const sharedLights=this.scene.lights.filter(light=>!localSet.has(light)&&
      !light.isDisposed?.()&&light.isEnabled?.()!==false);
    const memberships=new Map(lights.map(light=>[light,[]]));
    const staticSourceLightBindings=new Map(),cascadeSourceLightBindings=new Map();
    const records={cliffSourcesAvailable:0,cliffSourcesAssigned:0,
      receivers:0,limitedReceivers:0,sharedLightSlots:sharedLights.length,
      eligiblePairs:0,candidatePairs:0,lightImpactEvaluations:0,
      cliffRegionEvaluations:0};
    const footprintHits=(footprint,mesh)=>{
      if(!footprint)return true;
      const bb=mesh.getBoundingInfo?.()?.boundingBox;
      const a=bb?.minimumWorld,b=bb?.maximumWorld;
      if(!a||!b)return false;
      const x0=Math.ceil(a.x/TILE_SIZE-.5),x1=Math.floor(b.x/TILE_SIZE+.5);
      const y0=Math.ceil(a.z/TILE_SIZE-.5),y1=Math.floor(b.z/TILE_SIZE+.5);
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)
        if(footprint.has(`${x},${y}`))return true;
      return false;
    };
    // A cheap, exact broad phase uses the existing Babylon bounding spheres.
    // Rejected lights cannot intersect the receiver; no guessed light radius,
    // no separate long-lived scene index and no shader policy changes.
    const impacts=(mesh,light,center,radius)=>{
      const footprint=light.metadata?.footprintCells;
      const p=light.position,range=Number(light.range||0);
      const limit=range+radius;
      if(!(range>0)||Math.abs(p.x-center.x)>limit||Math.abs(p.z-center.z)>limit)
        return null;
      records.candidatePairs++;
      const regions=mesh.metadata?.cliffLightRegions;
      if(Array.isArray(regions)){
        let best=0;
        for(const region of regions){
          const localLimit=range+region.radius;
          if(Math.abs(p.x-region.x)>localLimit||Math.abs(p.z-region.z)>localLimit)
            continue;
          records.cliffRegionEvaluations++;
          const front=(p.x-region.x)*region.outwardX+(p.z-region.z)*region.outwardZ;
          if(front<=0)continue;
          if(footprint&&!footprint.has(`${region.tileX},${region.tileY}`)&&
            !footprint.has(`${region.neighborX},${region.neighborY}`))continue;
          const separation=Math.max(0,Math.hypot(p.x-region.x,p.y-region.y,p.z-region.z)-region.radius);
          if(separation>=range)continue;
          best=Math.max(best,1-separation/range);
        }
        return best*Number(light.metadata?.baseIntensity??light.intensity??0);
      }
      if(!footprintHits(footprint,mesh))return 0;
      const distance=Math.max(0,Math.hypot(center.x-p.x,center.y-p.y,center.z-p.z)-radius);
      return distance<range?(1-distance/range)*Number(light.metadata?.baseIntensity??light.intensity??0):0;
    };
    for(const mesh of this.scene.meshes||[]){
      const staticSource=mesh.metadata?.staticBatchSource===true,cascadeSource=mesh.metadata?.cascadeBatchSource===true;
      if(mesh.isDisposed?.()||(!staticSource&&!cascadeSource&&mesh.isVisible===false)||mesh.isEnabled?.()===false||
        mesh.material?.disableLighting===true||mesh.metadata?.kind==="environment-light-field"||
        mesh.name==="terrain-surface"||!mesh.material)continue;
      if(mesh.metadata?.kind==="map-object-static-batch"||mesh.metadata?.kind==="water-cascade-batch"||mesh.metadata?.kind==="water-cascade-foam-batch"){
        const ids=new Set(mesh.metadata.localLightNames||[]);
        for(const light of lights)if(ids.has(light.name))memberships.get(light).push(mesh);
        records.receivers++;continue;
      }
      mesh.computeWorldMatrix?.(false);
      const bounds=mesh.getBoundingInfo?.()?.boundingSphere;
      const center=bounds?.centerWorld||mesh.getAbsolutePosition?.()||mesh.position;
      if(!center)continue;
      const radius=Math.max(0,Number(bounds?.radiusWorld||0));
      const authoredSlots=Number(mesh.material.maxSimultaneousLights);
      const capacity=Math.max(0,getSceneLightShaderCapacity(this.scene,authoredSlots)-sharedLights.length);
      const ranked=[];
      records.eligiblePairs+=lights.length;
      for(const light of lights){
        const strength=impacts(mesh,light,center,radius);
        if(strength==null)continue;
        records.lightImpactEvaluations++;
        if(strength>0)ranked.push({light,strength});
      }
      if(mesh.name==="terrain-cliffs")records.cliffSourcesAvailable=ranked.length;
      if(ranked.length>capacity)records.limitedReceivers++;
      ranked.sort((a,b)=>b.strength-a.strength||a.light.name.localeCompare(b.light.name));
      const selected=ranked.slice(0,capacity);
      if(staticSource||cascadeSource){
        const names=selected.map(entry=>entry.light.name).sort();
        if(staticSource)staticSourceLightBindings.set(mesh.uniqueId,names);
        if(cascadeSource)cascadeSourceLightBindings.set(mesh.uniqueId,names);
        if(mesh.isVisible===false)continue;
      }
      for(const entry of selected)memberships.get(entry.light).push(mesh);
      if(mesh.name==="terrain-cliffs")records.cliffSourcesAssigned=Math.min(capacity,ranked.length);
      records.receivers++;
    }
    for(const light of lights){
      const owners=memberships.get(light)||[];
      if(!owners.length){
        if(light.isEnabled())light.setEnabled(false);
        if(light.includedOnlyMeshes?.length)light.includedOnlyMeshes=[];
        continue;
      }
      const previous=light.includedOnlyMeshes||[];
      if(previous.length!==owners.length||previous.some((mesh,i)=>mesh!==owners[i]))
        light.includedOnlyMeshes=owners;
      if(!light.isEnabled())light.setEnabled(true);
    }
    this.staticSourceLightBindings=staticSourceLightBindings;
    this.cascadeSourceLightBindings=cascadeSourceLightBindings;
    this.lightMembershipDiagnostics=records;
  }

  makeLightFieldMaterial(){
    const material=new BABYLON.StandardMaterial("environment-cell-light-field",this.scene);
    material.diffuseColor=BABYLON.Color3.White();
    material.emissiveColor=BABYLON.Color3.White();
    material.specularColor=BABYLON.Color3.Black();
    material.disableLighting=true;
    material.alphaMode=BABYLON.Engine.ALPHA_ADD;
    material.transparencyMode=BABYLON.Material.MATERIAL_ALPHABLEND;
    material.disableDepthWrite=true;
    material.backFaceCulling=false;
    material.fogEnabled=true;
    return material;
  }

  // Aggregate the authoritative light sources into exact illuminated grid cells.
  // FIRE_3X3 = source + eight neighbors; buildings = the actual deployment
  // area; character readability = its *own* occupied tile only. The field is
  // one drawable mesh independent of map light counts, with no second terrain
  // renderer, simulated environmental state or per-unit physical GPU lights.
  litCellColors(state){
    const map=new Map(),night=state?.presentation?.environment?.timeOfDay==="NIGHT";
    const daylightFactor=night?1:.32;
    const stamp=(x,y,color,energy)=>{
      if(!Number.isInteger(Number(x))||!Number.isInteger(Number(y)))return;
      const key=`${x},${y}`,existing=map.get(key)||[0,0,0];
      for(let i=0;i<3;i++)existing[i]=Math.min(1.65,existing[i]+Math.max(0,Number(color?.[i]??1))*energy*daylightFactor);
      map.set(key,existing);
    };
    const publishedLights=state?.presentation?.environment?.lightSources||[];
    for(const source of publishedLights){
      if(source.visible===false)continue;
      const color=lightColor(source.color,[1,.46,.14]);
      const intensity=Math.max(0,Math.min(3,Number(source.intensity??1)));
      if(source.footprint==="FIRE_3X3"||source.source==="BURNING"||source.source==="FIRE_TORNADO"){
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)
          stamp(source.x+dx,source.y+dy,color,intensity*(dx===0&&dy===0?.55:.39));
      }else if(Array.isArray(source.cells)&&source.cells.length){
        const power=source.source==="UNIT_TILE_LIGHT"?.63:.34;
        for(const cell of source.cells)stamp(cell.x,cell.y,color,intensity*power);
      }else{
        const r=Math.max(0,Math.floor(Number(source.radius||0)));
        for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
          const d=Math.hypot(dx,dy);if(d>r)continue;
          stamp(source.x+dx,source.y+dy,color,intensity*.28*(1-d/Math.max(1,r+1)));
        }
      }
    }
    // The liquid mesh already emits at the source. Stamp only the spill
    // onto the surrounding solid terrain via this existing additive batch.
    for(const tile of state?.map?.tiles||[]){
      const heat=Number(tile.volcanicRadiance||0);
      if(heat>0&&!Number(tile.lavaDepth||0))stamp(tile.x,tile.y,[1,.40,.13],heat*.52);
    }
    // Forest Language reveals actual cells via TacticalEngine. At night make
    // those already-observed cells as readable as an allied unit's own tile,
    // using this existing surface-only radiance field. This does not create
    // PointLights, reveal unreached tiles, or change enemy/gameplay sight.
    if(night){
      const alliedTileLight=publishedLights.find(source=>
        source.source==="UNIT_TILE_LIGHT"&&Number(source.intensity)>.5);
      if(alliedTileLight){
        const tint=lightColor(alliedTileLight.color,[.57,.78,1]);
        const energy=Number(alliedTileLight.intensity)*.63;
        for(const tile of state?.map?.tiles||[]){
          if(tile.plantObserved!==true||tile.atmosphericVisible!==true)continue;
          const key=`${tile.x},${tile.y}`,current=map.get(key)||[0,0,0];
          for(let i=0;i<3;i++)current[i]=Math.max(current[i],tint[i]*energy);
          map.set(key,current);
        }
      }
    }
    return map;
  }

  // Sample the actual published ground vertex, then the existing water/snow/ice
  // render surfaces. This remains one colour field, not additional PointLights.
  // Illumination must not be buried below ice, floodwater or snow.
  lightFieldVertexY(tile,byKey,x,y,z){
    if(!tile)return y+.026;
    const sample={height:y/ELEVATION_HEIGHT,x,z,ox:clamp(x/TILE_SIZE-tile.x,-.5,.5),oz:clamp(z/TILE_SIZE-tile.y,-.5,.5)};
    let top=y;
    const water=this.surfaceResolver.waterSurfaceOf(tile);
    if(water!=null)top=Math.max(top,Number(water)*ELEVATION_HEIGHT);
    for(const type of ["SNOW"]){
      if(this.surfaceLayerAmount(type,tile)<=SURFACE_EPSILON)continue;
      const amount=this.layerAmountAt(type,tile,byKey,sample.ox,sample.oz);
      if(amount>SURFACE_EPSILON&&this.vertexLayerAlpha(type,tile,sample,amount)>0)
        top=Math.max(top,this.layerVertexY(type,tile,sample));
    }
    return top+.055;
  }

  syncLightField(state){
    const terrain=this.scene.getMeshByName("terrain-surface"),cells=this.litCellColors(state);
    const byKey=new Map((state?.map?.tiles||[]).map(tile=>[`${tile.x},${tile.y}`,tile]));
    const stamp=[...cells].sort((a,b)=>a[0].localeCompare(b[0]))
      .map(([key,values])=>{
        const tile=byKey.get(key);
        // Visible surface height changes independently of the lighting source.
        const layers=tile?[tile.waterSurfaceZ??"n",snowDepth(tile),iceThickness(tile)].map(v=>String(v)).join(":"):"";
        return`${key}:${values.map(n=>n.toFixed(3)).join(",")}:${layers}`;
      }).join("|");
    const revision=this.surfaceResolver.renderedSurfaceGeometryRevision;
    if(terrain===this.lightFieldTerrain&&revision===this.lightFieldTerrainRevision&&stamp===this.lightFieldSignature)return;
    const publish=mesh=>{
      const previous=this.lightFieldMesh;
      this.lightFieldMesh=mesh;this.lightFieldTerrain=terrain;
      this.lightFieldTerrainRevision=revision;this.lightFieldSignature=stamp;this.lightFieldCells=cells.size;
      previous?.dispose();
    };
    if(!terrain||!cells.size){publish(null);return;}
    const sourceVertices=terrain.getVerticesData(BABYLON.VertexBuffer.PositionKind)||[];
    const sourceIndices=terrain.getIndices()||[];
    const positions=[],colors=[],indices=[],shades=new Map();
    for(let i=0;i+2<sourceIndices.length;i+=3){
      const a=sourceIndices[i]*3,b=sourceIndices[i+1]*3,c=sourceIndices[i+2]*3;
      const cx=(sourceVertices[a]+sourceVertices[b]+sourceVertices[c])/3;
      const cz=(sourceVertices[a+2]+sourceVertices[b+2]+sourceVertices[c+2])/3;
      const key=`${Math.round(cx/TILE_SIZE)},${Math.round(cz/TILE_SIZE)}`;
      const lit=cells.get(key),tile=byKey.get(key);
      if(!lit||!tile)continue;
      let shade=shades.get(key);
      if(!shade){
        // Vertex RGB stores source color; alpha stores brightness once. Every
        // triangle on this cell shares the exact same values.
        const peak=Math.max(0,...lit);
        const tint=peak>1e-8?lit.map(channel=>Math.min(1,channel/peak)):[0,0,0];
        shade=[tint[0],tint[1],tint[2],Math.min(1,peak)];shades.set(key,shade);
      }
      const base=positions.length/3;
      for(let j=i;j<i+3;j++){
        const offset=sourceIndices[j]*3,x=sourceVertices[offset],y=sourceVertices[offset+1],z=sourceVertices[offset+2];
        positions.push(x,this.lightFieldVertexY(tile,byKey,x,y,z),z);
        colors.push(shade[0],shade[1],shade[2],shade[3]);
      }
      indices.push(base,base+1,base+2);
    }
    if(!indices.length){publish(null);return;}
    const mesh=new BABYLON.Mesh("environment-cell-light-field",this.scene);
    try{
      const data=new BABYLON.VertexData();data.positions=positions;data.colors=colors;data.indices=indices;
      data.applyToMesh(mesh,false);
      mesh.useVertexColors=true;mesh.hasVertexAlpha=true;
      // Keep radiance above water/ice and below haze and tactical markers.
      mesh.alphaIndex=SURFACE_RENDER_ORDER.RADIANCE;
      mesh.material=this.lightFieldMaterial;
      mesh.isPickable=false;mesh.receiveShadows=false;
      mesh.metadata={kind:"environment-light-field",castShadow:false,mergedMesh:true,litCells:cells.size,
        exposedSurfaceAligned:true,boundedFireFootprint:"3x3",structureFootprint:"DEPLOYMENT_AREA",unitFootprint:"OWN_TILE"};
    }catch(error){mesh.dispose();throw error;}
    // Keep the last valid field on upload errors. Do not mark the failed
    // revision applied; the next official terrain publication may retry it.
    publish(mesh);
  }

  makeFireGlowMaterial(color=[1,125/255,30/255]){
    const tint=lightColor(color),size=64,pixels=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2)),i=(y*size+x)*4;
      pixels[i]=Math.round(tint[0]*255);pixels[i+1]=Math.round(tint[1]*255);pixels[i+2]=Math.round(tint[2]*255);
      pixels[i+3]=Math.round(255*Math.pow(Math.max(0,1-r),2.2));
    }
    const texture=BABYLON.RawTexture.CreateRGBATexture(pixels,size,size,this.scene,false,false,BABYLON.Texture.BILINEAR_SAMPLINGMODE);
    texture.hasAlpha=true;
    const material=new BABYLON.StandardMaterial(`environment-source-glow-${tint.map(n=>Math.round(n*255)).join("-")}`,this.scene);
    material.diffuseTexture=texture;material.useAlphaFromDiffuseTexture=true;
    material.emissiveColor=BABYLON.Color3.White();material.disableLighting=true;
    material.alphaMode=BABYLON.Engine.ALPHA_ADD;material.disableDepthWrite=true;
    material.backFaceCulling=false;material.fogEnabled=false;
    return material;
  }

  syncFireGlows(state){
    const environment=state?.presentation?.environment||{},weather=environment.weather;
    const night=environment.timeOfDay==="NIGHT",mist=weather==="FOG"?1:weather==="BLIZZARD"?.7:0;
    const alive=new Set(),byKey=new Map((state?.map?.tiles||[]).map(tile=>[`${tile.x},${tile.y}`,tile]));
    const focus=this.scene.activeCamera?.getTarget?.()||{x:0,z:0};
    const isStructure=source=>source.source==="CORE_LIGHT"||source.source==="CAPTURE_LIGHT";
    // Cores and captured sites are PUBLIC, permanent world lights, not enemy
    // units. A distant team's zero tactical lightTransmission must never
    // delete their Babylon glow or make the red Core go dark before deployment.
    const candidates=(environment.lightSources||[]).filter(source=>
      source.visible!==false&&(isStructure(source)||Number(source.transmission||0)>0));
    // Persistent structures must never be evicted by dozens of fire clusters.
    const structures=candidates.filter(isStructure),others=candidates.filter(source=>!isStructure(source))
      .sort((a,b)=>Math.hypot(a.x*TILE_SIZE-focus.x,a.y*TILE_SIZE-focus.z)-Math.hypot(b.x*TILE_SIZE-focus.x,b.y*TILE_SIZE-focus.z))
      .slice(0,Math.max(0,48-structures.length));
    for(const source of [...structures,...others]){
      const structure=isStructure(source),tile=byKey.get(`${source.x},${source.y}`),smoky=tile?.effects?.includes("SMOKE");
      if(!structure&&!mist&&!smoky)continue;
      const key=`${source.source}:${source.sourceId??`${source.x},${source.y}`}`;alive.add(key);
      let mesh=this.fireGlows.get(key);
      if(!mesh){
        mesh=BABYLON.MeshBuilder.CreatePlane(`fire-glow-${key}`,{size:1},this.scene);
        mesh.billboardMode=BABYLON.Mesh.BILLBOARDMODE_ALL;mesh.isPickable=false;
        // Permanent crystal glow is composed after weather haze; real smoke
        // still controls optical transmission before this material is drawn.
        if(structure)mesh.alphaIndex=SURFACE_RENDER_ORDER.SOURCE_GLOW;
        mesh.metadata={kind:"environment-source-glow",source:source.source,castShadow:false};
        this.fireGlows.set(key,mesh);
      }
      if(structure){
        const tint=lightColor(source.color),tone=tint.map(n=>Math.round(n*255)).join("-");
        if(!this.structureGlowMaterials.has(tone))this.structureGlowMaterials.set(tone,this.makeFireGlowMaterial(tint));
        mesh.material=this.structureGlowMaterials.get(tone);
      }else{
        this.fireGlowMaterial??=this.makeFireGlowMaterial();
        mesh.material=this.fireGlowMaterial;
      }
      // Core geometry itself is centred .825 above its published support.
      mesh.position.set(source.x*TILE_SIZE,surfaceOf(tile||{})*ELEVATION_HEIGHT+(structure?.85:.8),source.y*TILE_SIZE);
      mesh.scaling.setAll(structure?Math.min(3.4,1.65+Number(source.radius||1)*.13)
        :(1.6+mist*1.7)*Math.max(1,Number(source.radius||1)/2));
      // Physical structure glow is public information and uses the original
      // day/night profile. Other sources still obey real optical transmission.
      const transmission=structure?1:Number(source.transmission||0);
      mesh.visibility=structure?Math.min(night?.62:.28,.16+transmission*(night?.46:.13))
        :Math.min(.7,transmission*(.45+mist*.25));
    }
    for(const [key,mesh] of this.fireGlows)if(!alive.has(key)){mesh.dispose();this.fireGlows.delete(key);}
  }

  syncFriendlyVisibility(state){
    const friendly=(state?.units||[]).filter(unit=>unit?.friendlyToViewer),friendlyMaterialNames=new Set(friendly.map(unit=>`unit-billboard-mat-${unit.id}`));
    const signature=`${(this.scene.materials||[]).length}|${friendly.map(unit=>unit.id).sort().join(",")}`;
    if(signature===this.friendlyMaterialSignature)return;this.friendlyMaterialSignature=signature;
    for(const material of this.scene.materials||[]){
      if(material?.name==="player"||material?.name==="unit-facing"||material?.name==="unit-submerged"||material?.name==="unit-airborne"){material.fogEnabled=false;continue;}
      if(String(material?.name||"").startsWith("unit-billboard-mat-"))material.fogEnabled=!friendlyMaterialNames.has(material.name);
    }
  }

  mat(name,color,alpha=1,emissive=null){
    const material=new BABYLON.StandardMaterial(name,this.scene);
    material.diffuseColor=color;material.alpha=alpha;material.specularColor=BABYLON.Color3.Black();
    if(emissive)material.emissiveColor=emissive;return material;
  }

  makeVisibilityHazeMaterial(){
    const material=new BABYLON.StandardMaterial("weather-visibility-haze",this.scene);
    material.diffuseColor=BABYLON.Color3.White();
    material.emissiveColor=BABYLON.Color3.White();
    material.specularColor=BABYLON.Color3.Black();
    material.disableLighting=true;
    material.backFaceCulling=false;
    material.fogEnabled=false;
    material.needDepthPrePass=false;
    material.disableDepthWrite=true;
    if(BABYLON.Material?.MATERIAL_ALPHABLEND!=null)material.transparencyMode=BABYLON.Material.MATERIAL_ALPHABLEND;
    return material;
  }

  surfaceMat(name,color,alpha=1,emissive=null){
    const material=this.mat(name,color,alpha,emissive);
    material.backFaceCulling=false;
    material.needDepthPrePass=false;
    if(BABYLON.Material?.MATERIAL_ALPHABLEND!=null)material.transparencyMode=BABYLON.Material.MATERIAL_ALPHABLEND;
    return material;
  }

  root(name){return new BABYLON.TransformNode(name,this.scene);}
  addMesh(root,mesh,material){mesh.parent=root;mesh.material=material;mesh.isPickable=false;return mesh;}

  create(type,key,tile){
    const root=this.root(`environment-${key}`);
    if(type==="BURNING"||type==="VOLCANIC_JET"){
      const vent=type==="VOLCANIC_JET";
      const flames=[],offsets=[[-.18,.02,-.08],[.15,.03,.12],[.02,.04,-.18],[-.03,.02,.18]];
      for(let i=0;i<offsets.length;i++){
        const height=(.46+(i%3)*.16)*(vent?2.8:1),flame=this.addMesh(root,BABYLON.MeshBuilder.CreateCylinder(`burn-${key}-${i}`,{height,diameterTop:.015,diameterBottom:(.24+(i%2)*.08)*(vent?1.6:1),tessellation:6},this.scene),i===1?this.materials.meteorHot:this.materials.fire);
        flame.position.set(offsets[i][0],height*.48+offsets[i][1],offsets[i][2]);
        flame.rotation.z=(i-1.5)*.055;flame.metadata={baseY:flame.position.y,baseTilt:flame.rotation.z,scaleX:1,scaleY:1,scaleZ:1,phase:hash01(`${key}:flame:${i}`)*Math.PI*2,speed:7.2+i*.9,baseVisibility:i===1?.94:.80};flames.push(flame);
      }
      this.animated.set(key,{node:root,spin:false,fire:true,flames,phase:hash01(key)*Math.PI*2});
    }else if(type==="ELECTRIFIED"){
      const phase=hash01(`electric:${key}`)*Math.PI*2;
      for(let i=0;i<3;i++){
        const a=phase+i*2.08,r=.12+i*.055,points=[new BABYLON.Vector3(Math.cos(a)*r,.10,Math.sin(a)*r),new BABYLON.Vector3(Math.cos(a+.52)*(r+.13),.14+(i%2)*.035,Math.sin(a+.52)*(r+.13)),new BABYLON.Vector3(Math.cos(a+.94)*(r+.25),.095,Math.sin(a+.94)*(r+.25))];
        const arc=BABYLON.MeshBuilder.CreateLines(`electric-arc-${key}-${i}`,{points},this.scene);arc.parent=root;arc.color=i===0?new BABYLON.Color3(.72,.91,1):new BABYLON.Color3(.38,.72,1);arc.alpha=.48+i*.12;arc.isPickable=false;
      }
      this.animated.set(key,{node:root,speed:0,spin:false,electricArc:true,phase});
    }else if(type==="BOILING"){
      const ring=this.addMesh(root,BABYLON.MeshBuilder.CreateTorus(`boiling-${key}`,{diameter:.8,thickness:.05,tessellation:18},this.scene),this.materials.boiling);ring.position.y=.08;this.animated.set(key,{node:root,speed:1.7});
    }else if(type==="FRAGMENTS"){
      for(let i=0;i<4;i++){const chip=this.addMesh(root,BABYLON.MeshBuilder.CreatePolyhedron(`fragment-${key}-${i}`,{type:2,size:.12},this.scene),this.materials.fragments),a=i*Math.PI/2+.35;chip.position.set(Math.cos(a)*.34,.10+(i%2)*.12,Math.sin(a)*.34);}
    }else{root.dispose();return null;}
    root.metadata={...(root.metadata||{}),effectType:type,tileX:tile.x,tileY:tile.y};return root;
  }

  desiredNodeTypes(tile){
    return new Set([...(tile.effects||[])].filter(type=>{
      const value=String(type);
      return !(value==="BOILING"&&Number(tile.lavaDepth)>0)&&!SURFACE_TYPES.has(value)&&value!=="TORNADO"&&value!=="FIRE_TORNADO"&&value!=="WHIRLPOOL"&&value!=="SMOKE"&&value!=="SKILL_SMOKE"&&value!=="WATER_INK"&&value!=="STEAM"&&value!=="SULFUR_GAS";
    }));
  }

  effectDetail(tile,type){
    const wanted=String(type||"");
    return(tile?.effectDetails||[]).find(effect=>String(effect?.type||"")===wanted)||null;
  }

  groupedEffectTiles(state,types,{diagonal=false,surfaceTolerance=Infinity}={}){
    const wanted=new Set((types||[]).map(String)),tiles=(state?.map?.tiles||[]).filter(tile=>(tile.effects||[]).some(type=>wanted.has(String(type))));
    const byKey=new Map(tiles.map(tile=>[`${tile.x},${tile.y}`,tile])),seen=new Set(),groups=[];
    const dirs=diagonal?[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]:[[1,0],[-1,0],[0,1],[0,-1]];
    for(const tile of tiles){const start=`${tile.x},${tile.y}`;if(seen.has(start))continue;const group=[],queue=[tile];seen.add(start);while(queue.length){const current=queue.shift();group.push(current);for(const[dx,dy]of dirs){const k=`${Number(current.x)+dx},${Number(current.y)+dy}`,next=byKey.get(k);if(!next||seen.has(k)||Math.abs(surfaceOf(current)-surfaceOf(next))>Number(surfaceTolerance))continue;seen.add(k);queue.push(next);}}groups.push(group);}
    return groups;
  }

  gasTiles(state){
    const records=[];
    for(const tile of state?.map?.tiles||[]){
      if(tile.fogged)continue;
      const effects=tile.effects||[];
      const skill=effects.includes("SKILL_SMOKE")||this.effectDetail(tile,"SMOKE")?.source==="SKILL_SMOKE";
      const smoke=this.effectDetail(tile,"SMOKE");
      if(effects.includes("SMOKE")||skill)records.push({tile,
        type:smoke?.source==="VOLCANIC_ASH"?"VOLCANIC_ASH":"SMOKE",
        intensity:Math.max(skill ? .8 : 0,clamp(smoke?.intensity??.8,0,2.5))});
      if(effects.includes("STEAM"))records.push({tile,type:"STEAM",intensity:1});
      if(effects.includes("SULFUR_GAS"))records.push({tile,type:"SULFUR_GAS",intensity:clamp(this.effectDetail(tile,"SULFUR_GAS")?.intensity??1,0,2.5)});
    }
    return records;
  }

  disposeSmokeClusters(){
    for(const entry of this.smokeClusters.values()){this.animated.delete(entry.key);entry.root.dispose();}
    this.smokeClusters.clear();
  }

  makeDenseSmokeFootprint(root,records,type,key){
    // One batch per gas material, built only from published cells. No particle
    // emitter spanning a bounding box: empty holes/side passages stay empty.
    const positions=[],uvs=[],indices=[],colors=[];
    const half=TILE_SIZE*.5;
    for(const {tile,intensity} of records){
      const x=tile.x*TILE_SIZE,z=tile.y*TILE_SIZE;
      const y=Math.max(surfaceOf(tile),Number(tile.elevation||0)+Number(tile.lavaDepth||0))*ELEVATION_HEIGHT;
      const heightScale=type==="SULFUR_GAS"?.62:1;
      const alpha=clamp(.32+intensity*.32,.33,.86),sight=tile.atmosphericVisible===true?.79:1;
      const quad=(points,opacity,crop)=>{
        const vertex=positions.length/3,k=crop;
        positions.push(...points);uvs.push(k,k,k,1-k,1-k,1-k,1-k,k);
        indices.push(vertex,vertex+1,vertex+2,vertex,vertex+2,vertex+3);
        for(let corner=0;corner<4;corner++)colors.push(1,1,1,opacity);
      };
      // Stacked horizontal layers remain legible from the top-down camera.
      for(const [height,opacity,crop] of [[.33,1,.18],[.84,.86,.15],[1.32,.55,.06]]){
        const level=y+height*heightScale;
        quad([x-half,level,z-half,x-half,level,z+half,x+half,level,z+half,x+half,level,z-half],alpha*opacity*sight,crop);
      }
      // Two crossed thin cloud sheets provide volume at a shallower angle.
      const bottom=y+.14,top=y+(type==="VOLCANIC_ASH"?1.95:1.7)*heightScale;
      quad([x-half,bottom,z-half,x-half,top,z-half,x+half,top,z+half,x+half,bottom,z+half],alpha*.71*sight,.045);
      quad([x-half,bottom,z+half,x-half,top,z+half,x+half,top,z-half,x+half,bottom,z-half],alpha*.71*sight,.045);
    }
    const mesh=this.addMesh(root,new BABYLON.Mesh(`${key}-low-cloud`,this.scene),this.gasHazeMaterials[type]);
    const normals=[];BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    const meshData=new BABYLON.VertexData();
    Object.assign(meshData,{positions,indices,uvs,normals,colors});meshData.applyToMesh(mesh);
    mesh.hasVertexAlpha=true;mesh.alphaIndex=SURFACE_RENDER_ORDER.OPTICAL_HAZE;
    mesh.metadata={castShadow:false,kind:"dense-smoke-footprint",coveredTiles:records.length,effectType:type};
    return mesh;
  }

  syncSmokeClusters(state){
    const records=this.gasTiles(state);
    const signature=records.map(({tile,type,intensity})=>`${type}:${tile.x},${tile.y}:${intensity.toFixed(2)}:${surfaceOf(tile).toFixed(3)}:${Number(tile.lavaDepth||0).toFixed(3)}:${tile.atmosphericVisible===true}`).join("|");
    if(signature===this.smokeClusterSignature)return;
    this.disposeSmokeClusters();this.smokeClusterSignature=signature;
    for(const type of ["SMOKE","VOLCANIC_ASH","STEAM","SULFUR_GAS"]){
      const batch=records.filter(record=>record.type===type);if(!batch.length)continue;
      const key=`gas-volume-${type}`,root=this.root(key);
      root.metadata={kind:"environment-cluster",effectType:type,tiles:batch.map(({tile})=>({x:tile.x,y:tile.y})),clusterSize:batch.length};
      const mesh=this.makeDenseSmokeFootprint(root,batch,type,key);
      const animated={node:root,spin:false,smokeCluster:true,meshes:[mesh],phase:hash01(key)*Math.PI*2};
      this.animated.set(key,animated);this.smokeClusters.set(type,{key,root,animated});
    }
  }

  fireFieldSignatureOf(state){
    return(state?.map?.tiles||[]).filter(tile=>(tile.effects||[]).includes("BURNING")).map(tile=>`${tile.x},${tile.y}:${surfaceOf(tile).toFixed(2)}`).sort().join("|");
  }

  disposeFireFields(){for(const entry of this.fireFields.values()){this.animated.delete(entry.key);entry.root?.dispose?.();}this.fireFields.clear();}

  createFireField(group,index){
    if(!group?.length)return null;const xs=group.map(tile=>Number(tile.x)),ys=group.map(tile=>Number(tile.y)),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
    const padding=TILE_SIZE*.82,width=(maxX-minX+1)*TILE_SIZE+padding*2,depth=(maxY-minY+1)*TILE_SIZE+padding*2,baseY=group.reduce((sum,tile)=>sum+surfaceOf(tile)*ELEVATION_HEIGHT,0)/group.length,key=`fire-field-${index}-${minX},${minY}-${maxX},${maxY}`;
    const root=this.root(key);root.position.set(centerX*TILE_SIZE,baseY+.018,centerY*TILE_SIZE);root.metadata={kind:"environment-cluster",effectType:"FIRE_RADIANCE",tiles:group.map(tile=>({x:tile.x,y:tile.y})),clusterSize:group.length};const fields=[];
    for(let i=0;i<2;i++){const field=this.addMesh(root,BABYLON.MeshBuilder.CreateDisc(`${key}-radiance-${i}`,{radius:.5,tessellation:36},this.scene),this.fireFieldMaterial);field.rotation.x=Math.PI/2;field.position.y=.008+i*.008;field.scaling.set(width*(i?1.16:1),depth*(i?1.16:1),1);field.visibility=i?.12:.22;field.metadata={castShadow:false,baseScaleX:field.scaling.x,baseScaleY:field.scaling.y,baseVisibility:field.visibility,phase:hash01(`${key}:${i}`)*Math.PI*2};fields.push(field);}
    const animated={node:root,spin:false,fireField:true,fields,phase:hash01(key)*Math.PI*2,speed:3.3};this.animated.set(key,animated);return{key,root,animated,tiles:group.map(tile=>({x:tile.x,y:tile.y}))};
  }

  syncFireFields(state){
    const signature=this.fireFieldSignatureOf(state);if(signature!==this.fireFieldSignature){this.disposeFireFields();this.groupedEffectTiles(state,["BURNING"],{diagonal:true,surfaceTolerance:.30}).forEach((group,index)=>{const entry=this.createFireField(group,index);if(entry)this.fireFields.set(entry.key,entry);});this.fireFieldSignature=signature;}
    const byKey=new Map((state?.map?.tiles||[]).map(tile=>[`${tile.x},${tile.y}`,tile]));for(const entry of this.fireFields.values()){const visible=(entry.tiles||[]).some(point=>!byKey.get(`${point.x},${point.y}`)?.fogged);entry.root?.setEnabled?.(visible);}
  }

  tornadoTypeAt(tile){
    const effects=new Set((tile?.effects||[]).map(String));
    if(effects.has("FIRE_TORNADO"))return"FIRE_TORNADO";
    if(effects.has("TORNADO"))return"TORNADO";
    return null;
  }

  tornadoDetailAt(tile){
    const type=this.tornadoTypeAt(tile);if(!type)return null;
    return this.effectDetail(tile,type)||null;
  }

  tornadoElementAt(tile){
    const type=this.tornadoTypeAt(tile),detail=this.tornadoDetailAt(tile);
    if(type==="FIRE_TORNADO")return"FIRE";
    const element=String(detail?.element||"AIR").toUpperCase();
    return element==="WATER"?"WATER":element==="FIRE"?"FIRE":"AIR";
  }

  tornadoSignature(state){
    return(state?.map?.tiles||[]).map(tile=>{
      const type=this.tornadoTypeAt(tile);if(!type)return null;const detail=this.tornadoDetailAt(tile);
      return`${tile.x},${tile.y}:${type}:${this.tornadoElementAt(tile)}:${Number(detail?.clusterSize||1)}:${Number(detail?.clusterStrength||1).toFixed(2)}:${Number(detail?.windStrength||7.5).toFixed(2)}:${Number(detail?.carriedLogs||0)}:${surfaceOf(tile).toFixed(3)}`;
    }).filter(Boolean).sort().join("|");
  }

  disposeTornadoClusters(){
    for(const [key,entry] of this.tornadoClusters){
      this.animated.delete(key);
      entry.light?.dispose?.();
      entry.root?.dispose?.();
    }
    this.tornadoClusters.clear();
  }

  tornadoGroups(state){
    const tiles=(state?.map?.tiles||[]).filter(tile=>this.tornadoTypeAt(tile));
    const byKey=new Map(tiles.map(tile=>[`${tile.x},${tile.y}`,tile])),seen=new Set(),groups=[];
    for(const tile of tiles){
      const start=`${tile.x},${tile.y}`;if(seen.has(start))continue;
      const queue=[tile],group=[];seen.add(start);
      while(queue.length){
        const current=queue.shift();group.push(current);
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const key=`${Number(current.x)+dx},${Number(current.y)+dy}`,next=byKey.get(key);
          if(!next||seen.has(key))continue;seen.add(key);queue.push(next);
        }
      }
      groups.push(group);
    }
    return groups;
  }

  createTornadoCluster(group,index,{startPosition=null}={}){
    if(!group?.length)return null;
    const fire=group.some(tile=>this.tornadoTypeAt(tile)==="FIRE_TORNADO"||this.tornadoElementAt(tile)==="FIRE"),water=!fire&&group.some(tile=>this.tornadoElementAt(tile)==="WATER"),type=fire?"FIRE_TORNADO":"TORNADO",element=fire?"FIRE":water?"WATER":"AIR";
    const xs=group.map(tile=>Number(tile.x)),ys=group.map(tile=>Number(tile.y));
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
    const width=(maxX-minX+1)*TILE_SIZE,depth=(maxY-minY+1)*TILE_SIZE;
    const span=Math.max(TILE_SIZE,Math.max(width,depth)),details=group.map(tile=>this.tornadoDetailAt(tile)).filter(Boolean),runtimeSize=Math.max(group.length,...details.map(detail=>Math.max(1,Number(detail?.clusterSize||1)))),strength=Math.max(1,...details.map(detail=>Number(detail?.clusterStrength||1))),windStrength=Math.max(7.5,...details.map(detail=>Number(detail?.windStrength||7.5))),carriedLogs=Math.max(0,...details.map(detail=>Number(detail?.carriedLogs||0)));
    const radius=Math.max(.55,span*.48)*(1+Math.min(.28,(strength-1)*.12));
    const height=2.25+Math.min(1.90,Math.sqrt(runtimeSize)*.48)+Math.min(.65,(strength-1)*.20);
    const baseY=group.reduce((sum,tile)=>sum+surfaceOf(tile)*ELEVATION_HEIGHT,0)/group.length;
    const key=`tornado-cluster-${index}-${minX},${minY}-${maxX},${maxY}`,root=this.root(key),targetPosition=new BABYLON.Vector3(centerX*TILE_SIZE,baseY,centerY*TILE_SIZE);
    root.position.copyFrom(startPosition||targetPosition);
    const outer=fire?this.materials.fireWind:water?this.materials.waterWind:this.materials.wind,rings=[],ringSpeeds=[],orbiters=[];
    const ground=this.addMesh(root,BABYLON.MeshBuilder.CreateTorus(`${key}-range`,{diameter:Math.max(.9,span*1.02),thickness:.045,tessellation:36},this.scene),outer);
    ground.position.y=.045;ground.scaling.x=Math.max(.62,width/Math.max(.001,span));ground.scaling.z=Math.max(.62,depth/Math.max(.001,span));ground.visibility=fire?.68:water?.58:.46;
    const core=this.addMesh(root,BABYLON.MeshBuilder.CreateCylinder(`${key}-core`,{height,diameterTop:radius*1.72,diameterBottom:Math.max(.18,radius*.20),tessellation:18},this.scene),outer);
    core.position.y=height*.50;core.scaling.z=.80;core.visibility=fire?.52:water?.48:.40;
    for(let i=0;i<6;i++){
      const t=i/5,diameter=Math.max(.46,radius*(.58+t*1.26));
      const ring=this.addMesh(root,BABYLON.MeshBuilder.CreateTorus(`${key}-ring-${i}`,{diameter,thickness:.035+.012*t,tessellation:28},this.scene),outer);
      ring.position.y=.20+t*height*.88;ring.scaling.z=.58+.22*t;ring.rotation.z=(i%2?1:-1)*(.045+.018*t);ring.visibility=fire?.86:water?.84:.78;
      rings.push(ring);ringSpeeds.push((fire?5.8:water?5.15:4.4)*(1.20-t*.42)+(i%2)*.55);
    }
    const orbMat=fire?this.materials.meteorHot:water?this.materials.waterWind:this.materials.fragments;
    const orbCount=Math.min(16,6+runtimeSize*2);
    for(let i=0;i<orbCount;i++){
      const orb=this.addMesh(root,BABYLON.MeshBuilder.CreatePolyhedron(`${key}-orb-${i}`,{type:2,size:fire?.055:water?.050:.045},this.scene),orbMat);
      const tier=i%5,phase=hash01(`${key}:${i}`)*Math.PI*2;
      orb.metadata={phase,speed:(fire?2.7:water?2.45:2.0)+tier*.18,radius:radius*(.34+.12*tier),baseY:.28+(tier/4)*height*.78,bob:.08+.025*(i%3)};
      orbiters.push(orb);
    }
    const logCount=Math.min(6,Math.round(carriedLogs));
    for(let i=0;i<logCount;i++){
      const log=this.addMesh(root,BABYLON.MeshBuilder.CreateCylinder(`${key}-log-${i}`,{height:1.02+Math.min(.30,i*.055),diameter:.16,tessellation:9},this.scene),this.materials.woodDebris);
      const tier=i%5,phase=hash01(`${key}:log:${i}`)*Math.PI*2;log.rotation.z=Math.PI/2;log.rotation.x=(hash01(`${key}:log-tilt:${i}`)-.5)*.65;
      log.metadata={phase,speed:2.05+tier*.18,radius:radius*(.43+.11*tier),baseY:.48+(tier/4)*height*.72,bob:.14+.035*(i%3),tornadoLog:true};orbiters.push(log);
    }
    let light=null;
    if(fire){
      light=new BABYLON.PointLight(`${key}-light`,new BABYLON.Vector3(0,height*.52,0),this.scene);light.parent=root;light.diffuse=new BABYLON.Color3(1,.26,.035);light.specular=new BABYLON.Color3(.24,.05,.01);light.range=Math.max(2.8,span*1.6);light.intensity=1.15;
      for(let i=0;i<3;i++){const flame=this.addMesh(root,BABYLON.MeshBuilder.CreateTorus(`${key}-fire-${i}`,{diameter:radius*(.68+i*.38),thickness:.055,tessellation:24},this.scene),this.materials.fire);flame.position.y=.55+i*height*.22;flame.scaling.z=.62;flame.visibility=.82;rings.push(flame);ringSpeeds.push(7.4+i*.7);}
    }else if(water){
      for(let i=0;i<3;i++){const spray=this.addMesh(root,BABYLON.MeshBuilder.CreateTorus(`${key}-water-${i}`,{diameter:radius*(.64+i*.34),thickness:.045,tessellation:24},this.scene),this.materials.waterWind);spray.position.y=.46+i*height*.24;spray.scaling.z=.66;spray.visibility=.78;rings.push(spray);ringSpeeds.push(6.2+i*.55);}
    }
    const visible=group.some(tile=>!tile.fogged);root.setEnabled(visible);
    root.metadata={kind:"environment-cluster",effectType:type,tornadoElement:element,tiles:group.map(tile=>({x:tile.x,y:tile.y})),clusterSize:runtimeSize,clusterStrength:strength,windStrength,carriedLogs,visualRadius:radius,height};
    const animated={node:root,spin:false,tornadoCluster:true,rings,ringSpeeds,orbiters,phase:hash01(key)*Math.PI*2,moveTarget:startPosition&&BABYLON.Vector3.DistanceSquared(startPosition,targetPosition)>.0004?targetPosition:null};
    this.animated.set(key,animated);
    return{key,root,light,animated,type,element};
  }

  syncTornadoClusters(state){
    const signature=this.tornadoSignature(state);
    if(signature!==this.tornadoClusterSignature){
      const previous=[...this.tornadoClusters.values()].map(entry=>({entry,position:entry.root?.position?.clone?.()||null})).filter(entry=>entry.position),used=new Set();
      const groups=this.tornadoGroups(state),starts=groups.map(group=>{
        const xs=group.map(tile=>Number(tile.x)),ys=group.map(tile=>Number(tile.y)),centerX=(Math.min(...xs)+Math.max(...xs))/2,centerY=(Math.min(...ys)+Math.max(...ys))/2,baseY=group.reduce((sum,tile)=>sum+surfaceOf(tile)*ELEVATION_HEIGHT,0)/group.length,target=new BABYLON.Vector3(centerX*TILE_SIZE,baseY,centerY*TILE_SIZE);
        let best=-1,bestDistance=Infinity;for(let i=0;i<previous.length;i++){if(used.has(i))continue;const distance=BABYLON.Vector3.DistanceSquared(previous[i].position,target);if(distance<bestDistance){best=i;bestDistance=distance;}}
        if(best>=0){used.add(best);return previous[best];}return null;
      });
      const identity=(group,index)=>JSON.stringify([index,group.map(tile=>[
        tile.x,tile.y,this.tornadoTypeAt(tile),this.tornadoElementAt(tile),surfaceOf(tile),
        this.tornadoDetailAt(tile)?.clusterSize??null,this.tornadoDetailAt(tile)?.clusterStrength??null,
        this.tornadoDetailAt(tile)?.windStrength??null,this.tornadoDetailAt(tile)?.carriedLogs??null
      ])]);
      const keep=new Map(),wanted=groups.map(identity);
      for(let i=0;i<groups.length;i++){
        const entry=starts[i]?.entry;
        if(entry?.clusterIdentity===wanted[i])keep.set(i,entry);
      }
      const kept=new Set(keep.values());
      for(const [key,entry] of this.tornadoClusters){
        if(kept.has(entry))continue;
        this.animated.delete(key);entry.light?.dispose?.();entry.root?.dispose?.();
      }
      this.tornadoClusters.clear();
      groups.forEach((group,index)=>{
        const reused=keep.get(index),entry=reused??this.createTornadoCluster(group,index,{startPosition:starts[index]?.position??null});
        if(!entry)return;
        if(reused){
          const target=entry.clusterTarget;
          entry.animated.moveTarget=BABYLON.Vector3.DistanceSquared(entry.root.position,target)>.0004?target.clone():null;
          entry.root.scaling.setAll(1);
          // Restore the exact restart transforms of a recreated cluster.
          for(const [mesh,position,rotation] of entry.clusterReset){mesh.position.copyFrom(position);mesh.rotation.copyFrom(rotation);}
        }else{
          entry.clusterTarget=(entry.animated.moveTarget??entry.root.position).clone();
          if(!entry.animated.moveTarget&&starts[index]?.position){
            const xs=group.map(tile=>Number(tile.x)),ys=group.map(tile=>Number(tile.y));
            entry.clusterTarget.set((Math.min(...xs)+Math.max(...xs))*TILE_SIZE/2,
              group.reduce((sum,tile)=>sum+surfaceOf(tile)*ELEVATION_HEIGHT,0)/group.length,
              (Math.min(...ys)+Math.max(...ys))*TILE_SIZE/2);
          }
          entry.clusterReset=[...entry.animated.rings,...entry.animated.orbiters].map(mesh=>[mesh,mesh.position.clone(),mesh.rotation.clone()]);
        }
        entry.clusterIdentity=wanted[index];this.tornadoClusters.set(entry.key,entry);
      });
      this.tornadoClusterSignature=signature;
    }
    const byKey=new Map((state?.map?.tiles||[]).map(tile=>[`${tile.x},${tile.y}`,tile]));
    for(const entry of this.tornadoClusters.values()){
      const visible=(entry.root?.metadata?.tiles||[]).some(point=>!byKey.get(`${point.x},${point.y}`)?.fogged);
      entry.root?.setEnabled?.(visible);
      entry.light?.setEnabled?.(visible);
    }
  }

  surfaceLayerAmount(type,tile){
    if(type==="SNOW")return snowDepth(tile);
    if(type==="ICE")return waterDepth(tile)>0?iceThickness(tile):0;
    return 0;
  }

  layerConnect(type,a,b){
    return type==="SNOW"&&!!a&&!!b&&this.surfaceResolver.canSlope(a,b);
  }

  layerAmountAt(type,tile,byKey,ox,oz){
    return this.surfaceResolver.sharedScalarAt(
      tile,byKey,ox,oz,
      value=>this.surfaceLayerAmount(type,value),
      {connect:(a,b)=>this.layerConnect(type,a,b)}
    );
  }

  waterClearance(tile,sample){
    const surface=this.surfaceResolver.waterSurfaceOf(tile);
    if(surface==null)return 0;
    return surface-Number(sample.height||0);
  }

  vertexLayerAlpha(type,tile,sample,amount){
    if(tile?.fogged)return 0;
    if(type==="SNOW")return clamp(amount/.90,0,1);
    if(type==="ICE"){
      if(this.waterClearance(tile,sample)<=SURFACE_EPSILON)return 0;
      return clamp(amount/.45,0,1);
    }
    return 0;
  }

  // This is an observation of WaterRenderer's published polygons, not a
  // sampled surrogate riverbed or a new D/Q water-surface resolver.
  publishedWaterYAt(tile,x,z){
    const source=this.water?.publishedWaterTileTriangles?.get(this.surfaceResolver.keyOf(tile.x,tile.y));
    if(!source)return null;
    const {positions:p,indices,range}=source;
    const vertex=i=>({x:p[i*3],y:p[i*3+1],z:p[i*3+2]});
    for(let i=range.startIndex;i<range.startIndex+range.indexCount;i+=3){
      const a=vertex(indices[i]),b=vertex(indices[i+1]),c=vertex(indices[i+2]);
      const weights=this.water?.pointInTriangleXZ?.({x,z},a,b,c);
      if(weights)return a.y*weights.u+b.y*weights.w+c.y*weights.v;
    }
    return null;
  }

  // Terrain and published solid ice own surface elevation. Snow is a cover:
  // its actual depth and water equivalent belong to climate/hydrology, never
  // to tactical elevation. Coverage is resolved separately by vertexLayerAlpha.
  surfaceLayerContactY(type,tile,sample){
    const terrainY=Number(sample.height||0)*ELEVATION_HEIGHT;
    if(type==="SNOW"&&isSolidIce(tile))
      return this.publishedWaterYAt(tile,sample.x,sample.z)??terrainY;
    return terrainY;
  }

  layerVertexY(type,tile,sample){
    // Existing surface-overlay separation to avoid z-fighting, not snow depth.
    return this.surfaceLayerContactY(type,tile,sample)+.006;
  }

  // The published VisualSurfaceResolver remains the ONLY terrain-height authority.
  // Read its canonical sampling positions once; later snow/ice/haze geometry
  // needs only ring elevations, not 16 biome/shore colours per tile and update.
  surfaceHeightPatch(tile,byKey){
    if(!this.surfacePatchStencil){
      this.surfacePatchStencil=this.surfaceResolver.patchGrid(tile,byKey)
        .map(row=>row.map(sample=>({ox:sample.ox,oz:sample.oz})));
    }
    const ring=this.surfaceResolver.ringSamples(tile,byKey);
    const elevation=this.surfaceResolver.elevationOf(tile);
    const x=Number(tile.x)*TILE_SIZE,z=Number(tile.y)*TILE_SIZE;
    return this.surfacePatchStencil.map(row=>row.map(({ox,oz})=>({
      ox,oz,x:x+ox*TILE_SIZE,z:z+oz*TILE_SIZE,
      height:this.surfaceResolver.sampleHeightFromRing(elevation,ring,ox,oz)
    })));
  }

  updateSnowCoverage(mesh){
    const base=mesh.metadata?.layerBaseIndices,colors=mesh.metadata?.layerBuffers?.colors;
    if(!base||!colors)return;
    const classes=coverageClasses(colors,{opaque:true});
    if(sameCoverageClasses(mesh.metadata.coverageClasses,classes))return;
    mesh.metadata.coverageClasses=classes;
    const coverage=surfaceCoverageIndices(base,colors,{opaque:true});
    // Each SubMesh draws one contiguous range, so opaque fragments participate
    // in depth rejection before fractional snow is transparently composed.
    mesh.setIndices(coverage.indices,null,true);
    mesh.subMeshes.length=0;
    const vertices=mesh.getTotalVertices();
    if(coverage.solidCount)new BABYLON.SubMesh(0,0,vertices,0,coverage.solidCount,mesh);
    if(coverage.blendedCount)new BABYLON.SubMesh(1,0,vertices,coverage.solidCount,coverage.blendedCount,mesh);
    this.surfaceLayerMetrics.opaqueSnowTriangles=coverage.solidCount/3;
    this.surfaceLayerMetrics.blendedSnowTriangles=coverage.blendedCount/3;
    this.surfaceLayerMetrics.snowHiddenTriangles=coverage.skippedTriangles;
  }

  updateIceCoverage(mesh){
    const base=mesh.metadata?.layerBaseIndices,colors=mesh.metadata?.layerBuffers?.colors;
    if(!base||!colors)return;
    const classes=coverageClasses(colors);
    if(sameCoverageClasses(mesh.metadata.coverageClasses,classes))return;
    mesh.metadata.coverageClasses=classes;
    const coverage=surfaceCoverageIndices(base,colors);
    mesh.setIndices(coverage.indices,null,true);
    this.surfaceLayerMetrics.iceVisibleTriangles=coverage.blendedCount/3;
    this.surfaceLayerMetrics.iceHiddenTriangles=coverage.skippedTriangles;
  }

  buildSurfaceLayer(type,tiles,byKey){
    // ICE owns no independent patch grid. Only the published water triangles
    // can supply frozen-water geometry through buildWaterIceLayer().
    if(type!=="SNOW")return null;
    const positions=[],indices=[],normals=[],colors=[],uvs=[];
    let activeTiles=0;
    const layerKeys=[],heightPatches=new Map();

    for(const tile of tiles){
      const localAmount=this.surfaceLayerAmount(type,tile);
      if(localAmount<=SURFACE_EPSILON)continue;
      layerKeys.push(this.surfaceResolver.keyOf(tile.x,tile.y));
      activeTiles++;
      const patch=this.surfaceHeightPatch(tile,byKey);
      heightPatches.set(this.surfaceResolver.keyOf(tile.x,tile.y),patch);
      const baseIndex=positions.length/3;
      const alpha=[];

      for(let row=0;row<4;row++)for(let col=0;col<4;col++){
        const sample=patch[row][col];
        const amount=this.layerAmountAt(type,tile,byKey,sample.ox,sample.oz);
        const a=this.vertexLayerAlpha(type,tile,sample,amount);
        alpha.push(a);
        positions.push(sample.x,this.layerVertexY(type,tile,sample),sample.z);
        colors.push(1,1,1,a);
        uvs.push(sample.x/TILE_SIZE,sample.z/TILE_SIZE);
      }

      for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        const nw=baseIndex+row*4+col,ne=nw+1,sw=baseIndex+(row+1)*4+col,se=sw+1;
        const local=[row*4+col,row*4+col+1,(row+1)*4+col,(row+1)*4+col+1];
        // Keep triangle topology fixed while alpha varies; fully clear patches remain invisible.
        const alternate=(Number(tile.x)+Number(tile.y)+row+col)&1;
        if(alternate===0)indices.push(nw,ne,se,nw,se,sw);
        else indices.push(nw,ne,sw,ne,se,sw);
      }
    }

    if(!indices.length)return null;
    BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    const mesh=new BABYLON.Mesh(`environment-surface-${type.toLowerCase()}`,this.scene);
    const data=new BABYLON.VertexData();
    data.positions=positions;data.indices=indices;data.normals=normals;data.colors=colors;data.uvs=uvs;
    data.applyToMesh(mesh,true);
    mesh.material=this.snowPassMaterial;
    mesh.alphaIndex=SURFACE_RENDER_ORDER.FOAM+2;
    mesh.useVertexColors=true;
    mesh.hasVertexAlpha=true;
    mesh.isPickable=false;
    mesh.receiveShadows=true;
    mesh.metadata={
      kind:"environment-surface-layer",
      effectType:type,
      activeTiles,layerKeys,
      // These are the actual published buffers, not a second surface mesh.
      // Each tile owns 16 vertices / 18 triangles in this merged layer.
      layerInputSignatures:new Map(tiles.map(tile=>[
        this.surfaceResolver.keyOf(tile.x,tile.y),this.surfaceLayerTileInput(type,tile)
      ])),
      layerSlopeDelta:this.surfaceResolver.maxVisualSlopeDelta,
      layerTerrainHeights:new Map(tiles.map(tile=>[
        this.surfaceResolver.keyOf(tile.x,tile.y),this.surfaceResolver.elevationOf(tile)
      ])),
      layerHeightPatches:heightPatches,
      layerBaseIndices:indices.slice(),
      layerBuffers:{
        positions:new Float32Array(positions),
        normals:new Float32Array(normals),
        colors:new Float32Array(colors)
      },
      visualSurfaceResolver:true,
      microRegionsPerTile:9,
      mergedMesh:true,
      perTilePlate:false,
      meshRebuildPerFrame:false
    };
    this.updateSnowCoverage(mesh);
    return mesh;
  }

  // A frozen water surface has precisely the same wet shoreline, Q channel,
  // slope and submerged-cliff ownership as the already-built WaterRenderer.
  // The ice mesh reuses its FINAL indexed triangles and float32 XYZ verbatim;
  // it computes no surface intersection, triangulation or artificial seam.
  buildWaterIceLayer(tiles){
    const published=this.water?.publishedWaterTileTriangles;
    if(!(published instanceof Map))return null;
    const positions=[],indices=[],colors=[],uvs=[],ranges=new Map(),keys=[],sources=new Map();
    for(const tile of tiles){
      if(this.surfaceLayerAmount("ICE",tile)<=SURFACE_EPSILON)continue;
      const key=this.surfaceResolver.keyOf(tile.x,tile.y),source=published.get(key);
      if(!source)continue;
      const {positions:waterPositions,indices:waterIndices,range}=source;
      const startIndex=indices.length,startVertex=positions.length/3;
      const copied=new Map(),alpha=tile.fogged?0:clamp(iceThickness(tile)/.45,0,1);
      // Copy INDEXED triangles straight from the final Babylon water Mesh.
      // Coordinates and edge-split triangulation remain byte-for-byte equal.
      for(let i=range.startIndex;i<range.startIndex+range.indexCount;i++){
        const sourceIndex=waterIndices[i];
        let index=copied.get(sourceIndex);
        if(index===undefined){
          index=positions.length/3;copied.set(sourceIndex,index);
          const x=waterPositions[sourceIndex*3],y=waterPositions[sourceIndex*3+1],z=waterPositions[sourceIndex*3+2];
          positions.push(x,y,z);colors.push(1,1,1,alpha);
          uvs.push(x/TILE_SIZE,z/TILE_SIZE);
        }
        indices.push(index);
      }
      if(indices.length>startIndex){
        keys.push(key);
        ranges.set(key,{startIndex,indexCount:indices.length-startIndex,
          startVertex,vertexCount:positions.length/3-startVertex});
        sources.set(key,source);
      }
    }
    if(!indices.length)return null;
    const normals=[];
    BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    const mesh=new BABYLON.Mesh("environment-surface-ice",this.scene);
    const data=new BABYLON.VertexData();
    data.positions=positions;data.indices=indices;data.normals=normals;
    data.colors=colors;data.uvs=uvs;data.applyToMesh(mesh,true);
    mesh.material=this.materials.ice;
    mesh.alphaIndex=SURFACE_RENDER_ORDER.FOAM+1;
    mesh.useVertexColors=true;mesh.hasVertexAlpha=true;
    mesh.isPickable=false;mesh.receiveShadows=true;
    mesh.metadata={kind:"environment-surface-layer",effectType:"ICE",
      source:"EXACT_RENDERED_WATER_DQ_TRIANGLES",mergedMesh:true,activeTiles:keys.length,
      layerKeys:keys,tileRanges:ranges,waterSources:sources,
      layerBaseIndices:indices.slice(),
      layerBuffers:{colors:new Float32Array(colors)},iceConformsToWater:true};
    this.updateIceCoverage(mesh);
    return mesh;
  }

  updateWaterIceLayer(tiles,mesh){
    const byKey=new Map(tiles.map(tile=>[this.surfaceResolver.keyOf(tile.x,tile.y),tile]));
    const ranges=mesh.metadata?.tileRanges,sources=mesh.metadata?.waterSources,
      buffer=mesh.metadata?.layerBuffers?.colors;
    if(!(ranges instanceof Map)||!(sources instanceof Map)||!buffer)return false;
    const active=tiles.filter(tile=>this.surfaceLayerAmount("ICE",tile)>SURFACE_EPSILON&&
      this.water?.publishedWaterTileTriangles?.has(this.surfaceResolver.keyOf(tile.x,tile.y)));
    if(active.length!==ranges.size)return false;
    for(const tile of active){
      const key=this.surfaceResolver.keyOf(tile.x,tile.y);
      const old=sources.get(key),current=this.water.publishedWaterTileTriangles.get(key);
      if(!ranges.has(key)||!old||!current||
         old.geometryVersion!==current.geometryVersion||
         old.positions!==current.positions||old.indices!==current.indices||
         old.range.startIndex!==current.range.startIndex||
         old.range.indexCount!==current.range.indexCount)return false;
    }
    let updated=false;
    for(const [key,range] of ranges){
      const tile=byKey.get(key),alpha=tile?.fogged?0:clamp(iceThickness(tile)/.45,0,1);
      for(let i=range.startVertex;i<range.startVertex+range.vertexCount;i++){
        if(buffer[i*4+3]===Math.fround(alpha))continue;
        buffer[i*4+3]=alpha;updated=true;
      }
    }
    if(updated){
      mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,buffer);
      this.updateIceCoverage(mesh);
      this.surfaceLayerMetrics.colorUploads=(this.surfaceLayerMetrics.colorUploads||0)+1;
      this.surfaceLayerMetrics.vertexUpdates++;
    }
    return true;
  }

  // Snow's 16 patch vertices read the tile itself and its eight neighbours
  // through the existing slope ring and shared-scalar resolver.
  // Track exactly those inputs on the existing merged layer mesh: a change
  // dirties the source tile and its immediate neighbours, nothing else.
  surfaceLayerTileInput(type,tile){
    return JSON.stringify([
      this.surfaceResolver.elevationOf(tile),
      waterDepth(tile),tile.waterSurfaceZ??null,
      iceThickness(tile),type==="SNOW"?snowDepth(tile):null,
      tile.fogged===true,
      type==="SNOW"&&isSolidIce(tile)&&snowDepth(tile)>SURFACE_EPSILON
        ?this.water?.publishedWaterGeometryRevision??null:null
    ]);
  }

  updateSurfaceLayer(type,tiles,byKey,mesh){
    if(type!=="SNOW")return false;
    const keys=mesh.metadata?.layerKeys||[];
    const previous=mesh.metadata?.layerInputSignatures;
    const terrainHeights=mesh.metadata?.layerTerrainHeights;
    const heightPatches=mesh.metadata?.layerHeightPatches;
    const buffers=mesh.metadata?.layerBuffers;
    if(!(previous instanceof Map)||!(terrainHeights instanceof Map)||
       !(heightPatches instanceof Map)||!buffers||
       buffers.positions.length!==mesh.getTotalVertices()*3||
       buffers.normals.length!==buffers.positions.length||
       buffers.colors.length!==mesh.getTotalVertices()*4)return false;
    const indices=mesh.metadata?.layerBaseIndices;
    if(!indices||indices.length!==keys.length*54)return false;
    let positionChanged=false,colorChanged=false,resampled=0,normalTiles=0;
    const positionChanges=[],nextInputs=new Map(),nextTerrainHeights=new Map(),
      dirty=new Set(),terrainDirty=new Set();
    const markAffected=(key,target)=>{
      const [x,y]=key.split(",").map(Number);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)
        target.add(this.surfaceResolver.keyOf(x+dx,y+dy));
    };
    for(const tile of tiles){
      const key=this.surfaceResolver.keyOf(tile.x,tile.y);
      const stamp=this.surfaceLayerTileInput(type,tile);
      nextInputs.set(key,stamp);
      if(previous.get(key)!==stamp)markAffected(key,dirty);
      const height=this.surfaceResolver.elevationOf(tile);
      nextTerrainHeights.set(key,height);
      if(terrainHeights.get(key)!==height)markAffected(key,terrainDirty);
    }
    for(const key of previous.keys())if(!nextInputs.has(key))markAffected(key,dirty);
    for(const key of terrainHeights.keys())if(!nextTerrainHeights.has(key))markAffected(key,terrainDirty);
    if(mesh.metadata.layerSlopeDelta!==this.surfaceResolver.maxVisualSlopeDelta)
      for(const key of keys){dirty.add(key);terrainDirty.add(key);}
    for(let i=0;i<keys.length;i++){
      if(!dirty.has(keys[i]))continue;
      const tile=byKey.get(keys[i]);
      if(!tile)return false;
      resampled++;
      let patch=heightPatches.get(keys[i]);
      if(!patch||terrainDirty.has(keys[i])){
        patch=this.surfaceHeightPatch(tile,byKey);
        heightPatches.set(keys[i],patch);
      }
      const localPositions=[],localColors=[];
      for(let row=0;row<4;row++)for(let col=0;col<4;col++){
        const sample=patch[row][col];
        const amount=this.layerAmountAt(type,tile,byKey,sample.ox,sample.oz);
        localPositions.push(sample.x,this.layerVertexY(type,tile,sample),sample.z);
        localColors.push(1,1,1,this.vertexLayerAlpha(type,tile,sample,amount));
      }
      const pOffset=i*16*3,cOffset=i*16*4;
      let changedPosition=false;
      for(let j=0;j<localPositions.length;j++){
        const value=Math.fround(localPositions[j]);
        if(buffers.positions[pOffset+j]===value)continue;
        buffers.positions[pOffset+j]=value;
        changedPosition=true;
      }
      for(let j=0;j<localColors.length;j++){
        const value=Math.fround(localColors[j]);
        if(buffers.colors[cOffset+j]===value)continue;
        buffers.colors[cOffset+j]=value;
        colorChanged=true;
      }
      if(!changedPosition)continue;
      positionChanged=true;
      positionChanges.push({index:i,positions:localPositions});
    }
    if(positionChanged){
      if(positionChanges.length===keys.length){
        // All blocks changed (e.g. region-wide snowfall). One existing mesh
        // normal solve costs less than hundreds of tiny separate calls.
        const allPositions=[];
        for(const change of positionChanges)allPositions.push(...change.positions);
        const allNormals=[];
        BABYLON.VertexData.ComputeNormals(allPositions,indices,allNormals);
        buffers.normals.set(allNormals);
      }else{
        // Disjoint 16-vertex tile ranges have no shared vertex indices, so
        // updating their normals cannot affect neighbouring mesh triangles.
        for(const change of positionChanges){
          const i=change.index,pOffset=i*16*3;
          const localIndices=Array.from(indices.slice(i*54,(i+1)*54),vertex=>vertex-i*16);
          const localNormals=[];
          BABYLON.VertexData.ComputeNormals(change.positions,localIndices,localNormals);
          for(let j=0;j<localNormals.length;j++)buffers.normals[pOffset+j]=localNormals[j];
        }
      }
      normalTiles=positionChanges.length;
    }
    mesh.metadata.layerInputSignatures=nextInputs;
    mesh.metadata.layerTerrainHeights=nextTerrainHeights;
    mesh.metadata.layerSlopeDelta=this.surfaceResolver.maxVisualSlopeDelta;
    this.surfaceLayerMetrics.resampledTiles=(this.surfaceLayerMetrics.resampledTiles||0)+resampled;
    this.surfaceLayerMetrics.normalTiles=(this.surfaceLayerMetrics.normalTiles||0)+normalTiles;
    // Babylon keeps the canonical CPU vertex buffers in sync with GPU uploads.
    // This also preserves publishedCoverGeometry() and any other vertex readers;
    // direct GPU-only partial writes would leave their CPU copy stale.
    if(positionChanged){
      mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,buffers.positions);
      mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind,buffers.normals);
      mesh.refreshBoundingInfo();
      this.surfaceLayerMetrics.positionUploads=(this.surfaceLayerMetrics.positionUploads||0)+1;
    }
    if(colorChanged){
      mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,buffers.colors);
      this.updateSnowCoverage(mesh);
      this.surfaceLayerMetrics.colorUploads=(this.surfaceLayerMetrics.colorUploads||0)+1;
    }
    if(positionChanged||colorChanged)this.surfaceLayerMetrics.vertexUpdates++;
    return true;
  }

  surfaceLayerSignature(tiles){
    return tiles.map(tile=>[
      tile.x,tile.y,
      Number(tile.elevation||0).toFixed(3),
      waterDepth(tile).toFixed(3),
      tile.waterSurfaceZ==null?"n":Number(tile.waterSurfaceZ).toFixed(3),
      snowDepth(tile).toFixed(3),
      iceThickness(tile).toFixed(3),
      tile.fogged?1:0
    ].join(":")).join("|");
  }

  disposeSurfaceLayers(){
    for(const mesh of this.surfaceMeshes.values())mesh.dispose();
    this.surfaceMeshes.clear();
  }

  surfaceLayerTypeSignature(type,tiles){
    return tiles.map(tile=>{
      // Snow sits on published terrain or solid ice; ice sits on stored water.
      // Only data that affects THIS layer's geometry/alpha invalidates it.
      const base=[tile.x,tile.y,this.surfaceResolver.elevationOf(tile),
        waterDepth(tile),tile.waterSurfaceZ??"n",iceThickness(tile),tile.fogged?1:0];
      if(type==="SNOW")base.push(snowDepth(tile));
      return base.join(":");
    }).join("|");
  }

  syncSurfaceLayers(state){
    const tiles=state?.map?.tiles||[];
    const signature=this.surfaceLayerSignature(tiles)+"|W:"+
      (this.water?.publishedWaterGeometryRevision??"unpublished");
    if(signature===this.surfaceSignature)return;
    const byKey=new Map(tiles.map(tile=>[this.surfaceResolver.keyOf(tile.x,tile.y),tile]));
    let changed=false;
    for(const type of ["SNOW","ICE"]){
      const needsPublishedWater=type==="ICE"||
        (type==="SNOW"&&tiles.some(tile=>isSolidIce(tile)&&snowDepth(tile)>SURFACE_EPSILON));
      const ownSignature=this.surfaceLayerTypeSignature(type,tiles)+
        (needsPublishedWater?"|W:"+(this.water?.publishedWaterGeometryRevision??"unpublished"):"");
      if(this.surfaceLayerTypeSignatures.get(type)===ownSignature)continue;
      this.surfaceLayerTypeSignatures.set(type,ownSignature);
      changed=true;
      const layerTiles=tiles.filter(tile=>this.surfaceLayerAmount(type,tile)>SURFACE_EPSILON);
      const layerKeys=layerTiles.map(tile=>this.surfaceResolver.keyOf(tile.x,tile.y));
      const prior=this.surfaceMeshes.get(type);
      if(type==="ICE"){
        if(prior&&this.updateWaterIceLayer(tiles,prior))continue;
        if(prior){prior.dispose();this.surfaceMeshes.delete(type);}
        const ice=this.buildWaterIceLayer(tiles);
        if(ice){this.surfaceMeshes.set(type,ice);this.surfaceLayerMetrics.rebuilds++;}
        continue;
      }
      const stable=prior&&prior.metadata?.layerKeys?.length===layerKeys.length&&layerKeys.every((key,i)=>key===prior.metadata.layerKeys[i]);
      if(stable&&this.updateSurfaceLayer(type,tiles,byKey,prior))continue;
      if(prior){prior.dispose();this.surfaceMeshes.delete(type);}
      const mesh=this.buildSurfaceLayer(type,tiles,byKey);
      if(mesh){this.surfaceMeshes.set(type,mesh);this.surfaceLayerMetrics.rebuilds++;}
    }
    this.surfaceSignature=signature;
    if(changed)this.publishedCoverRevision=(this.publishedCoverRevision||0)+1;
  }

  // Read-only query against the already published snow / ice geometry.
  // No inferred snow height, duplicate surface generator or tile rounding.
  publishedCoverGeometry(){
    const result=[];
    for(const [type,mesh] of this.surfaceMeshes){
      const keys=mesh.metadata?.layerKeys||[];
      if(!keys.length)continue;
      const positions=mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
      const colors=mesh.getVerticesData(BABYLON.VertexBuffer.ColorKind);
      // The render index buffer is reordered by coverage and may omit
      // transparent triangles. Geometric queries must consume the ORIGINAL
      // tile-contiguous published triangles, never display-pass indices.
      const indices=mesh.metadata?.layerBaseIndices||mesh.getIndices();
      if(!positions||!colors||!indices)continue;
      const tileRanges=mesh.metadata?.tileRanges instanceof Map
        ?mesh.metadata.tileRanges
        :new Map(keys.map((key,i)=>[key,{startVertex:i*16,vertexCount:16,
          startIndex:i*54,indexCount:54}]));
      result.push({type,positions,colors,indices,tileRanges,
        opacity:Number((type==="SNOW"?this.materials.snow:mesh.material)?.alpha??1),
        tileOffsets:new Map(keys.map((key,i)=>[key,i]))});
    }
    return result;
  }

  publishedCoverYAt(tile,x,z,layers){
    const key=this.surfaceResolver.keyOf(tile.x,tile.y);
    let highest=-Infinity;
    for(const layer of layers||[]){
      const range=layer.tileRanges?.get(key);
      if(!range)continue;
      const {positions:p,colors:c,indices:ids}=layer;
      // Snow follows the original published 4x4 triangulation; ice follows
      // WaterRenderer's exact wet polygons with variable triangle counts.
      for(let i=range.startIndex;i<range.startIndex+range.indexCount;i+=3){
        const ai=ids[i],bi=ids[i+1],ci=ids[i+2],a=ai*3,b=bi*3,d=ci*3;
        const ax=p[b]-p[a],az=p[b+2]-p[a+2],bx=p[d]-p[a],bz=p[d+2]-p[a+2];
        const det=ax*bz-az*bx;
        if(Math.abs(det)<1e-9)continue;
        const dx=x-p[a],dz=z-p[a+2];
        const u=(dx*bz-dz*bx)/det,v=(ax*dz-az*dx)/det;
        if(u<-1e-6||v<-1e-6||u+v>1+1e-6)continue;
        const alpha=c[ai*4+3]*(1-u-v)+c[bi*4+3]*u+c[ci*4+3]*v;
        if(alpha<=SURFACE_EPSILON)continue;
        highest=Math.max(highest,p[a+1]+(p[b+1]-p[a+1])*u+(p[d+1]-p[a+1])*v);
        break;
      }
    }
    return highest;
  }

  visibilityHazeProfile(state){
    const environment=state?.presentation?.environment||{},weather=String(environment.weather||"CLEAR").toUpperCase(),timeOfDay=environment.timeOfDay==="NIGHT"?"NIGHT":"DAY";
    // Atmospheric cover comes from weather, never from the tactical FOV mask.
    // A fog climate channel may coexist with precipitation: it still deserves
    // its own ground-hugging mist without replacing rain or snow particles.
    const fogIntensity=Math.max(0,Number(environment.fogIntensity||0));
    const moonlight=String(environment.moonlight||"PARTIAL").toUpperCase();
    // EnvironmentEngine.visionRange() limits sight on EVERY night (FULL,
    // PARTIAL and NONE). Use that same published LOS mask to darken places
    // outside sight; moon phase changes opacity, never the sight calculation.
    // Weather haze has priority: do not stack a second darkness mesh on fog.
    const opticalProfile=fogIntensity>0?"FOG":weather==="BLIZZARD"?"BLIZZARD":
      timeOfDay==="NIGHT"&&environment.volcanicAtmosphere?"VOLCANIC":
      VISIBILITY_HAZE_PROFILE[timeOfDay]?.[weather]?weather:timeOfDay==="NIGHT"?"DARKNESS":null;
    const profile=VISIBILITY_HAZE_PROFILE[timeOfDay]?.[opticalProfile]||null;
    if(!profile)return null;
    const moonOpacity=opticalProfile==="DARKNESS"
      ?(moonlight==="FULL"?.50:moonlight==="NONE"?1:.75):1;
    const alpha=clamp(profile.alpha*moonOpacity*
      (fogIntensity>0?clamp(fogIntensity,.5,1.5):1),0,opticalProfile==="DARKNESS"?.90:.72);
    // LOS haze only obscures unseen cells. Visible cells show the actual
    // terrain lit by BabylonRenderer's existing scene lights, not tinted fog.
    return {...profile,alpha,emberScatter:opticalProfile==="VOLCANIC"};
  }

  visibilityHazeStateSignature(state){
    const environment=state?.presentation?.environment||{},weather=String(environment.weather||"CLEAR").toUpperCase(),timeOfDay=environment.timeOfDay==="NIGHT"?"NIGHT":"DAY",moonlight=String(environment.moonlight||"PARTIAL").toUpperCase(),profile=this.visibilityHazeProfile(state);
    if(!profile)return`${timeOfDay}|${weather}|${moonlight}|OFF`;
    return`${timeOfDay}|${weather}|${moonlight}|${profile.emberScatter}|${Number(environment.fogIntensity||0).toFixed(3)}|`+(state?.map?.tiles||[]).map(tile=>[
      tile.x,tile.y,
      Number(tile.elevation||0).toFixed(3),
      tile.waterSurfaceZ==null?"n":Number(tile.waterSurfaceZ).toFixed(3),
      waterDepth(tile).toFixed(3),snowDepth(tile).toFixed(3),iceThickness(tile).toFixed(3)
    ].join(":" )).join("|");
  }

  disposeVisibilityHaze(){
    this.visibilityHazeMesh?.dispose();
    this.visibilityHazeMesh=null;
    this.visibilityHazeSamples=[];
  }

  visibilityHazeColor(tile,byKey,ox,oz,profile){
    if(!tile)return[0,0,0,0];
    // TacticalEngine publishes the only LOS truth. Interpolate at shared
    // corners for continuous optical borders with no square patches.
    const visible=sample=>sample?.atmosphericVisible===true?1:0;
    const wx=clamp(Math.abs(ox),0,.5),wy=clamp(Math.abs(oz),0,.5);
    const x=tile.x+(ox<0?-1:1),y=tile.y+(oz<0?-1:1);
    const at=(xx,yy)=>byKey.get(this.surfaceResolver.keyOf(xx,yy));
    const sight=(1-wx)*(1-wy)*visible(tile)+
      wx*(1-wy)*visible(at(x,tile.y))+
      (1-wx)*wy*visible(at(tile.x,y))+
      wx*wy*visible(at(x,y));
    const heat=sample=>sample&&!sample.visionBlocked?Number(sample.volcanicRadiance||0):0;
    const glow=profile.emberScatter?(
      (1-wx)*(1-wy)*heat(tile)+wx*(1-wy)*heat(at(x,tile.y))+
      (1-wx)*wy*heat(at(tile.x,y))+wx*wy*heat(at(x,y))):0;
    return[profile.color[0]+glow*.16,profile.color[1]+glow*.025,profile.color[2],
      clamp(Number(profile.alpha||0)*(1-sight)*(1-glow*.32),0,1)];
  }

  visibilityHazeAlpha(tile,byKey,ox,oz,profile){
    return this.visibilityHazeColor(tile,byKey,ox,oz,profile)[3];
  }

  buildVisibilityHaze(state,profile,reusable=null){
    const tiles=state?.map?.tiles||[];
    if(!tiles.length)return null;
    const byKey=new Map(tiles.map(tile=>[this.surfaceResolver.keyOf(tile.x,tile.y),tile]));
    const positions=[],indices=[],colors=[],samples=[];
    // Weld world-space samples only when they represent the same rendered
    // surface elevation. A discontinuity (cliff lip/foot, raised water/snow)
    // has two real contact heights at one XZ; joining them would lift the
    // lower patch into a large transparent diagonal sheet. Keep the one
    // shared optical mesh and the authoritative sight mask unchanged.
    const sharedVertices=new Map(),columnHeights=new Map(),boundaryEdges=new Map(),seamIndices=[];
    let reusedVertices=0,heightConflicts=0,maxHeightConflict=0;
    let activeTiles=0;

    for(const tile of tiles){
      const patch=this.surfaceHeightPatch(tile,byKey);
      const waterSurface=this.surfaceResolver.waterSurfaceOf(tile);
      const local=[];
      activeTiles++;
      for(let row=0;row<4;row++)for(let col=0;col<4;col++){
        const sample=patch[row][col],sampleHeight=Number(sample.height||0);
        let visualY=Math.max(sampleHeight,waterSurface==null?sampleHeight:Number(waterSurface))*ELEVATION_HEIGHT;
        for(const type of ["SNOW"]){
          if(this.surfaceLayerAmount(type,tile)<=SURFACE_EPSILON)continue;
          const amount=this.layerAmountAt(type,tile,byKey,sample.ox,sample.oz);
          if(amount>SURFACE_EPSILON&&this.vertexLayerAlpha(type,tile,sample,amount)>0)
            visualY=Math.max(visualY,this.layerVertexY(type,tile,sample));
        }
        const requestedY=visualY+Number(profile.height||.4);
        const column=`${Number(sample.x).toFixed(7)}:${Number(sample.z).toFixed(7)}`;
        // Round only below the existing 1e-6 geometric equality tolerance.
        // Different physical elevations must not share an indexed vertex.
        const coord=`${column}:${requestedY.toFixed(6)}`;
        const previousHeight=columnHeights.get(column);
        if(previousHeight===undefined)columnHeights.set(column,requestedY);
        else if(Math.abs(previousHeight-requestedY)>1e-6){
          heightConflicts++;
          maxHeightConflict=Math.max(maxHeightConflict,Math.abs(previousHeight-requestedY));
        }
        let index=sharedVertices.get(coord);
        if(index===undefined){
          index=positions.length/3;
          sharedVertices.set(coord,index);
          positions.push(sample.x,requestedY,sample.z);
          colors.push(...this.visibilityHazeColor(tile,byKey,sample.ox,sample.oz,profile));
          samples.push({x:tile.x,y:tile.y,ox:sample.ox,oz:sample.oz});
        }else{
          reusedVertices++;
        }
        local.push(index);
      }
      // At a genuine vertical discontinuity the top patches must stay at
      // their own elevation. Close only the exact shared edge with vertical
      // faces in the SAME mesh; otherwise the gap becomes a bright slit
      // under oblique viewing. No vertices lifted, no extra material/draw.
      const edge=(a,b)=>{
        const columnOf=i=>`${positions[i*3].toFixed(7)}:${positions[i*3+2].toFixed(7)}`;
        const ka=columnOf(a),kb=columnOf(b);
        if(ka===kb)return;
        if(ka>kb)[a,b]=[b,a];
        const key=ka<kb?`${ka}|${kb}`:`${kb}|${ka}`;
        const previous=boundaryEdges.get(key);
        if(!previous){boundaryEdges.set(key,[a,b]);return;}
        boundaryEdges.delete(key);
        const [pa,pb]=previous;
        if(pa!==a)seamIndices.push(pa,a,b);
        if(pb!==b)seamIndices.push(pa,b,pb);
      };
      for(let i=0;i<3;i++){
        edge(local[i],local[i+1]);edge(local[12+i],local[13+i]);
        edge(local[i*4],local[(i+1)*4]);edge(local[i*4+3],local[(i+1)*4+3]);
      }
      for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        const nw=local[row*4+col],ne=local[row*4+col+1],
          sw=local[(row+1)*4+col],se=local[(row+1)*4+col+1];
        const alternate=(Number(tile.x)+Number(tile.y)+row+col)&1;
        if(alternate===0)indices.push(nw,ne,se,nw,se,sw);
        else indices.push(nw,ne,sw,ne,se,sw);
      }
    }

    if(!indices.length)return null;
    // The dry/wet top patch indices retain their original order; vertical
    // seams are appended after them for deterministic geometry inspection.
    const topIndexCount=indices.length;
    for(const index of seamIndices)indices.push(index);
    // A topology change may move a split boundary while leaving total
    // vertex/index counts unchanged. Reuse the mesh, but update its indices
    // whenever the actual connectivity or alpha coverage changes.
    const classes=coverageClasses(colors);
    const canReuse=reusable&&!reusable.isDisposed?.()&&
      reusable.getTotalVertices()===positions.length/3&&
      reusable.metadata?.fullIndexCount===indices.length;
    const mesh=canReuse?reusable:new BABYLON.Mesh("weather-visibility-haze",this.scene);
    try{
    let visibleTriangles=canReuse?reusable.metadata.visibleTriangles:0;
    let skippedTriangles=canReuse?reusable.metadata.skippedTriangles:0;
    if(canReuse){
      mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind,positions);
      mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,colors);
      const topologyChanged=indices.some((index,i)=>index!==reusable.metadata.fullIndices?.[i]);
      if(topologyChanged||!sameCoverageClasses(reusable.metadata.coverageClasses,classes)){
        const coverage=surfaceCoverageIndices(indices,colors);
        mesh.setIndices(coverage.indices,null,true);
        visibleTriangles=coverage.blendedCount/3;
        skippedTriangles=coverage.skippedTriangles;
      }
      mesh.refreshBoundingInfo();
      this.visibilityHazeMetrics.geometryUpdates++;
    }else{
      const coverage=surfaceCoverageIndices(indices,colors);
      const data=new BABYLON.VertexData();
      data.positions=positions;data.indices=coverage.indices;data.colors=colors;
      data.applyToMesh(mesh,true);
      visibleTriangles=coverage.blendedCount/3;
      skippedTriangles=coverage.skippedTriangles;
      this.visibilityHazeMetrics.meshBuilds++;
    }
    mesh.material=this.visibilityHazeMaterial;
    mesh.alphaIndex=SURFACE_RENDER_ORDER.OPTICAL_HAZE;
    mesh.useVertexColors=true;mesh.hasVertexAlpha=true;mesh.isPickable=false;
    mesh.metadata={
      kind:"weather-visibility-haze",activeTiles,
      weatherDriven:true,mergedMesh:true,continuousAcrossTiles:true,
      sharedWorldVertices:true,uniqueVertices:positions.length/3,
      fullIndexCount:indices.length,fullIndices:indices.slice(),topIndexCount,seamTriangles:seamIndices.length/3,
      coverageClasses:classes,visibleTriangles,skippedTriangles,
      reusedBoundaryVertices:reusedVertices,
      candidateBoundaryHeightConflicts:heightConflicts,
      maxBoundaryHeightConflict:maxHeightConflict,
      gameplayVisibilityOwner:"TacticalEngine"
    };
    this.visibilityHazeSamples=samples;
    return mesh;
    }catch(error){
      // A failed replacement must not introduce a second live optical mesh.
      if(!canReuse)mesh.dispose(false,false);
      throw error;
    }
  }

  syncVisibilityHaze(state){
    const signature=this.visibilityHazeStateSignature(state),profile=this.visibilityHazeProfile(state);
    const sightSignature=(state?.map?.tiles||[]).map(tile=>{
      const visible=tile.atmosphericVisible===true?"1":"0";
      return profile?.emberScatter?`${visible}:${tile.visionBlocked?0:tile.volcanicRadiance||0};`:visible;
    }).join("");
    if(signature!==this.visibilityHazeSignature||(profile&&!this.visibilityHazeMesh)){
      const layout=(state?.map?.tiles||[]).map(tile=>`${tile.x},${tile.y}`).join("|");
      if(!profile||layout!==this.visibilityHazeTopologySignature){
        this.disposeVisibilityHaze();
      }
      if(profile){
        const previous=this.visibilityHazeMesh;
        const replacement=this.buildVisibilityHaze(state,profile,previous);
        // Own exactly one optical veil. Geometry/topology changes can require
        // a new Babylon mesh; retire its predecessor without disposing the
        // shared material. Otherwise old NIGHT geometry remains over DAY.
        this.visibilityHazeMesh=replacement;
        if(previous&&previous!==replacement&&!previous.isDisposed?.()){
          previous.dispose(false,false);
          this.visibilityHazeMetrics.meshRetirements=(this.visibilityHazeMetrics.meshRetirements||0)+1;
        }
      }
      this.visibilityHazeTopologySignature=profile?layout:"";
      this.visibilityHazeSignature=signature;
      this.visibilityHazeSightSignature=sightSignature;
      return;
    }
    if(!profile||!this.visibilityHazeMesh||sightSignature===this.visibilityHazeSightSignature)return;
    const byKey=new Map((state?.map?.tiles||[]).map(tile=>[this.surfaceResolver.keyOf(tile.x,tile.y),tile]));
    const colors=this.visibilityHazeMesh.getVerticesData(BABYLON.VertexBuffer.ColorKind);
    if(!colors)return;
    for(let i=0;i<this.visibilityHazeSamples.length;i++){
      const sample=this.visibilityHazeSamples[i],tile=byKey.get(this.surfaceResolver.keyOf(sample.x,sample.y));
      const sampleColor=this.visibilityHazeColor(tile,byKey,sample.ox,sample.oz,profile);
      for(let channel=0;channel<4;channel++)colors[i*4+channel]=sampleColor[channel];
    }
    this.visibilityHazeMesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind,colors);
    const classes=coverageClasses(colors);
    if(!sameCoverageClasses(this.visibilityHazeMesh.metadata.coverageClasses,classes)){
      const coverage=surfaceCoverageIndices(this.visibilityHazeMesh.metadata.fullIndices,colors);
      this.visibilityHazeMesh.setIndices(coverage.indices,null,true);
      this.visibilityHazeMesh.metadata.visibleTriangles=coverage.blendedCount/3;
      this.visibilityHazeMesh.metadata.skippedTriangles=coverage.skippedTriangles;
      this.visibilityHazeMesh.metadata.coverageClasses=classes;
    }
    this.visibilityHazeSightSignature=sightSignature;
  }

  syncAtmosphere(state){
    const environment=state?.presentation?.environment||{},weather=String(environment.weather||"CLEAR").toUpperCase(),timeOfDay=environment.timeOfDay==="NIGHT"?"NIGHT":"DAY";

    // Stage 13D: BabylonRenderer.syncSky owns the backdrop/clear colour. This
    // renderer only applies atmospheric transmission on top of that same
    // Environment weather state, so sky, fog and mist no longer fight over the
    // background. TacticalEngine/FOV remains the sole gameplay visibility owner.
    const climateFog=Number(environment.fogIntensity||0)>0;
    const profile=SCENE_FOG_PROFILE[timeOfDay]?.[climateFog?"FOG":weather]||null;
    // The fog shader variant is stable for every weather state. Zero density
    // is mathematically clear air; only the parameters change, not the program.
    if(this.scene.fogMode!==BABYLON.Scene.FOGMODE_EXP2)this.scene.fogMode=BABYLON.Scene.FOGMODE_EXP2;
    // Only one renderer may own physical visibility obscuration at a time.
    // When the existing line-of-sight haze is active, it uses TacticalEngine's
    // per-tile sight field; a camera-distance fog cannot share that ownership
    // without washing out the unit's own visible ground. Keep the EXP2 shader
    // variant stable, but disable distance fog while local haze owns the mask.
    // Other weather profiles continue to use their original atmospheric fog.
    const sightHaze=this.visibilityHazeProfile(state);
    const sceneDensity=sightHaze?0:Number(profile?.density||0);
    this.scene.fogDensity=sceneDensity;
    if(profile)this.scene.fogColor=new BABYLON.Color3(...profile.color);
    this.atmosphereState={
      weather,
      timeOfDay,
      globalSceneFog:!!sceneDensity,
      opticalObscurationOwner:sightHaze?"LOS_HAZE":"SCENE_FOG",
      sceneFogDensity:sceneDensity,
      sceneFogColor:profile?[...profile.color]:null,
      backdropOwner:"BabylonRenderer.syncSky",
      atmosphereWeatherLinked:true,
      visibilityOwner:"FOV",
      layeredVisibilityHaze:!!this.visibilityHazeProfile(state)
    };
  }

  timedEnvironmentSync(name,run){
    const started=performance.now();
    try{return run();}
    finally{
      globalThis.CardTacticsDiagnostics?.recordPerf?.(`environmentSync.${name}`,performance.now()-started);
    }
  }

  sync(state,presentationEvents=[]){
    const previousState=this.lastState;
    if(previousState?.map?.id!==state?.map?.id||Number(state?.round||0)<Number(previousState?.round||0)){this.clearMassFlows();this.massFlowTokens.clear();this.clearCardEffectPulses();this.clearMagicFieldDomes();this.clearMeteorBursts();this.seenPresentationSequences.clear();}
    this.lastState=state;
    // Retire an expired optical veil before any unrelated surface rebuild
    // can fail. Night and weather haze continue using the original path.
    if(this.visibilityHazeMesh&&!this.visibilityHazeProfile(state))this.disposeVisibilityHaze();
    this.timedEnvironmentSync("atmosphere",()=>this.syncAtmosphere(state));
    this.timedEnvironmentSync("surfaceLayers",()=>this.syncSurfaceLayers(state));
    this.timedEnvironmentSync("visibilityHaze",()=>this.syncVisibilityHaze(state));
    this.timedEnvironmentSync("weatherParticles",()=>this.syncWeatherParticles(state));
    this.timedEnvironmentSync("presentationEvents",()=>this.syncPresentationEvents(presentationEvents,state,previousState));
    this.timedEnvironmentSync("tornadoClusters",()=>this.syncTornadoClusters(state));
    this.timedEnvironmentSync("smokeClusters",()=>this.syncSmokeClusters(state));
    this.timedEnvironmentSync("fireFields",()=>this.syncFireFields(state));
    this.timedEnvironmentSync("friendlyVisibility",()=>this.syncFriendlyVisibility(state));
    this.timedEnvironmentSync("physicalLights",()=>this.syncFireLights(state));
    this.timedEnvironmentSync("lightField",()=>this.syncLightField(state));
    this.timedEnvironmentSync("fireGlows",()=>this.syncFireGlows(state));
    const visibleLights=new Set((state?.presentation?.environment?.lightSources||[]).filter(light=>light.visible).map(light=>`${light.x},${light.y}:${light.source}`));
    const alive=new Set(),magicFields=new Map();
    const env=state?.presentation?.environment;
    const jets=env?.volcanicAtmosphere?.phase==="ERUPTING"
      ?new Set((env.volcanicVents||[]).map(p=>`${p.x},${p.y}`)):null;
    for(const tile of state?.map?.tiles||[]){
      if(tile.activeFields?.length)this.collectMagicFieldTile(magicFields,tile);
      const surface=surfaceOf(tile)*ELEVATION_HEIGHT;
      const types=this.desiredNodeTypes(tile);
      if(jets?.has(`${tile.x},${tile.y}`)&&Number(tile.lavaDepth)>0)types.add("VOLCANIC_JET");
      for(const type of types){
        const key=keyOf(tile,type);alive.add(key);let node=this.nodes.get(key);
        if(!node){node=this.create(type,key,tile);if(!node)continue;this.nodes.set(key,node);}
        const level=type==="VOLCANIC_JET"?(Number(tile.elevation||0)+Number(tile.lavaDepth||0))*ELEVATION_HEIGHT:surface;
        node.position.set(tile.x*TILE_SIZE,level,tile.y*TILE_SIZE);
        let visible=tile.fogged?(visibleLights.has(key)?.70:0):1;
        node.getChildMeshes().forEach(mesh=>mesh.visibility=visible);
      }
    }
    this.syncMagicFieldDomes(magicFields);
    for(const[key,node]of this.nodes){
      if(alive.has(key))continue;
      this.animated.delete(key);node.dispose();this.nodes.delete(key);
    }
  }

  diagnostics(){
    const byType={};
    for(const node of this.nodes.values()){const type=node.metadata?.effectType||"UNKNOWN";byType[type]=(byType[type]||0)+1;}
    const surfaceLayers={};
    for(const[type,mesh]of this.surfaceMeshes)surfaceLayers[type]={
      activeTiles:Number(mesh.metadata?.activeTiles||0),
      mergedMesh:mesh.metadata?.mergedMesh===true
    };
    const visibleSightTiles=(this.lastState?.map?.tiles||[]).filter(tile=>tile.atmosphericVisible===true).length;
    const hazeProfile=this.visibilityHazeProfile(this.lastState);
    return{
      total:this.nodes.size,
      opticalSight:{night:this.lastState?.presentation?.environment?.timeOfDay==="NIGHT",
        moonlight:this.lastState?.presentation?.environment?.moonlight||"PARTIAL",
        visibleTiles:visibleSightTiles,totalTiles:this.lastState?.map?.tiles?.length||0,
        hazeActive:!!this.visibilityHazeMesh,hazeOpacity:Number(hazeProfile?.alpha||0)},
      byType,
      currentOverlay:false,
      currentVisualOwner:"WaterRenderer",
      waterFlowPresentation:"animated-water-surface",
      surfaceLayers,surfaceLayerMetrics:{...this.surfaceLayerMetrics},visibilityHazeMetrics:{...this.visibilityHazeMetrics},
      visualSurfaceResolver:true,
      microRegionSurfaceLayers:true,
      perTileSnowBoxes:false,
      perTileIceGrounds:false,
      perTileCurrentGrounds:false,
      mudIntegratedIntoTerrain:true,
      weatherParticles:this.weatherPresentation||{rainActive:false,rainEmitRate:0,mistActive:false,mistEmitRate:0,globalSceneFog:false},
      atmosphere:this.atmosphereState||{globalSceneFog:false,visibilityOwner:"FOV"},
      visibilityHaze:this.visibilityHazeMesh?{active:true,tiles:Number(this.visibilityHazeMesh.metadata?.activeTiles||0),visibleTriangles:this.visibilityHazeMesh.metadata?.visibleTriangles,skippedTriangles:this.visibilityHazeMesh.metadata?.skippedTriangles,softBoundary:true,sharedWorldVertices:this.visibilityHazeMesh.metadata?.sharedWorldVertices===true,uniqueVertices:this.visibilityHazeMesh.metadata?.uniqueVertices,reusedBoundaryVertices:this.visibilityHazeMesh.metadata?.reusedBoundaryVertices,candidateBoundaryHeightConflicts:this.visibilityHazeMesh.metadata?.candidateBoundaryHeightConflicts,maxBoundaryHeightConflict:this.visibilityHazeMesh.metadata?.maxBoundaryHeightConflict}:{active:false,tiles:0,softBoundary:true},
      smokeDensityFromEffectDetails:true,
      smokePresentation:{clusters:this.smokeClusters.size,risingParticles:false,mergedHaze:true,visionOwner:"EnvironmentEngine.visionModifier"},
      firePresentation:{radianceFields:this.fireFields.size,flickeringFlames:true,adjacentHeatGlow:true},
      snowPresentation:{screenFallDominant:true,windDeflection:true,blizzardDiagonalFall:true},
      rainImpactPool:{size:this.rainImpacts.length,active:this.rainImpacts.filter(item=>item.active).length},
      massFlowPresentation:{...this.massFlowStats,active:this.massFlowEffects.length,pool:this.massFlowPool.length},
      lightningBursts:this.lightningBursts.length,
      meteorBursts:this.meteorBursts.length,
      magicFieldDomes:[...(this.magicFieldDomes?.values()||[])].map(e=>({...e.mesh.metadata})),
      fireGlows:this.fireGlows.size,
      structureGlows:[...this.fireGlows.values()].filter(mesh=>mesh.metadata?.source==="CORE_LIGHT"||mesh.metadata?.source==="CAPTURE_LIGHT").length,
      fireLights:{physicalLights:this.fireLights.filter(light=>light.isEnabled()).length,
        cellField:{active:!!this.lightFieldMesh,cells:this.lightFieldCells,
          exposedSurfaceAligned:this.lightFieldMesh?.metadata?.exposedSurfaceAligned===true},globalLightLimit:null,fireClusters:true,spatialMembership:this.lightMembershipDiagnostics||null},
      electrifiedPresentation:"sparse-surface-arcs",
      perTileElectricRings:false
    };
  }
}
