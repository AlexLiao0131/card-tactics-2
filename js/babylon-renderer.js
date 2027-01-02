import {PalaceScenery} from "./palace-scenery.js";
import {isMobileGraphicsDevice,setSceneGraphicsProfile,publishWebGLUniformBufferStageCap} from "./graphics-profile.js";
import {AudioManager} from "./audio-manager.js";
import { BattleCamera } from "./battle-camera.js?rev=20261207-classic-opening-v2";
import { TerrainRenderer } from "./terrain-renderer.js";
import { WaterRenderer } from "./water-renderer.js";
import { UnitRenderer } from "./unit-renderer.js?rev=20261207-aquatic-footing";
import { VfxManager } from "./vfx-manager.js?rev=20261204-composite-formation-1";









import { UnitHudOverlay } from "./unit-hud-overlay.js?v=20270102-authored-portrait-focus";
import { ObjectiveRenderer } from "./objective-renderer.js";
import { MapObjectRenderer } from "./map-object-renderer.js?v=20261206-volcanic-scrub";
import { EnvironmentRenderer } from "./environment-renderer.js?rev=20261118-avreshi-vfx-2";
import { HighlightRenderer } from "./highlight-renderer.js";
import { GridPicker } from "./grid-picker.js";
import { BattleInputController } from "./battle-input-controller.js";
import { TILE_SIZE,ELEVATION_HEIGHT,UNIT_VISUAL_HEIGHT } from "./coordinate-system.js";

// Babylon 9.40's raw float upload redefines even an unchanged bone texture.
// Keep the original metadata/mipmap/rebuild path and replace only that GL call.
export function attachMobileBoneTextures(scene,B){
 const engine=scene?.getEngine?.(), gl=engine?._gl, proto=B?.Skeleton?.prototype;
 if(B?.Engine?.Version!=="9.40.0"||engine?.webGLVersion!==2||
   !proto?.prepare||!gl?.texImage2D||!gl?.texSubImage2D||!engine?.updateRawTexture||
   !scene?.onDisposeObservable?.addOnce)return false;
 const oldPrepare=proto.prepare, oldUpdate=engine.updateRawTexture, oldImage=gl.texImage2D, sub=gl.texSubImage2D;
 let depth=0, raw=null, slots=new WeakMap();
 const reset=()=>{slots=new WeakMap();};
 function prepare(...a){
   if(this.getScene?.()!==scene)return oldPrepare.apply(this,a);
   depth++;
   try{return oldPrepare.apply(this,a);}
   finally{depth--;}
 }
 function update(...a){
   const previous=raw, t=a[0];
   raw=depth>0&&t?.source===3?t:null;
   try{return oldUpdate.apply(this,a);}
   finally{raw=previous;}
 }
 function image(...a){
   const t=raw;
   if(t&&a.length===9&&a[0]===gl.TEXTURE_2D&&a[1]===0&&a[2]===gl.RGBA32F&&
     a[4]===1&&a[5]===0&&a[6]===gl.RGBA&&a[7]===gl.FLOAT&&
     a[8] instanceof Float32Array&&a[8].length===a[3]*4&&!gl.isContextLost()){
     // The bound handle is the identity that is replaced on context rebuild.
     const handle=gl.getParameter(gl.TEXTURE_BINDING_2D);
     if(handle&&handle===t._hardwareTexture?.underlyingResource){
       if(slots.get(handle)===a[3])return sub.call(this,a[0],0,0,0,a[3],1,a[6],a[7],a[8]);
       const ret=oldImage.apply(this,a);
       slots.set(handle,a[3]);
       return ret;
     }
   }
   return oldImage.apply(this,a);
 }
 const observables=[engine.onContextLostObservable,engine.onContextRestoredObservable];
 const observers=[];
 function dispose(){
   reset();
   if(proto.prepare===prepare)proto.prepare=oldPrepare;
   if(engine.updateRawTexture===update)engine.updateRawTexture=oldUpdate;
   if(gl.texImage2D===image)gl.texImage2D=oldImage;
   observers.forEach((h,i)=>observables[i]?.remove(h));
 }
 try{
   proto.prepare=prepare; engine.updateRawTexture=update; gl.texImage2D=image;
   observables.forEach((o,i)=>{if(o?.add)observers[i]=o.add(reset);});
   scene.onDisposeObservable.addOnce(dispose);
   return true;
 }catch(_){dispose();return false;}
}

const SKY_PROFILES=Object.freeze({
  DAY:Object.freeze({
    VOLCANIC:Object.freeze({zenith:[.21,.14,.18],upper:[.34,.20,.20],horizon:[.66,.32,.17],cloud:.86,cloudColor:[.15,.105,.13]}),
    SCORCHING_SUN:Object.freeze({zenith:[.20,.45,.76],upper:[.48,.68,.88],horizon:[1.00,.72,.40],cloud:.04,cloudColor:[1.00,.88,.69]}),
    CLEAR:Object.freeze({zenith:[.19,.43,.73],upper:[.46,.68,.88],horizon:[.82,.86,.82],cloud:.12,cloudColor:[.95,.96,.94]}),
    FOG:Object.freeze({zenith:[.39,.47,.53],upper:[.53,.59,.62],horizon:[.69,.70,.67],cloud:.62,cloudColor:[.76,.78,.77]}),
    RAIN:Object.freeze({zenith:[.19,.28,.36],upper:[.30,.39,.45],horizon:[.48,.52,.52],cloud:.70,cloudColor:[.55,.59,.61]}),
    HEAVY_RAIN:Object.freeze({zenith:[.12,.19,.26],upper:[.21,.29,.35],horizon:[.38,.42,.43],cloud:.82,cloudColor:[.43,.47,.49]}),
    THUNDERSTORM:Object.freeze({zenith:[.07,.11,.18],upper:[.14,.21,.29],horizon:[.29,.34,.38],cloud:.92,cloudColor:[.34,.39,.43]}),
    TYPHOON:Object.freeze({zenith:[.07,.13,.17],upper:[.13,.21,.25],horizon:[.25,.31,.32],cloud:.96,cloudColor:[.31,.37,.39]}),
    SNOW:Object.freeze({zenith:[.37,.53,.70],upper:[.59,.72,.83],horizon:[.86,.88,.86],cloud:.48,cloudColor:[.94,.95,.94]}),
    BLIZZARD:Object.freeze({zenith:[.25,.33,.41],upper:[.42,.49,.55],horizon:[.71,.73,.72],cloud:.90,cloudColor:[.80,.82,.81]})
  }),
  NIGHT:Object.freeze({
    VOLCANIC:Object.freeze({zenith:[.085,.058,.085],upper:[.23,.12,.16],horizon:[.63,.24,.11],cloud:.90,cloudColor:[.10,.075,.095],stars:0}),
    SCORCHING_SUN:Object.freeze({zenith:[.012,.021,.060],upper:[.026,.052,.105],horizon:[.080,.105,.145],cloud:.05,cloudColor:[.18,.21,.27],stars:.90}),
    CLEAR:Object.freeze({zenith:[.010,.018,.055],upper:[.024,.050,.105],horizon:[.075,.105,.150],cloud:.08,cloudColor:[.17,.21,.28],stars:1}),
    FOG:Object.freeze({zenith:[.045,.058,.080],upper:[.070,.088,.110],horizon:[.120,.135,.145],cloud:.62,cloudColor:[.15,.17,.19],stars:0}),
    RAIN:Object.freeze({zenith:[.020,.030,.050],upper:[.040,.058,.078],horizon:[.090,.105,.115],cloud:.72,cloudColor:[.12,.14,.17],stars:0}),
    HEAVY_RAIN:Object.freeze({zenith:[.012,.020,.038],upper:[.027,.040,.058],horizon:[.065,.080,.092],cloud:.84,cloudColor:[.09,.11,.14],stars:0}),
    THUNDERSTORM:Object.freeze({zenith:[.008,.014,.030],upper:[.020,.032,.050],horizon:[.055,.068,.083],cloud:.94,cloudColor:[.075,.09,.12],stars:0}),
    TYPHOON:Object.freeze({zenith:[.008,.017,.027],upper:[.020,.036,.046],horizon:[.055,.075,.082],cloud:.97,cloudColor:[.075,.10,.11],stars:0}),
    SNOW:Object.freeze({zenith:[.030,.045,.075],upper:[.060,.085,.120],horizon:[.125,.145,.160],cloud:.50,cloudColor:[.20,.23,.27],stars:.28}),
    BLIZZARD:Object.freeze({zenith:[.022,.032,.050],upper:[.048,.062,.078],horizon:[.105,.118,.125],cloud:.92,cloudColor:[.15,.17,.19],stars:0})
  })
});


const LIGHTING_PROFILES=Object.freeze({
  DAY:Object.freeze({
    VOLCANIC:Object.freeze({label:"VOLCANIC_CINDER_DAY",balance:"ASH_DIFFUSE",sun:[1,.54,.31],hemi:[.92,.76,.71],ground:[.36,.20,.15],fill:[.69,.44,.40],ambient:[.22,.13,.12],sunIntensity:.54,hemiIntensity:.80,fillIntensity:.31,ambientScale:1,shadowDarkness:.29}),
    SCORCHING_SUN:Object.freeze({label:"WARM_HARSH_DAYLIGHT",balance:"DIRECT_HARD",sun:[1.00,.84,.60],hemi:[.92,.96,1.00],ground:[.29,.24,.15],fill:[.60,.73,.96],ambient:[.19,.18,.12],sunIntensity:.93,hemiIntensity:.62,fillIntensity:.24,ambientScale:.96,shadowDarkness:.42}),
    CLEAR:Object.freeze({label:"NEUTRAL_WARM_DAYLIGHT",balance:"DIRECT_BALANCED",sun:[1.00,.95,.84],hemi:[.96,.98,1.00],ground:[.22,.27,.18],fill:[.66,.78,.94],ambient:[.18,.20,.15],sunIntensity:.82,hemiIntensity:.68,fillIntensity:.27,ambientScale:1,shadowDarkness:.34}),
    FOG:Object.freeze({label:"SOFT_COOL_OVERCAST",balance:"DIFFUSE_FLAT",sun:[.84,.87,.89],hemi:[.87,.91,.94],ground:[.24,.27,.25],fill:[.73,.81,.85],ambient:[.18,.20,.20],sunIntensity:.24,hemiIntensity:.70,fillIntensity:.31,ambientScale:1.08,shadowDarkness:.07}),
    RAIN:Object.freeze({label:"COOL_OVERCAST",balance:"DIFFUSE_COOL",sun:[.72,.80,.88],hemi:[.78,.87,.94],ground:[.18,.22,.22],fill:[.62,.75,.88],ambient:[.14,.17,.18],sunIntensity:.45,hemiIntensity:.68,fillIntensity:.31,ambientScale:.96,shadowDarkness:.14}),
    HEAVY_RAIN:Object.freeze({label:"COLD_OVERCAST",balance:"DIFFUSE_HEAVY",sun:[.60,.70,.80],hemi:[.68,.78,.86],ground:[.15,.19,.20],fill:[.54,.68,.82],ambient:[.12,.15,.17],sunIntensity:.28,hemiIntensity:.64,fillIntensity:.32,ambientScale:.90,shadowDarkness:.08}),
    THUNDERSTORM:Object.freeze({label:"COLD_STORM",balance:"DIFFUSE_STORM",sun:[.48,.60,.76],hemi:[.58,.69,.82],ground:[.11,.15,.18],fill:[.42,.57,.76],ambient:[.09,.12,.16],sunIntensity:.22,hemiIntensity:.57,fillIntensity:.29,ambientScale:.84,shadowDarkness:.06}),
    TYPHOON:Object.freeze({label:"COLD_TYPHOON",balance:"DIFFUSE_TYPHOON",sun:[.44,.57,.70],hemi:[.54,.66,.74],ground:[.10,.15,.16],fill:[.38,.54,.66],ambient:[.08,.12,.14],sunIntensity:.17,hemiIntensity:.55,fillIntensity:.28,ambientScale:.80,shadowDarkness:.05}),
    SNOW:Object.freeze({label:"COOL_WHITE_SNOW",balance:"BOUNCE_BRIGHT",sun:[.92,.96,1.00],hemi:[.94,.98,1.00],ground:[.30,.34,.36],fill:[.76,.86,1.00],ambient:[.20,.22,.23],sunIntensity:.58,hemiIntensity:.80,fillIntensity:.34,ambientScale:1.02,shadowDarkness:.14}),
    BLIZZARD:Object.freeze({label:"COLD_WHITE_BLIZZARD",balance:"DIFFUSE_WHITEOUT",sun:[.72,.82,.90],hemi:[.82,.90,.96],ground:[.22,.26,.28],fill:[.64,.76,.88],ambient:[.16,.18,.20],sunIntensity:.25,hemiIntensity:.72,fillIntensity:.34,ambientScale:1,shadowDarkness:.06})
  }),
  NIGHT:Object.freeze({
    VOLCANIC:Object.freeze({label:"VOLCANIC_CINDER_NIGHT",balance:"LAVA_ASH_BOUNCE",sun:[.92,.53,.31],hemi:[.77,.58,.56],ground:[.46,.22,.15],fill:[1,.46,.26],ambient:[.24,.135,.115],sunIntensity:.19,hemiIntensity:.51,fillIntensity:.31,ambientScale:1,shadowDarkness:.12}),
    SCORCHING_SUN:Object.freeze({label:"COOL_MOONLIGHT",balance:"MOONLIT",sun:[.44,.55,.78],hemi:[.45,.58,.82],ground:[.055,.070,.105],fill:[.28,.38,.62],ambient:[.045,.060,.095],sunIntensity:.10,hemiIntensity:.25,fillIntensity:.08,ambientScale:.96,shadowDarkness:.08}),
    CLEAR:Object.freeze({label:"COOL_MOONLIGHT",balance:"MOONLIT",sun:[.44,.55,.78],hemi:[.45,.58,.82],ground:[.055,.070,.105],fill:[.28,.38,.62],ambient:[.045,.060,.095],sunIntensity:.10,hemiIntensity:.25,fillIntensity:.08,ambientScale:1,shadowDarkness:.08}),
    FOG:Object.freeze({label:"MUTED_MOONLIGHT",balance:"MOON_DIFFUSE",sun:[.42,.49,.61],hemi:[.48,.56,.66],ground:[.065,.075,.085],fill:[.30,.36,.48],ambient:[.055,.065,.080],sunIntensity:.035,hemiIntensity:.25,fillIntensity:.09,ambientScale:1.08,shadowDarkness:.03}),
    RAIN:Object.freeze({label:"COLD_RAIN_NIGHT",balance:"MOON_DIFFUSE_RAIN",sun:[.34,.45,.64],hemi:[.39,.51,.68],ground:[.045,.060,.080],fill:[.23,.34,.54],ambient:[.035,.050,.075],sunIntensity:.055,hemiIntensity:.24,fillIntensity:.085,ambientScale:.96,shadowDarkness:.04}),
    HEAVY_RAIN:Object.freeze({label:"COLD_DARK_NIGHT",balance:"MOON_DIFFUSE_DARK",sun:[.28,.38,.56],hemi:[.33,.44,.60],ground:[.038,.050,.070],fill:[.19,.28,.46],ambient:[.028,.040,.064],sunIntensity:.035,hemiIntensity:.21,fillIntensity:.08,ambientScale:.90,shadowDarkness:.025}),
    THUNDERSTORM:Object.freeze({label:"BLUE_STORM_NIGHT",balance:"MOON_STORM",sun:[.24,.34,.54],hemi:[.28,.40,.59],ground:[.030,.045,.065],fill:[.16,.25,.44],ambient:[.022,.034,.060],sunIntensity:.03,hemiIntensity:.19,fillIntensity:.07,ambientScale:.84,shadowDarkness:.02}),
    TYPHOON:Object.freeze({label:"BLUE_TYPHOON_NIGHT",balance:"MOON_TYPHOON",sun:[.23,.35,.50],hemi:[.27,.40,.54],ground:[.030,.045,.060],fill:[.15,.25,.40],ambient:[.022,.035,.054],sunIntensity:.025,hemiIntensity:.18,fillIntensity:.065,ambientScale:.80,shadowDarkness:.02}),
    SNOW:Object.freeze({label:"PALE_SNOW_MOONLIGHT",balance:"MOON_SNOW_BOUNCE",sun:[.55,.64,.82],hemi:[.60,.70,.88],ground:[.085,.10,.13],fill:[.36,.47,.70],ambient:[.060,.075,.11],sunIntensity:.075,hemiIntensity:.30,fillIntensity:.10,ambientScale:1.02,shadowDarkness:.06}),
    BLIZZARD:Object.freeze({label:"COLD_WHITE_NIGHT",balance:"MOON_WHITEOUT",sun:[.42,.52,.68],hemi:[.48,.60,.74],ground:[.065,.080,.10],fill:[.29,.40,.58],ambient:[.045,.060,.085],sunIntensity:.04,hemiIntensity:.25,fillIntensity:.09,ambientScale:1,shadowDarkness:.03})
  })
});

// Rendered only when the published moon phase, weather or day/night sky changes.
// The terminator samples one spherical cross-section per pixel column; no
// per-frame mesh, second scene light or client-side moon simulation.
function paintWorldMoon(context,phaseId,visibility,blend){
  const phases=["NEW","WAXING_CRESCENT","FIRST_QUARTER","WAXING_GIBBOUS","FULL",
    "WANING_GIBBOUS","LAST_QUARTER","WANING_CRESCENT"];
  const ix=phases.indexOf(phaseId),phase=ix<0?2:ix;
  const brightness=[0,.15,.5,.8,1,.8,.5,.15][phase];
  if(!brightness||blend<=.01||visibility<=.01)return;
  const cx=193,cy=54,r=16,alpha=Math.max(0,Math.min(1,blend*visibility));
  context.save();context.globalAlpha=alpha;
  context.fillStyle="rgba(208,218,239,.13)";
  context.beginPath();context.arc(cx,cy,r+2,0,Math.PI*2);context.fill();
  context.fillStyle="rgba(46,55,73,.75)";
  context.beginPath();context.arc(cx,cy,r,0,Math.PI*2);context.fill();
  const waxing=phase>=1&&phase<=4;
  context.fillStyle="rgb(235,237,242)";
  for(let y=-r;y<=r;y+=.5){
    const rim=Math.sqrt(Math.max(0,r*r-y*y));
    const terminator=(waxing?1-2*brightness:2*brightness-1)*rim;
    if(waxing)context.fillRect(cx+terminator,cy+y,rim-terminator,.7);
    else context.fillRect(cx-rim,cy+y,terminator+rim,.7);
  }
  context.restore();
}
function skyCss(color,alpha=1){
  const c=(color||[0,0,0]).map(value=>Math.round(Math.max(0,Math.min(1,Number(value||0)))*255));
  return`rgba(${c[0]},${c[1]},${c[2]},${Math.max(0,Math.min(1,Number(alpha||0)))})`;
}

function mixSkyColor(a,b,t){
  const amount=Math.max(0,Math.min(1,Number(t||0)));
  return(a||[0,0,0]).map((value,index)=>value+((b?.[index]??0)-value)*amount);
}
function mixSkyNumber(a,b,t){
  const amount=Math.max(0,Math.min(1,Number(t||0)));
  return Number(a||0)+(Number(b||0)-Number(a||0))*amount;
}

export class BabylonRenderer{
  constructor(canvas,state,{onTilePicked}={}){
    this.canvas=canvas;
    // No code path captures the WebGL back buffer. Retaining it costs an extra
    // presentation buffer on mobile GPUs; OS screenshots are unaffected.
    this.engine=new BABYLON.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true});
    publishWebGLUniformBufferStageCap(this.engine);
    this.scene=new BABYLON.Scene(this.engine);
    // The tactical DOM input controller explicitly raycasts GridPicker when
    // needed. Hover/drag/rotate must not trigger a second Babylon scene-wide
    // pointer-move scan on every event (official scene optimization).
    this.scene.skipPointerMovePicking=true;
    this.graphicsProfile=setSceneGraphicsProfile(this.scene);
    if(this.graphicsProfile.id==="performance"&&isMobileGraphicsDevice())attachMobileBoneTextures(this.scene,BABYLON);
    this.scene.clearColor=new BABYLON.Color4(.035,.055,.08,1);
    this.subsystemErrors=new Map();
    this.skySignature="";
    const initialNight=String(state?.presentation?.environment?.timeOfDay||"DAY").toUpperCase()==="NIGHT";
    this.visualDayNightBlend=initialNight?1:0;
    this.visualDayNightStart=this.visualDayNightBlend;
    this.visualDayNightTarget=this.visualDayNightBlend;
    this.visualDayNightElapsed=0;
    this.visualDayNightDuration=1.6;
    this.skyTransitionAccumulator=0;
    this.createSkyLayer();
    this.syncSky(state,true);

    this.hemi=new BABYLON.HemisphericLight("hemi",new BABYLON.Vector3(0,1,0),this.scene);
    this.sun=new BABYLON.DirectionalLight("sun",new BABYLON.Vector3(-.6,-1,-.35),this.scene);
    this.sun.position=new BABYLON.Vector3(10,18,10);

    // Scene-wide fill light: opposite horizontal direction, still angled downward.
    // This is a real lighting layer, not a terrain/tile special case.
    this.fill=new BABYLON.DirectionalLight("fill",new BABYLON.Vector3(.55,-.72,.42),this.scene);
    this.fill.position=new BABYLON.Vector3(-10,14,-10);

    // One scene-wide directional shadow map follows the primary sun. Keep it at
    // The same casters and lighting with a device-specific shadow target.
    const shadowSize=Math.min(this.graphicsProfile.shadowSize,this.engine.getCaps()?.maxTextureSize??1024);
    this.shadowGenerator=new BABYLON.ShadowGenerator(shadowSize,this.sun);
    this.shadowGenerator.bias=.0008;
    this.shadowGenerator.normalBias=.025;
    // Closed 3D casters use their back faces for the depth map. Their lit front
    // faces then avoid sampling their own quantized depth (striped shadow acne).
    // Keep the small existing biases and real cast/receive shadows; billboards
    // and ground-contact decorations stay excluded by collectShadowCasters().
    this.shadowGenerator.forceBackFacesOnly=true;
    this.shadowGenerator.transparencyShadow=true;
    this.sun.autoCalcShadowZBounds=true;
    this.sun.autoUpdateExtends=true;
    if(this.engine.webGLVersion>=2){
      this.shadowGenerator.usePercentageCloserFiltering=true;
      if(BABYLON.ShadowGenerator.QUALITY_LOW!=null){
        this.shadowGenerator.filteringQuality=this.graphicsProfile.id==="high"?(BABYLON.ShadowGenerator.QUALITY_MEDIUM??BABYLON.ShadowGenerator.QUALITY_LOW):BABYLON.ShadowGenerator.QUALITY_LOW;
      }
    }else{
      this.shadowGenerator.usePoissonSampling=true;
    }

    // Read-only shadow target submission timer. This measures CPU time spent
    // issuing the shadow-map render, NOT asynchronous GPU time. Combined with
    // the surface-pass triangle audit it distinguishes persistent render cost
    // from environment-sync spikes without altering lighting or shadows.
    this.shadowPassStart=0;
    this.shadowPassCpuMs=0;
    this.shadowCache={dirty:true,lastRefreshAt:-Infinity,lastView:null,hasUnitCasters:false,hasWindCasters:false,
      scheduled:0,reused:0,actualPasses:0,fullRate:0,staticReuses:0,refreshReasons:{dirty:0,view:0,active:0,settled:0,idleCadence:0}};
    this.contextFirstDrawPending=false;
    this.engine.onContextLostObservable?.add(()=>{this.contextFirstDrawPending=false;});
    this.engine.onContextRestoredObservable?.add(()=>{
      publishWebGLUniformBufferStageCap(this.engine);
      this.shadowCache.dirty=true;
      this.contextFirstDrawPending=globalThis.CardTacticsDiagnostics?.isEnabled?.()===true;
    });
    const shadowTarget=this.shadowGenerator.getShadowMap();
    shadowTarget?.onBeforeBindObservable?.add(()=>{this.shadowPassStart=performance.now();this.shadowCache.actualPasses++;});
    shadowTarget?.onAfterUnbindObservable?.add(()=>{
      if(this.shadowPassStart){this.shadowPassCpuMs+=performance.now()-this.shadowPassStart;this.shadowPassStart=0;}
    });

    this.syncLighting(state);

    this.camera=new BattleCamera(this.scene,canvas,state);
    this.terrain=new TerrainRenderer(this.scene);
    // Water shoreline clipping reuses the exact terrain ring samples. Renderer
    // layers stay visual-only, but they now agree on one geometric surface.
    this.water=new WaterRenderer(this.scene,this.terrain);
    // Props use the same published terrain geometry as water. No second surface resolver.
    this.mapObjects=new MapObjectRenderer(this.scene,this.terrain);
    this.palaceScenery=new PalaceScenery(this.scene);
    this.environment=new EnvironmentRenderer(this.scene,null);
    this.environment.onVolcanicEruption=()=>this.camera.startEruptionShake();
    // Water publishes D/Q wet polygons before EnvironmentRenderer.sync().
    // Ice is a visual state of that surface, not an independent terrain grid.
    this.environment.water=this.water;
    this.objectives=new ObjectiveRenderer(this.scene,{environment:this.environment,terrain:this.terrain});
    this.highlights=new HighlightRenderer(this.scene,{terrain:this.terrain,environment:this.environment});
    this.units=new UnitRenderer(this.scene,{terrain:this.terrain});
    // Only a live falling meteor can hold a result. Disposal and missing visuals fail open.
    this.units.cardImpactBursts=()=>this.environment.meteorBursts;
    this.units.waveContactReady=(sequence,origin)=>this.water.waveContactReady(sequence,origin);
    this.units.waveSurfaceY=(sequence,point)=>this.water.waveSurfaceY(sequence,point);
    this.units.setHealthBarsEnabled(UnitHudOverlay.healthBarsEnabled());
    const releaseHealthPreference=UnitHudOverlay.subscribeHealthBars(enabled=>this.units.setHealthBarsEnabled(enabled));
    this.scene.onDisposeObservable.addOnce(releaseHealthPreference);
    this.vfxManager=new VfxManager(this.scene,{units:this.units,particleTexture:this.environment.snowTexture});
    this.environment.particlePool=this.vfxManager.particlePool;
    this.unitHud=new UnitHudOverlay(this.scene,this.engine,canvas,this.camera.camera,this.vfxManager);
    this.unitHud.bindCraterSelection(onTilePicked);
    this.picker=new GridPicker(this.scene,canvas,{
      getMoltenMesh:()=>this.water?.moltenMesh,
      getTerrainMeshes:()=>[this.terrain.meshes.get("surface"),this.terrain.meshes.get("cliffs")].filter(Boolean)
    });
    this.input=new BattleInputController(canvas,{camera:this.camera,picker:this.picker,onTilePicked:(x,y,options)=>{if(!options?.aimOnly)this.units.pickGroundHealthTarget(x,y,this.lastState);return onTilePicked?.(x,y,options);},getAreaAim:()=>{const state=this.lastState;if(state?.presentation?.areaAimActive!==true)return null;const pending=this.pendingAreaAim;if(pending?.state===state)return {center:pending.center,contains:(x,y)=>pending.cells.some(t=>t.x===x&&t.y===y)||(pending.center.x===x&&pending.center.y===y)};return {center:state.presentation.aimCenter,contains:(x,y)=>{const t=state.map.tiles.find(t=>t.x===x&&t.y===y);return !!(t?.aimPreview||t?.aimCenter);}};}});
    this.scene.onDisposeObservable.addOnce(()=>this.input.dispose());

    this.performanceStats={frameMs:0,renderMs:0,syncSubsystemMs:{}};
    // Read-only commit audit: distinguish one long JS synchronization from a
    // scene resource replacement or a rendering spike. No alternate renderer.
    this.presentationCommitHistory=[];
    this.frameSample={start:performance.now(),count:0,frameTotal:0,framePeak:0,
      renderTotal:0,renderPeak:0,shadowTotal:0,shadowPeak:0};
    this.lastDrawCallsCounter=null;
    this.engine.runRenderLoop(()=>{
      // This same renderer only draws when the battle screen is active.
      // Title, deck preparation and other menu screens have no scene rendering,
      // GPU uploads or animation updates, including after returning from battle.
      if(!this.canvas.parentElement?.classList.contains("active"))return;
      const traceContext=this.contextFirstDrawPending;
      if(traceContext){
        this.contextFirstDrawPending=false;
        globalThis.CardTacticsDiagnostics?.resourceBoundary?.("WEBGL_RECOVERY_FIRST_FRAME_BEGIN");
      }
      const frameStart=performance.now();
      // The one Babylon render clock also owns snapshot -> scene publication.
      // This prevents a separate UI requestAnimationFrame from drawing stale
      // terrain, water or character versions on the previous/next GPU frame.
      if(this.presentationFrameSync)
        this.syncSubsystem("presentationFrameSync",()=>this.presentationFrameSync());
      if(this.input.gesture?.pendingPoint)this.syncSubsystem("areaAimInput",()=>this.input.flushAimDrag());
      if(this.pendingAreaAim)this.syncSubsystem("areaAim",()=>this.flushAreaAim());
      const dt=Math.min(.05,Math.max(0,Number(this.engine.getDeltaTime()||16)/1000));
      this.updateDayNightTransition(dt);
      this.units.updateFrame();
      this.vfxManager.updateFrame();
      try{AudioManager.frame(this.units,this.vfxManager);}catch(_){}
      const renderStart=performance.now();
      this.shadowPassCpuMs=0;
      this.prepareShadowRefresh(renderStart);
      const trace=this.pendingCrashTrace;
      if(trace)globalThis.CardTacticsDiagnostics?.crashStep?.("SCENE_DRAW_BEGIN",trace);
      this.scene.render();
      if(!this.engine._gl?.isContextLost?.())this.units.rosterPilot?.finishWeatherModelFrame();
      if(trace){
        this.pendingCrashTrace=null;
        globalThis.CardTacticsDiagnostics?.crashStep?.("SCENE_DRAW_END",trace);
      }
      this.lastCompletedDrawAt=performance.now();
      if(traceContext)globalThis.CardTacticsDiagnostics?.resourceBoundary?.("WEBGL_RECOVERY_FIRST_FRAME_END");
      const renderMs=this.lastCompletedDrawAt-renderStart;
      this.performanceStats.renderMs=Math.round(renderMs*100)/100;
      this.performanceStats.shadowPassCpuMs=Math.round(this.shadowPassCpuMs*100)/100;
      // Residual includes transparent AND opaque scene submissions and driver
      // waiting; do not mistake it for an isolated GPU transparency query.
      this.performanceStats.nonShadowCpuMs=Math.round(Math.max(0,renderMs-this.shadowPassCpuMs)*100)/100;
      this.unitHud.updateFrame();
      const frameMs=performance.now()-frameStart;
      this.performanceStats.frameMs=Math.round(frameMs*100)/100;
      const sample=this.frameSample;
      sample.count++;sample.frameTotal+=frameMs;sample.renderTotal+=renderMs;
      sample.shadowTotal+=this.shadowPassCpuMs;
      sample.shadowPeak=Math.max(sample.shadowPeak,this.shadowPassCpuMs);
      sample.framePeak=Math.max(sample.framePeak,frameMs);
      sample.renderPeak=Math.max(sample.renderPeak,renderMs);
      if(performance.now()-sample.start>=5000){
        const rounded=v=>Math.round(v*100)/100;
        this.performanceStats.frameMeanMs=rounded(sample.frameTotal/sample.count);
        this.performanceStats.framePeakMs=rounded(sample.framePeak);
        this.performanceStats.renderMeanMs=rounded(sample.renderTotal/sample.count);
        this.performanceStats.renderPeakMs=rounded(sample.renderPeak);
        this.performanceStats.shadowPassCpuMeanMs=rounded(sample.shadowTotal/sample.count);
        this.performanceStats.shadowPassCpuPeakMs=rounded(sample.shadowPeak);
        // Diagnostic counters only, sampled once per 5-second window. These
        // distinguish scene overdraw/draw calls from one-off sync spikes.
        // Babylon's engine draw-call counter accumulates across frames.
        // Report WINDOW DELTA / FRAMES, never the raw 30-million-like total as
        // if that were one frame. A reset/discontinuity is reported as unknown.
        const counter=Number(this.engine._drawCalls?.current);
        const valid=Number.isFinite(counter)&&counter>=0;
        const delta=valid&&this.lastDrawCallsCounter!=null&&counter>=this.lastDrawCallsCounter
          ?counter-this.lastDrawCallsCounter:null;
        this.performanceStats.drawCallsPerFrame=delta==null?null:rounded(delta/sample.count);
        this.performanceStats.drawCallsWindow=delta;
        this.performanceStats.drawCallsCounterTotal=valid?counter:null;
        this.lastDrawCallsCounter=valid?counter:null;
        // Babylon can clear its active list after the frame. Zero here is
        // not proof that an actively rendering 3D scene has zero active meshes.
        const observed=this.scene.getActiveMeshes?.()?.length??null;
        this.performanceStats.activeMeshes=observed===0&&this.scene.meshes?.length>0?null:observed;
        this.performanceStats.activeMeshesReliable=this.performanceStats.activeMeshes!==null;
        globalThis.CardTacticsDiagnostics?.recordPerf?.("frame.cpuElapsed",this.performanceStats.framePeakMs);
        globalThis.CardTacticsDiagnostics?.recordPerf?.("scene.renderElapsed",this.performanceStats.renderPeakMs);
        globalThis.CardTacticsDiagnostics?.recordPerf?.("scene.shadowPassSubmit",this.performanceStats.shadowPassCpuPeakMs);
        globalThis.CardTacticsDiagnostics?.recordFrameWindow?.({start:sample.start,wallMs:performance.now()-sample.start,count:sample.count,frameTotal:sample.frameTotal,renderTotal:sample.renderTotal,shadowTotal:sample.shadowTotal});
        sample.start=performance.now();sample.count=0;
        sample.frameTotal=0;sample.framePeak=0;sample.renderTotal=0;sample.renderPeak=0;
        sample.shadowTotal=0;sample.shadowPeak=0;
      }
    });

    this.pvpSafeResizeHandler=()=>this.resize();
    window.addEventListener("resize",this.pvpSafeResizeHandler);
  }

  createSkyLayer(){
    // Stage 13A: one opaque screen-space atmospheric background. The upper part
    // is sky; below the horizon it fades into darker, low-saturation distant air
    // instead of continuing blue sky underneath the battlefield. It is redrawn
    // only when weather/day-night changes, so mobile still pays one tiny draw.
    this.skyTexture=new BABYLON.DynamicTexture(
      "battle-sky-texture",
      {width:256,height:256},
      this.scene,
      false,
      BABYLON.Texture.BILINEAR_SAMPLINGMODE
    );
    this.skyTexture.hasAlpha=false;
    this.skyTexture.wrapU=this.skyTexture.wrapV=BABYLON.Texture.CLAMP_ADDRESSMODE;
    this.skyLayer=new BABYLON.Layer("battle-sky",null,this.scene,true);
    this.skyLayer.texture=this.skyTexture;
    this.skyLayer.isBackground=true;
  }

  syncVisualTimeTarget(state){
    const target=String(state?.presentation?.environment?.timeOfDay||"DAY").toUpperCase()==="NIGHT"?1:0;
    if(target===this.visualDayNightTarget)return;
    this.visualDayNightStart=this.visualDayNightBlend;
    this.visualDayNightTarget=target;
    this.visualDayNightElapsed=0;
    this.skyTransitionAccumulator=0;
  }

  updateDayNightTransition(dt){
    if(Math.abs(this.visualDayNightBlend-this.visualDayNightTarget)<1e-5)return;
    this.visualDayNightElapsed+=Math.max(0,Number(dt||0));
    const raw=Math.max(0,Math.min(1,this.visualDayNightElapsed/Math.max(.001,this.visualDayNightDuration)));
    const eased=raw*raw*(3-2*raw);
    this.visualDayNightBlend=this.visualDayNightStart+(this.visualDayNightTarget-this.visualDayNightStart)*eased;

    // Lighting interpolation is cheap, so keep it visually smooth every frame.
    // The 256px DynamicTexture is redrawn only ~15 fps during the short transition
    // so a day/night fade cannot become a new mobile CPU hotspot.
    if(this.lastState)this.syncLighting(this.lastState);
    this.skyTransitionAccumulator+=Math.max(0,Number(dt||0));
    if(this.lastState&&(this.skyTransitionAccumulator>=1/15||raw>=1)){
      this.skyTransitionAccumulator=0;
      this.syncSky(this.lastState,true);
    }
    if(raw>=1){
      this.visualDayNightBlend=this.visualDayNightTarget;
      this.visualDayNightStart=this.visualDayNightTarget;
      this.visualDayNightElapsed=0;
      if(this.lastState){this.syncLighting(this.lastState);this.syncSky(this.lastState,true);}
    }
  }

  skyProfile(state){
    const environment=state?.presentation?.environment||{};
    const atmosphere=environment.volcanicAtmosphere;
    const weather=atmosphere?"VOLCANIC":String(environment.weather||"CLEAR").toUpperCase();
    const blend=Math.max(0,Math.min(1,Number(this.visualDayNightBlend||0)));
    const day=SKY_PROFILES.DAY[weather]||SKY_PROFILES.DAY.CLEAR;
    const night=SKY_PROFILES.NIGHT[weather]||SKY_PROFILES.NIGHT.CLEAR;
    const moonlight=String(environment.moonlight||"PARTIAL").toUpperCase();
    const moonPhase=String(environment.moonPhase||"FIRST_QUARTER").toUpperCase();
    const moonExposure=Number(environment.moonExposure??.5);
    const skyStrength=.58+Math.max(0,Math.min(1,moonExposure))*.60;
    const nightSky={...night,zenith:night.zenith.map(v=>Math.min(1,v*skyStrength)),upper:night.upper.map(v=>Math.min(1,v*skyStrength)),horizon:night.horizon.map(v=>Math.min(1,v*skyStrength))};
    const profile={
      zenith:mixSkyColor(day.zenith,nightSky.zenith,blend),
      upper:mixSkyColor(day.upper,nightSky.upper,blend),
      horizon:mixSkyColor(day.horizon,nightSky.horizon,blend),
      cloud:mixSkyNumber(day.cloud,night.cloud,blend),
      cloudColor:mixSkyColor(day.cloudColor||day.upper,night.cloudColor||night.upper,blend),
      stars:mixSkyNumber(day.stars||0,night.stars||0,blend)
    };
    const ash=Math.max(0,Math.min(1,Number(atmosphere?.ash||0)));
    if(atmosphere){
      profile.zenith=mixSkyColor(profile.zenith,[.12,.08,.11],ash*.72);
      profile.upper=mixSkyColor(profile.upper,[.27,.14,.14],ash*.54);
      profile.horizon=mixSkyColor(profile.horizon,[.96,.29,.075],ash*.62);
      profile.cloud=Math.max(profile.cloud,ash);
    }
    const targetTimeOfDay=this.visualDayNightTarget>=.5?"NIGHT":"DAY";
    return{weather,ash,volcanicPhase:atmosphere?.phase??null,moonlight,moonPhase,moonExposure,targetTimeOfDay,blend,profile};
  }

  syncSky(state,force=false){
    if(!this.skyTexture)return;
    if(state?.presentation?.environment?.volcanicInterior){
      if(!force&&this.skySignature==="VOLCANIC_CAVERN")return;
      this.skySignature="VOLCANIC_CAVERN";
      const ctx=this.skyTexture.getContext(),{width,height}=this.skyTexture.getSize();
      const gradient=ctx.createLinearGradient(0,0,0,height);
      gradient.addColorStop(0,"#181316");gradient.addColorStop(.69,"#352023");gradient.addColorStop(1,"#201315");
      ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
      // Draw the faceted cavern ceiling into the existing background layer.
      // No sky, moons, clouds, additional draw calls or translucent roof mesh.
      for(let i=0;i<17;i++){
        const x=width*i/16,w=width*.16,peak=height*(.22+.12*Math.sin(i*1.73)+.08*Math.cos(i*2.9));
        ctx.fillStyle=i%3===0?"#282022":i%3===1?"#1d171b":"#241a1e";
        ctx.beginPath();ctx.moveTo(x-w,0);ctx.lineTo(x+w,0);ctx.lineTo(x+w*.33,peak*.72);
        ctx.lineTo(x+w*.08,peak);ctx.lineTo(x-w*.45,peak*.51);ctx.closePath();ctx.fill();
      }
      this.skyTexture.update(true);
      this.skyState={weather:"VOLCANIC",volcanicInterior:true,stars:0,cloudCoverage:0,ceiling:"BASALT"};
      return;
    }
    const {weather,ash,volcanicPhase,moonlight,moonPhase,moonExposure,targetTimeOfDay,blend,profile}=this.skyProfile(state),signature=`${weather}:${moonlight}:${moonPhase}:${moonExposure.toFixed(3)}:${blend.toFixed(3)}:${ash.toFixed(3)}:${volcanicPhase??""}`;
    if(!force&&signature===this.skySignature)return;
    this.skySignature=signature;

    const context=this.skyTexture.getContext(),size=this.skyTexture.getSize(),width=Number(size.width||256),height=Number(size.height||256);

    // Stage 13E blends the existing DAY and NIGHT presentation only. Gameplay
    // timeOfDay still switches immediately inside EnvironmentEngine.
    const dayLowerTarget=weather==="VOLCANIC"?[.24,.13,.10]:weather==="SCORCHING_SUN"?[.30,.24,.17]:weather==="SNOW"||weather==="BLIZZARD"?[.31,.36,.38]:[.15,.22,.24];
    const nightLowerTarget=weather==="VOLCANIC"?[.12,.055,.052]:[.012,.020,.032];
    const dayDeepTarget=weather==="VOLCANIC"?[.092,.053,.053]:weather==="SCORCHING_SUN"?[.12,.095,.070]:[.055,.085,.10];
    const nightDeepTarget=weather==="VOLCANIC"?[.05,.026,.032]:[.005,.010,.018];
    const lowerTarget=mixSkyColor(dayLowerTarget,nightLowerTarget,blend);
    const deepTarget=mixSkyColor(dayDeepTarget,nightDeepTarget,blend);
    const lower=mixSkyColor(profile.horizon,lowerTarget,mixSkyNumber(.70,.82,blend));
    const deep=mixSkyColor(lower,deepTarget,mixSkyNumber(.62,.72,blend));
    const gradient=context.createLinearGradient(0,0,0,height);
    gradient.addColorStop(0,skyCss(profile.zenith));
    gradient.addColorStop(.42,skyCss(profile.upper));
    gradient.addColorStop(.58,skyCss(profile.horizon));
    gradient.addColorStop(.70,skyCss(lower));
    gradient.addColorStop(1,skyCss(deep));
    context.globalAlpha=1;context.fillStyle=gradient;context.fillRect(0,0,width,height);
    this.scene.clearColor=new BABYLON.Color4(deep[0],deep[1],deep[2],1);

    // The real world phase is painted behind clouds, before their weather layer.
    const moonWeatherVisibility=moonExposure>0?moonExposure/Math.max(.01,
      [0,.15,.5,.8,1,.8,.5,.15][Math.max(0,["NEW","WAXING_CRESCENT","FIRST_QUARTER","WAXING_GIBBOUS","FULL","WANING_GIBBOUS","LAST_QUARTER","WANING_CRESCENT"].indexOf(moonPhase))]):0;
    paintWorldMoon(context,moonPhase,moonWeatherVisibility,blend);

    // Clouds stay above the horizon. Coverage/colour now blend with day/night so
    // they do not pop when the Environment state switches.
    const cloud=Math.max(0,Math.min(1,Number(profile.cloud||0))),horizonStop=.58;
    if(cloud>.01){
      context.save();
      context.beginPath();
      context.rect(0,0,width,height*horizonStop);
      context.clip();
      context.fillStyle=skyCss(profile.cloudColor||profile.upper,.13+.28*cloud);
      const bands=Math.round(2+cloud*6),cloudBottom=height*(horizonStop-.055);
      for(let i=0;i<bands;i++){
        const phase=(i*73+29)%width;
        const t=bands<=1?0:i/(bands-1),y=35+t*Math.max(0,cloudBottom-42)+(i%2)*5;
        const rx=38+cloud*34+(i%3)*9,ry=6+cloud*10+(i%2)*3;
        context.beginPath();context.ellipse(phase,y,rx,ry,(i%2?-.08:.06),0,Math.PI*2);context.fill();
        context.beginPath();context.ellipse((phase+92)%width,y+7,rx*.72,ry*.82,0,0,Math.PI*2);context.fill();
      }
      context.restore();
    }

    if(weather==="VOLCANIC"){
      // On the existing 256px background, not a separate skydome or frame pass.
      let seed=0x4c415641;
      const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      context.save();
      for(let i=0;i<21;i++){
        const x=rnd()*width,y=height*(.36+.18*rnd()),r=.25+rnd()*.65;
        context.fillStyle=skyCss(i%3===0?[1,.46,.19]:[.88,.73,.62],.12+.30*ash);
        context.beginPath();context.arc(x,y,r,0,Math.PI*2);context.fill();
      }
      context.restore();
    }

    // Stars fade in/out with the same visual blend; bad-weather night profiles
    // still keep their existing zero-star coverage.
    const stars=Math.max(0,Math.min(1,Number(profile.stars||0)));
    if(stars>.01){
      let seed=0x51f15e;
      const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      context.save();
      for(let i=0;i<58;i++){
        const x=random()*width,y=random()*height*.48,r=.35+random()*.72,a=(.30+random()*.60)*stars;
        context.fillStyle=`rgba(226,236,255,${a})`;context.beginPath();context.arc(x,y,r,0,Math.PI*2);context.fill();
      }
      context.restore();
    }

    this.skyTexture.update(true);
    this.skyState={weather,ash,volcanicPhase,moonlight,timeOfDay:targetTimeOfDay,visualDayNightBlend:blend,transitioning:Math.abs(blend-this.visualDayNightTarget)>.001,cloudCoverage:cloud,stars,horizonStop:.58,cloudsAboveHorizonOnly:true,lowerAtmosphere:true,textureYCorrected:true};
  }

  lightingProfile(weather,blend,moonlight="PARTIAL",moonExposure=null){
    const day=LIGHTING_PROFILES.DAY[weather]||LIGHTING_PROFILES.DAY.CLEAR;
    const night=LIGHTING_PROFILES.NIGHT[weather]||LIGHTING_PROFILES.NIGHT.CLEAR;
    const phase=String(moonlight||"PARTIAL").toUpperCase();
    const factor=phase==="FULL"?1.55:phase==="NONE"?.30:1;
    // Night terrain receives ambient sky light from the existing global lights.
    // TacticalEngine LOS limits *perception*, not physical light production;
    // EnvironmentRenderer darkens only the unseen region of that same scene.
    const diffuseFactor=phase==="FULL"?1.50:phase==="NONE"?1.24:1.38;
    const exposureFactor=Number.isFinite(moonExposure)?.30+1.25*Math.max(0,Math.min(1,moonExposure)):1;
    const nightLit={...night,
      sunIntensity:night.sunIntensity*factor*exposureFactor,
      hemiIntensity:night.hemiIntensity*diffuseFactor,
      fillIntensity:night.fillIntensity*diffuseFactor,
      ambientScale:night.ambientScale*(phase==="NONE"?1.12:phase==="FULL"?1.28:1.20)};
    const mixArray=(a,b)=>mixSkyColor(a,b,blend);
    return{
      label:blend<=.001?day.label:blend>=.999?`${night.label}_${phase}`:`${day.label}_TO_${night.label}_${phase}`,
      balance:blend<=.001?day.balance:blend>=.999?night.balance:"DAY_NIGHT_TRANSITION",
      sun:mixArray(day.sun,night.sun),hemi:mixArray(day.hemi,night.hemi),ground:mixArray(day.ground,night.ground),fill:mixArray(day.fill,night.fill),ambient:mixArray(day.ambient,night.ambient),
      sunIntensity:mixSkyNumber(day.sunIntensity,nightLit.sunIntensity,blend),hemiIntensity:mixSkyNumber(day.hemiIntensity,nightLit.hemiIntensity,blend),fillIntensity:mixSkyNumber(day.fillIntensity,nightLit.fillIntensity,blend),ambientScale:mixSkyNumber(day.ambientScale,nightLit.ambientScale,blend),shadowDarkness:mixSkyNumber(day.shadowDarkness,night.shadowDarkness,blend)
    };
  }

  syncLighting(state){
    const environment=state?.presentation?.environment||{};
    const ash=Number(environment.volcanicAtmosphere?.ash||0);
    const weather=environment.volcanicAtmosphere?"VOLCANIC":String(environment.weather||"CLEAR").toUpperCase();
    const blend=Math.max(0,Math.min(1,Number(this.visualDayNightBlend||0)));
    const targetTimeOfDay=this.visualDayNightTarget>=.5?"NIGHT":"DAY";

    // Stage 13E leaves EnvironmentEngine as the sole time-rule owner. Only the
    // presentation interpolates between the already-defined DAY/NIGHT profiles.
    const moonlight=String(environment.moonlight||"PARTIAL").toUpperCase();
    const indoors=environment.volcanicInterior===true;
    // DAY exposure is zero because the moon is not visible, not because
    // sunlight is attenuated. Preserve the night exposure through dawn.
    if(environment.timeOfDay==="NIGHT"&&Number.isFinite(environment.moonExposure)){
      this.visualNightMoonExposure=environment.moonExposure;
    }
    const profile=this.lightingProfile(weather,indoors?1:blend,indoors?"NONE":moonlight,this.visualNightMoonExposure??null);
    if(indoors){profile.sunIntensity=0;profile.hemiIntensity*=.82;profile.fillIntensity*=1.12;}
    if(weather==="VOLCANIC"){
      profile.sunIntensity*=1-.32*ash;
      profile.fill=mixSkyColor(profile.fill,[1,.34,.15],ash*.55);
      // The surrounding ember light is independent of the moon. Ash
      // diffuses it; it must not drive the only night light toward zero.
      profile.fillIntensity+=ash*.18+blend*.14;
    }
    const color=value=>new BABYLON.Color3(...value);

    this.scene.ambientColor=color(profile.ambient).scale(profile.ambientScale);
    this.hemi.intensity=profile.hemiIntensity;this.hemi.diffuse=color(profile.hemi);this.hemi.groundColor=color(profile.ground);
    this.sun.intensity=profile.sunIntensity;this.sun.diffuse=color(profile.sun);
    this.fill.intensity=profile.fillIntensity;this.fill.diffuse=color(profile.fill);

    const shadowDarkness=Math.max(0,Math.min(.5,Number(profile.shadowDarkness||0)));
    if(this.shadowGenerator?.setDarkness)this.shadowGenerator.setDarkness(shadowDarkness);
    else if(this.shadowGenerator)this.shadowGenerator.darkness=shadowDarkness;

    const diffuseLight=this.hemi.intensity+this.fill.intensity;
    const directDiffuseRatio=this.sun.intensity/Math.max(.001,diffuseLight);
    this.lightingState={
      timeOfDay:targetTimeOfDay,weather,moonlight,visualDayNightBlend:blend,transitioning:Math.abs(blend-this.visualDayNightTarget)>.001,
      colorTemperatureProfile:profile.label,lightBalanceProfile:profile.balance,
      ambient:[this.scene.ambientColor.r,this.scene.ambientColor.g,this.scene.ambientColor.b],
      hemiColor:[this.hemi.diffuse.r,this.hemi.diffuse.g,this.hemi.diffuse.b],sunColor:[this.sun.diffuse.r,this.sun.diffuse.g,this.sun.diffuse.b],fillColor:[this.fill.diffuse.r,this.fill.diffuse.g,this.fill.diffuse.b],
      hemiIntensity:this.hemi.intensity,sunIntensity:this.sun.intensity,fillIntensity:this.fill.intensity,directDiffuseRatio,shadowDarkness
    };
  }

  shadowMeshVisible(mesh){
    if(!mesh)return false;
    if(mesh.isDisposed?.())return false;
    if(mesh.isVisible===false)return false;
    if(mesh.isEnabled?.()===false)return false;
    return Number(mesh.visibility??1)>.5;
  }

  collectShadowCasters(){
    const casters=[],seen=new Set();
    let hasUnitCasters=false,hasWindCasters=false;
    // Ownership is already explicit in the Renderer: observe its actual
    // submitted geometry rather than estimating caster cost from all scene meshes.
    // This audit is gated because the battlefield does not need extra per-mesh
    // diagnostic traversal when logging is disabled.
    const auditEnabled=globalThis.CardTacticsDiagnostics?.isEnabled?.()===true;
    const bySource=Object.create(null),byUnit=new Map();
    let totalTriangles=0,totalVertices=0;
    const add=(mesh,source,unitId=null)=>{
      if(mesh?.metadata?.castShadow===false||!this.shadowMeshVisible(mesh)||seen.has(mesh.uniqueId))return;
      seen.add(mesh.uniqueId);
      casters.push(mesh);
      if(source.startsWith("UNIT_"))hasUnitCasters=true;
      if(source==="MAP_SWAY_BATCH"||mesh.metadata?.leafSway)hasWindCasters=true;
      if(!auditEnabled)return;
      // A swaying leaf remains independently deformable; do not mistake it
      // for one of the rigid map-object batches in the shadow budget.
      const owner=source==="MAP_OBJECT"&&mesh.metadata?.leafSway?"MAP_SWAY":source;
      const triangles=Math.floor(Number(mesh.getTotalIndices?.()||0)/3);
      const vertices=Number(mesh.getTotalVertices?.()||0);
      const bucket=bySource[owner]||(bySource[owner]={casters:0,triangles:0,vertices:0});
      bucket.casters++;bucket.triangles+=triangles;bucket.vertices+=vertices;
      totalTriangles+=triangles;totalVertices+=vertices;
      if(unitId!=null){
        const id=String(unitId),record=byUnit.get(id)||{id,kind:source,casters:0,triangles:0,parts:{}};
        const part=String(mesh.metadata?.figurePart||"UNCLASSIFIED");
        record.casters++;record.triangles+=triangles;
        record.parts[part]=(record.parts[part]||0)+1;
        byUnit.set(id,record);
      }
    };

    // Count each visible, true shadow-casting Babylon Mesh exactly once,
    // including the dynamically moving tree leaves and unit figure parts.
    for(const entry of this.mapObjects?.nodes?.values?.()||[]){
      const node=entry?.node||entry;
      for(const mesh of node?.getChildMeshes?.(false)||[])add(mesh,"MAP_OBJECT");
    }
    for(const batch of this.mapObjects?.staticBatches?.values?.()||[])
      add(batch.mesh,batch.mesh?.metadata?.windSwayBatch?"MAP_SWAY_BATCH":"MAP_STATIC_BATCH");
    for(const mesh of this.objectives?.cores?.values?.()||[])add(mesh,"CORE");
    // Billboard characters intentionally do not submit their flat art plane
    // as a hard rectangular shadow. Genuine FIGURE meshes keep casting.
    for(const [unitId,entry] of this.units?.entries?.entries?.()||[]){
      const kind=String(entry?.kind||"UNKNOWN").toUpperCase();
      if(kind==="BILLBOARD")continue;
      for(const mesh of entry?.meshes||[])add(mesh,`UNIT_${kind}`,unitId);
    }
    this.shadowCasterAudit=auditEnabled?{
      sourceBreakdown:bySource,totalCasters:casters.length,totalTriangles,totalVertices,
      // Bound saved evidence. Full source counts are retained, not thousands
      // of individual Mesh names or per-frame snapshots.
      heaviestUnits:[...byUnit.values()].sort((a,b)=>b.casters-a.casters).slice(0,12)
    }:null;
    if(this.shadowCache){this.shadowCache.hasUnitCasters=hasUnitCasters;this.shadowCache.hasWindCasters=hasWindCasters;}
    return casters;
  }

  prepareShadowRefresh(now){
    const target=this.shadowGenerator?.getShadowMap?.(),cache=this.shadowCache;
    if(!target||!cache||typeof target.resetRefreshCounter!=="function")return;
    const cam=this.scene.activeCamera,light=this.sun;
    const vec=v=>v?[v.x,v.y,v.z]:null;
    const view=JSON.stringify([vec(cam?.position),vec(cam?.target),cam?.alpha,cam?.beta,cam?.radius,
      cam?.orthoLeft,cam?.orthoRight,cam?.orthoTop,cam?.orthoBottom,cam?.minZ,cam?.maxZ,
      vec(light?.position),vec(light?.direction),target.getSize?.().width,target.getSize?.().height,
      light?.shadowFrustumSize,light?.shadowOrthoScale,light?.autoUpdateExtends,light?.autoCalcShadowZBounds,
      light?.autoCalcShadowZBounds===true?null:light?.shadowMinZ,
      light?.autoCalcShadowZBounds===true?null:light?.shadowMaxZ]);
    const wind=this.mapObjects?.vegetationWind,windActive=cache.hasWindCasters&&Number(wind?.strength||0)>0;
    const active=Boolean(this.units?.activeAnimations?.size||this.units?.animationQueues?.size||this.units?.formMorphs?.size||this.camera?.focusMotion);
    const moving=cache.hasUnitCasters||windActive;
    // Actual combat uses the original full-rate map. Idle poses and foliage
    // share the existing 30 Hz vegetation cadence; no map update in true calm
    // with only static casters. Camera/light changes and snapshots invalidate.
    // Babylon ShadowLight.needProjectionMatrixCompute() requests a projection
    // calculation WITHIN its next render; it can remain true indefinitely.
    // It is not a dirty edge and must not defeat RenderTargetTexture caching.
    // Actual camera/light configuration, snapshot invalidation and the existing
    // animation cadence own shadow-map scheduling. Never touch Babylon internals.
    const reason=cache.dirty?"dirty":cache.lastView!==view?"view":active?"active":
      cache.wasActive===true&&!active?"settled":moving&&now-cache.lastRefreshAt>=1000/30?"idleCadence":null;
    cache.wasActive=active;
    const due=reason!==null;
    // Keep a single shadow target and the existing light/filter settings.
    // RenderTargetTexture's documented render-once mode retains its depth.
    if(target.refreshRate!==0)target.refreshRate=0;
    if(due){target.resetRefreshCounter();cache.lastRefreshAt=now;cache.lastView=view;cache.dirty=false;cache.scheduled++;if(active)cache.fullRate++;
      const reasons=cache.refreshReasons??(cache.refreshReasons={});reasons[reason]=(reasons[reason]||0)+1;}
    else{cache.reused++;if(!moving)cache.staticReuses++;}
  }

  rigidShadowSnapshot(casters){
    // These owners alone have an explicit geometry/transform contract.
    // Everything animated, textured, wind-driven or unknown uses the original
    // forced refresh; membership alone is never a proof of identical pixels.
    if(this.graphicsProfile?.id!=="performance"||!isMobileGraphicsDevice()||
      this.shadowCache.hasWindCasters||this.shadowCache.hasUnitCasters||
      [1,2,3,4,5,6].some(i=>this.scene?.[i===1?"clipPlane":"clipPlane"+i]))return null;
    const cores=new Set(this.objectives?.cores?.values?.()||[]);
    const proof=[];
    for(const mesh of casters){
      if(!cores.has(mesh)&&mesh.metadata?.kind!=="map-object-static-batch")return null;
      const material=mesh.material,matrix=mesh.computeWorldMatrix?.().m;
      if(!matrix||!mesh.geometry||!material||typeof material.getActiveTextures!=="function"||
        material.getActiveTextures().length||mesh.skeleton||mesh.morphTargetManager||
        mesh.hasInstances||mesh.hasThinInstances||mesh.hasVertexAlpha)return null;
      proof.push(mesh.uniqueId,mesh.geometry.uniqueId,material.uniqueId,mesh.visibility,
        material.alpha,material.alphaMode,material.transparencyMode,material.fillMode,
        material.sideOrientation,material.backFaceCulling,material.cullBackFaces,...matrix);
    }
    return proof;
  }

  syncShadows(){
    const shadowMap=this.shadowGenerator?.getShadowMap?.();
    if(!shadowMap)return;

    const casters=this.collectShadowCasters();
    const renderList=shadowMap.renderList||(shadowMap.renderList=[]);
    // A growing renderList alone cannot prove a leak. For diagnostics, compare
    // actual Babylon mesh identities between consecutive ownership snapshots.
    // This is observational: it never retains mesh objects or changes casting.
    let casterLifecycle=null;
    if(this.shadowCasterAudit){
      const next=new Set(casters.map(mesh=>mesh.uniqueId));
      const prior=this.previousShadowCasterIds||new Set();
      let added=0,removed=0;
      for(const id of next)if(!prior.has(id))added++;
      for(const id of prior)if(!next.has(id))removed++;
      casterLifecycle={previous:prior.size,current:next.size,added,removed};
      this.previousShadowCasterIds=next;
    }else this.previousShadowCasterIds=null;
    // The same Babylon Mesh references remain valid while vegetation, units
    // and light positions animate. Do not rewrite a thousand-element renderList
    // on every BattlePresentation sync unless membership/order changed.
    const membershipChanged=renderList.length!==casters.length||casters.some((mesh,i)=>renderList[i]!==mesh);
    if(this.shadowCache){
      const cache=this.shadowCache;
      const proof=this.rigidShadowSnapshot(casters);
      const identical=proof&&cache.rigidSnapshot?.length===proof.length&&
        proof.every((value,index)=>Object.is(value,cache.rigidSnapshot[index]));
      if(membershipChanged||!identical||this.mapObjects?.staticBatchStats?.refreshed)cache.dirty=true;
      else if(!cache.dirty)cache.identicalSnapshots=(cache.identicalSnapshots??0)+1;
      cache.rigidSnapshot=proof;
    }
    if(membershipChanged)renderList.splice(0,renderList.length,...casters);

    let receivers=0;
    for(const mesh of this.terrain?.meshes?.values?.()||[]){
      mesh.receiveShadows=true;
      receivers++;
    }

    this.shadowState={
      enabled:true,
      mapSize:Number(shadowMap.getSize?.().width||1024),
      casters:casters.length,
      receivers,
      // Report by TRUE shadow owner: UnitRenderer parts, wind-driven foliage,
      // map static batches and core structures. This is measured geometry,
      // not a claim about iPhone FPS or the number of GPU draw calls.
      casterAudit:this.shadowCasterAudit,
      casterLifecycle,
      filtering:this.engine.webGLVersion>=2?"PCF_LOW":"POISSON",
      darkness:Number(this.lightingState?.shadowDarkness||0),
      lightBalanceProfile:this.lightingState?.lightBalanceProfile||null,
      billboardPolicy:"DO_NOT_CAST_RECTANGLE"
    };
  }

  syncSubsystem(name,fn){
    const started=performance.now();
    try{
      fn();
      this.subsystemErrors.delete(name);
      return true;
    }catch(error){
      const message=String(error?.stack||error?.message||error);
      if(this.subsystemErrors.get(name)!==message){
        this.subsystemErrors.set(name,message);
        globalThis.CardTacticsDiagnostics?.push?.("RENDER_FAILURE",{subsystem:name,message:String(error?.message||error)});
        console.error(`[BabylonRenderer:${name}]`,error);
      }
      return false;
    }finally{
      const ms=Math.round((performance.now()-started)*100)/100;
      this.performanceStats??={frameMs:0,renderMs:0,syncSubsystemMs:{}};
      this.performanceStats.syncSubsystemMs[name]=ms;
      globalThis.CardTacticsDiagnostics?.recordPerf?.(`renderSync.${name}`,ms);
    }
  }

  // Native interactive view refresh for every game mode. Online selection
  // carries only read-only, server-certified movement tiles and the selected
  // unit flag. This deliberately skips terrain, water, effects and game rules;
  // the official full snapshot sync() owns those systems.
  /** Temporary interaction-only range projection. Both the native/Gemini
   * game and PvP share this same HighlightRenderer and release path. */
  showSkillHoldPreview(preview){
    const state=this.lastState;
    if(!state?.map?.tiles||!preview||state.map.id!==preview.mapId||state.presentation?.areaAimActive)return false;
    this.skillHoldPreview={...preview};
    return this.paintSkillHoldPreview();
  }

  paintSkillHoldPreview(){
    const preview=this.skillHoldPreview,state=this.lastState;
    if(state?.presentation?.areaAimActive){this.skillHoldPreview=null;return false;}
    if(!preview||!state?.map?.tiles||state.map.id!==preview.mapId){
      this.skillHoldPreview=null;return false;
    }
    const footprint=new Set((preview.tiles||[]).map(t=>`${t.x},${t.y}`));
    const targets=new Set((preview.targets||[]).flatMap(t=>
      (t.cells?.length?t.cells:[t]).map(c=>`${c.x},${c.y}`)));
    const special=new Set((preview.additional||[]).map(t=>`${t.x},${t.y}`));
    const ally=preview.kind==='ALLY',allyTarget=preview.kind==='ALLY_TARGET';
    const tiles=state.map.tiles.map(tile=>{
      const key=`${tile.x},${tile.y}`;
      const inRange=footprint.has(key),isTarget=targets.has(key)||special.has(key);
      return {...tile,inspected:false,targetRange:false,
        reachable:!ally&&inRange&&!isTarget,
        deployable:ally&&inRange||allyTarget&&isTarget,
        attackable:!allyTarget&&isTarget};
    });
    this.highlights.sync({...state,map:{...state.map,tiles}});
    return true;
  }

  clearSkillHoldPreview(){
    if(!this.skillHoldPreview)return;
    this.skillHoldPreview=null;
    if(this.lastState?.map?.tiles)this.highlights.sync(this.lastState);
  }

  queueAreaAim({mapId,revision,center,cells}={}){
    const state=this.lastState;
    if(state?.presentation?.areaAimActive!==true||state.map.id!==mapId||state.revision!==revision)return false;
    this.pendingAreaAim={state,center:{x:center.x,y:center.y},cells:cells.map(t=>({x:t.x,y:t.y}))};
    return true;
  }
  flushAreaAim(){
    const pending=this.pendingAreaAim;this.pendingAreaAim=null;
    if(!pending||pending.state!==this.lastState)return false;
    const {state,center,cells}=pending,keys=new Set(cells.map(t=>`${t.x},${t.y}`));
    // Only clone changed overlay flags; reuse all other published tile data.
    const tiles=state.map.tiles.map(t=>{
      const aimPreview=keys.has(`${t.x},${t.y}`),aimCenter=t.x===center.x&&t.y===center.y;
      return !!t.aimPreview===aimPreview&&!!t.aimCenter===aimCenter?t:{...t,aimPreview,aimCenter};
    });
    const view={...state,presentation:{...state.presentation,aimCenter:center},map:{...state.map,tiles}};
    this.highlights.syncAim(view);
    this.lastState=view;
    return true;
  }
  syncInteractionPresentation(state){
    this.pendingAreaAim=null;
    if(!state?.map?.tiles||!Array.isArray(state.units))return false;
    // The Worker-certified aiming mask can change the public display roster
    // without a new world revision. Use the existing full publication owner
    // so meshes, pickers, lights, shadows, VFX and HUD leave/return together.
    const previous=this.lastState?.units;
    if(Array.isArray(previous)){
      const ids=new Set(previous.map(unit=>unit.id));
      if(previous.length!==state.units.length||state.units.some(unit=>!ids.has(unit.id))){
        this.sync(state,[]);
        return this.presentationCommitHistory?.at(-1)?.complete===true;
      }
    }
    const stages=[
      ['highlights',()=>this.highlights.sync(state)],
      ['unitHud',()=>this.unitHud.sync(state)],
      ['actionAnchor',()=>this.syncActionAnchor(state)]
    ];
    if(this.mapObjects?.syncOpticalSilhouettes)
      stages.push(['opticalSilhouettes',()=>this.mapObjects.syncOpticalSilhouettes(state)]);
    let complete=true;
    for(const [name,run] of stages)
      if(!this.syncSubsystem(name,run))complete=false;
    if(complete)this.lastState=state;
    if(complete&&this.skillHoldPreview)this.paintSkillHoldPreview();
    return complete;
  }

  sync(state,presentationEvents=[]){
    this.pendingAreaAim=null;
    const commitStarted=performance.now();
    const owners=()=>({
      ground:this.terrain.meshes.get("surface")?.uniqueId??null,
      cliffs:this.terrain.meshes.get("cliffs")?.uniqueId??null,
      grass:this.terrain.grassMesh?.uniqueId??null,
      ice:this.environment.surfaceMeshes.get("ICE")?.uniqueId??null,
      snow:this.environment.surfaceMeshes.get("SNOW")?.uniqueId??null,
      waterGeometryVersion:this.water.publishedWaterGeometryRevision,
      terrainGeometryVersion:this.terrain.surfaceResolver.renderedSurfaceGeometryRevision,
      cliffGeometryVersion:this.terrain.surfaceResolver.renderedCliffGeometryRevision
    });
    const before=owners();
    const profile=globalThis.CardTacticsDiagnostics;
    const measuring=profile?.isEnabled?.()===true;
    const batchTrace=measuring&&profile?.recordMapBatchTrace;
    const previousBatchState=batchTrace?this.lastState:null;
    const previousPropLights=batchTrace?this.environment.staticSourceLightBindings:null;
    const previousGroundLight=batchTrace?this.environment.lightFieldMesh:null;
    const terrainBefore=measuring?{surfaceBuilds:this.terrain.updateCounts.surfaceBuilds,cliffBuilds:this.terrain.updateCounts.cliffBuilds}:null;
    const waterBefore=measuring?this.water.surfaceRebuildDetail:null;
    const failedStages=[];
    // One ordered synchronous publication cycle; only a completely successful
    // cycle may advance the committed revision. Consumers keep the existing
    // terrain -> water -> environment geometry authority.
    const publish=(name,action)=>{
      if(!this.syncSubsystem(name,action))failedStages.push(name);
    };
    const previousWeather=this.lastState?.presentation?.environment?.weather;
    const weather=state?.presentation?.environment?.weather;
    if(previousWeather&&weather&&previousWeather!==weather)this.units.rosterPilot?.beginWeatherModelBatch();
    this.lastState=state;
    this.syncVisualTimeTarget(state);
    publish("sky",()=>this.syncSky(state));
    publish("lighting",()=>this.syncLighting(state));

    // Interaction picking is independent of the visual surface, so it remains
    // available even if an optional material or effect fails to update.
    publish("camera",()=>this.camera.sync(state));
    publish("picker",()=>this.picker.sync(state));

    // Publish visual geometry before consumers. The terrain triangles are the
    // height authority for water, environment covers, objectives and tactical
    // indicators; a before-render retry would duplicate an update path.
    publish("terrain",()=>this.terrain.sync(state));
    publish("palaceScenery",()=>this.palaceScenery.sync(state.map));
    publish("water",()=>this.water.sync(state,presentationEvents));
    publish("mapObjects",()=>this.mapObjects.sync(state));
    publish("units",()=>this.units.sync(state,presentationEvents));
    publish("vfxManager",()=>this.vfxManager.sync(state,presentationEvents));
    publish("environment",()=>this.environment.sync(state,presentationEvents));
    let cascadeBatchChanged=false;
    publish("waterCascadeBatches",()=>{
      cascadeBatchChanged=this.water.syncCascadeRenderBatch?.(this.environment.cascadeSourceLightBindings)===true;
    });
    publish("mapObjectBatches",()=>{
      // Physical light selection happens once on original prop geometry,
      // before batching. Keep that same exact membership on merged meshes.
      const bindings=this.environment.staticSourceLightBindings;
      if(!batchTrace){
        this.mapObjects.syncStaticBatches(this.mapObjects.pendingBatchDirty||new Map(),bindings);
        if(cascadeBatchChanged||this.mapObjects.staticBatchStats.rebuilds||this.mapObjects.staticBatchStats.removed)
          this.environment.syncSpatialLightMembership();
        return;
      }
      const previousPoints=new Map((previousBatchState?.presentation?.deploymentPoints||[])
        .map(point=>[point.id,point.owner]));
      const captures=(state?.presentation?.deploymentPoints||[]).filter(point=>
        previousPoints.has(point.id)&&previousPoints.get(point.id)!==point.owner)
        .map(point=>({id:point.id,from:previousPoints.get(point.id),to:point.owner}));
      let changedLightBindings=0;
      if(bindings!==previousPropLights){
        for(const [id,next] of bindings||[]){
          const prior=previousPropLights?.get(id)||[];
          if(prior.length!==next.length||prior.some((light,index)=>light!==next[index]))changedLightBindings++;
        }
        for(const [id,prior] of previousPropLights||[])
          if(prior.length&&!bindings?.has(id))changedLightBindings++;
      }
      const trace={revision:state?.revision,round:state?.round,phase:state?.phase,
        captures,changedLightBindings,visibilityChanges:this.mapObjects.lastSyncUpdates?.visibility||0,
        groundLightChanged:this.environment.lightFieldMesh!==previousGroundLight,
        timeOfDay:state?.presentation?.environment?.timeOfDay};
      const ticket=batchTrace("BEGIN",trace);
      const at=performance.now();let complete=false;
      try{
        this.mapObjects.syncStaticBatches(this.mapObjects.pendingBatchDirty||new Map(),bindings);
        if(cascadeBatchChanged||this.mapObjects.staticBatchStats.rebuilds||this.mapObjects.staticBatchStats.removed)
          this.environment.syncSpatialLightMembership();
        complete=true;
      }finally{
        batchTrace("END",{...trace,...(complete?this.mapObjects.staticBatchStats:null),
          ms:performance.now()-at,complete},ticket);
      }
    });
    publish("objectives",()=>this.objectives.sync(state));
    publish("highlights",()=>{this.highlights.sync(state);
      if(this.skillHoldPreview)this.paintSkillHoldPreview();});
    publish("shadows",()=>this.syncShadows());
    publish("unitHud",()=>this.unitHud.sync(state));

    publish("actionAnchor",()=>this.syncActionAnchor(state));
    const after=owners();
    if(measuring){
      const counts=this.terrain.updateCounts,detail=this.water.surfaceRebuildDetail;
      const waterUpdate=detail&&detail!==waterBefore?{...this.water.surfaceMeshUpdate,polygonDirtyTiles:detail.polygonDirtyTiles}:null;
      const rebuild=this.water.surfaceRebuildHistory.at(-1);
      if(waterUpdate&&rebuild?.at===detail.at)rebuild.syncMs=this.performanceStats.syncSubsystemMs.water;
      profile.recordGeometryCommit?.({surfaceBuilds:counts.surfaceBuilds-terrainBefore.surfaceBuilds,cliffBuilds:counts.cliffBuilds-terrainBefore.cliffBuilds},waterUpdate);
    }
    const changes=Object.keys(after).filter(key=>before[key]!==after[key]);
    const complete=failedStages.length===0;
    if(complete){this.lastCompletedPresentationRevision=state?.revision??null;
      // Audio is optional presentation. A missing browser audio facility or
      // asset must never fail a render commit or authoritative PVP packet.
      try{if(this.canvas?.parentElement?.classList?.contains("active"))AudioManager.setScreen("battleScreen");AudioManager.sync(state,presentationEvents);}catch(_){}
    }
    const commit={revision:state?.revision??null,round:state?.round??null,
      elapsedMs:Math.round((performance.now()-commitStarted)*100)/100,
      complete,failedStages,
      lastCompletedRevision:this.lastCompletedPresentationRevision??null,
      changes,owners:after,lights:this.environment.fireLights.length,
      syncMs:{...this.performanceStats.syncSubsystemMs},
      errors:[...this.subsystemErrors.keys()]};
    this.presentationCommitHistory.push(commit);
    if(this.presentationCommitHistory.length>16)this.presentationCommitHistory.shift();
    globalThis.CardTacticsDiagnostics?.recordPerf?.("renderSync.totalCommit",commit.elapsedMs);
  }

  syncActionAnchor(state){
    const selected=(state?.units||[]).find(u=>u.selected);
    if(!selected)return;

    const world=new BABYLON.Vector3(
      Number(selected.x)*TILE_SIZE,
      Number(selected.renderZ??selected.z??0)*ELEVATION_HEIGHT+UNIT_VISUAL_HEIGHT*.7,
      Number(selected.y)*TILE_SIZE
    );
    const viewport=this.camera.camera.viewport.toGlobal(
      this.engine.getRenderWidth(),
      this.engine.getRenderHeight()
    );
    const p=BABYLON.Vector3.Project(
      world,
      BABYLON.Matrix.Identity(),
      this.scene.getTransformMatrix(),
      viewport
    );
    const rect=this.canvas.getBoundingClientRect();
    const sx=rect.left+p.x*(rect.width/Math.max(1,this.engine.getRenderWidth()));
    const sy=rect.top+p.y*(rect.height/Math.max(1,this.engine.getRenderHeight()));
    const bar=document.getElementById("skillBar");
    if(bar){
      bar.style.setProperty("--menu-x",`${Math.round(sx)}px`);
      bar.style.setProperty("--menu-y",`${Math.round(sy)}px`);
    }
  }

  // Explicit lifecycle for an online match that may close without navigating.
  // Single-player keeps its original long-lived renderer lifecycle.
  dispose(){
    AudioManager.clearBattle();
    if(this.pvpSafeResizeHandler){
      window.removeEventListener("resize",this.pvpSafeResizeHandler);
      this.pvpSafeResizeHandler=null;
    }
    this.engine?.stopRenderLoop?.();
    this.scene?.dispose?.();
    this.engine?.dispose?.();
  }

  resize(){
    this.engine.resize();
    if(this.lastState){
      this.syncSubsystem("camera",()=>this.camera.sync(this.lastState));
      this.syncSubsystem("unitHudFrame",()=>this.unitHud.updateFrame());
      this.syncSubsystem("actionAnchor",()=>this.syncActionAnchor(this.lastState));
    }
  }

  rotate(delta){return this.camera.rotate(delta)}
  toggleProjection(){return this.camera.toggleProjection()}
  resetView(){return this.camera.resetView()}
  getViewState(){return this.camera.getViewState()}

  // Manual read-only capture: expensive geometry sampling runs ONLY when the
  // user explicitly observes a broken scene, never in the per-frame loop.
  captureTerrainLightingDiagnostics(){
    // Read only existing CPU state/compiled effects. Never force a shader
    // compile, texture readback or extra render pass for diagnostic capture.
    const mesh=this.scene?.getMeshByName?.("terrain-surface"),material=mesh?.material;
    if(!mesh||!material)return null;
    const env=this.lastState?.presentation?.environment||{},gl=this.engine?._gl;
    const textures=[material.mixTexture1,material.diffuseTexture1,material.diffuseTexture2,material.diffuseTexture3,material.diffuseTexture4];
    const rgb=this.terrain?.surfaceColors;
    let samples=0,dark=0,min=1,max=0,invalid=0;
    if(rgb?.length>=4){
      const stride=Math.max(4,Math.ceil(rgb.length/64/4)*4);
      for(let i=0;i+2<rgb.length;i+=stride){
        const c=[rgb[i],rgb[i+1],rgb[i+2]];
        if(!c.every(Number.isFinite)){invalid++;continue;}
        const peak=Math.max(...c);samples++;min=Math.min(min,peak);max=Math.max(max,peak);
        if(peak<.05)dark++;
      }
    }
    const shadow=this.shadowGenerator?.getShadowMap?.();
    const camera=this.scene?.activeCamera,vec=v=>v?[v.x,v.y,v.z]:null;
    const lighting=this.lightingState,flags=[],ownedHaze=this.environment?.visibilityHazeMesh,haze=!!ownedHaze;
    // Compare scene membership against the renderer's one owned veil, not
    // only its latest handle. Old topology meshes can otherwise overlap it.
    let hazeMeshCount=0,orphanHazeCount=0;
    for(const candidate of this.scene?.meshes||[]){
      if(candidate.name!=="weather-visibility-haze"||candidate.isDisposed?.())continue;
      hazeMeshCount++;
      if(candidate!==ownedHaze)orphanHazeCount++;
    }
    if(orphanHazeCount>0)flags.push("ORPHAN_VISIBILITY_HAZE");
    if(hazeMeshCount>1)flags.push("MULTIPLE_VISIBILITY_HAZE_MESHES");
    if(env.timeOfDay==="DAY"&&!env.volcanicInterior&&!env.volcanicAtmosphere&&env.weather==="CLEAR"&&!(Number(env.fogIntensity)>0)){
      if(haze||hazeMeshCount>0)flags.push("DAY_CLEAR_HAZE_REMAINS");
      if(lighting&&!lighting.transitioning&&Number.isFinite(this.sun?.intensity)){
        const expected=this.lightingProfile("CLEAR",0).sunIntensity;
        if(this.sun.intensity<expected*.99)flags.push("DAY_SUN_BELOW_PROFILE");
      }
    }
    if(gl?.isContextLost?.())flags.push("WEBGL_CONTEXT_LOST");
    if(samples&&dark/samples>.5)flags.push("MAJORITY_DARK_TERRAIN_VERTEX_COLORS");
    if(invalid)flags.push("INVALID_TERRAIN_VERTEX_COLORS");
    const effectInfo=effect=>({ready:effect?.isReady?.()??null,error:String(effect?.getCompilationError?.()||"").slice(0,360)||null});
    const effect=effectInfo(material.getEffect?.()),subEffects=(mesh.subMeshes||[]).slice(0,6).map(sm=>effectInfo(sm.effect));
    if([effect,...subEffects].some(e=>e.error))flags.push("TERRAIN_SHADER_ERROR");
    const textureStates=textures.map(t=>t?{name:String(t.name||"").slice(0,120),ready:t.isReady?.()??null}:null);
    if(textureStates.some(t=>t?.ready===false))flags.push("TERRAIN_TEXTURE_NOT_READY");
    return{
      timeOfDay:env.timeOfDay??null,weather:env.weather??null,revision:this.lastState?.revision??null,
      lighting:lighting?{...lighting}:null,flags,moonExposure:env.moonExposure??null,
      contextLost:gl?.isContextLost?.()??null,
      stageUniformCap:this.engine?.getCaps?.()?.maxUniformBuffersPerShaderStage??null,
      terrain:{enabled:mesh.isEnabled?.()??null,visible:mesh.isVisible!==false,
        material:material.name??null,maxLights:material.maxSimultaneousLights??null,
        effect,subEffects,textures:textureStates,
        colors:{samples,dark,invalid,min:samples?min:null,max:samples?max:null},
        lights:(mesh._lightSources||[]).slice(0,12).map(l=>({name:l.name,intensity:l.intensity,enabled:l.isEnabled?.()??null}))},
      haze,hazeMeshCount,orphanHazeCount,fieldCells:this.environment?.lightFieldCells??null,
      shadow:{casters:shadow?.renderList?.length??null,dirty:this.shadowCache?.dirty??null,
        actualPasses:this.shadowCache?.actualPasses??null,scheduled:this.shadowCache?.scheduled??null},
      camera:{position:vec(camera?.position),target:vec(camera?.target),alpha:camera?.alpha??null,beta:camera?.beta??null}
    };
  }

  captureVisualDiagnostics(){
    const scene=this.scene,source=this.lastState,map=source?.map?.tiles||[];
    const meshInfo=mesh=>{
      if(!mesh)return{exists:false};
      const positions=mesh.getVerticesData?.(BABYLON.VertexBuffer.PositionKind)||[];
      const colors=mesh.getVerticesData?.(BABYLON.VertexBuffer.ColorKind)||[];
      let invalidPositionSamples=0,invalidColorSamples=0;
      for(let i=0;i<positions.length;i+=Math.max(3,Math.ceil(positions.length/300/3)*3))
        if(!Number.isFinite(positions[i])||!Number.isFinite(positions[i+1])||!Number.isFinite(positions[i+2]))invalidPositionSamples++;
      for(let i=0;i<colors.length;i+=Math.max(4,Math.ceil(colors.length/400/4)*4))
        if(![colors[i],colors[i+1],colors[i+2],colors[i+3]].every(Number.isFinite))invalidColorSamples++;
      const material=mesh.material;
      return{exists:true,name:mesh.name,enabled:mesh.isEnabled?.()??null,
        visible:mesh.isVisible!==false,visibility:mesh.visibility,
        vertices:mesh.getTotalVertices?.()??null,indices:mesh.getTotalIndices?.()??null,
        positions:positions.length,colors:colors.length,
        invalidPositionSamples,invalidColorSamples,
        material:material?{name:material.name,alpha:material.alpha??null,
          disableLighting:!!material.disableLighting,maxSimultaneousLights:material.maxSimultaneousLights??null,
          hasMixTexture:!!material.mixTexture1,mixTextureReady:material.mixTexture1?.isReady?.()??null}:null};
    };
    const terrain=scene.getMeshByName("terrain-surface");
    const haze=this.environment?.visibilityHazeMesh;
    const field=this.environment?.lightFieldMesh;
    const lights=(source?.presentation?.environment?.lightSources||[]);
    const types={};for(const light of lights){const kind=String(light.source||"UNKNOWN");types[kind]=(types[kind]||0)+1;}
    const optical=this.environment?.diagnostics?.()?.opticalSight||null;
    const areas=this.highlights?.areas;
    const areaExpect=map.filter(tile=>!!tile.deploymentAreaOwner).length;
    const alive=Array.isArray(map)?map.filter(tile=>tile.atmosphericVisible===true).length:0;
    const physical=[...this.environment?.physicalLightsById?.values?.()||[]];
    const shadowMap=this.shadowGenerator?.getShadowMap?.();
    const gl=this.engine._gl;
    return{
      at:new Date().toISOString(),
      webgl:{version:this.engine.webGLVersion,
        contextLost:gl?.isContextLost?.()??null,
        renderWidth:this.engine.getRenderWidth(),renderHeight:this.engine.getRenderHeight(),
        hardwareScalingLevel:this.engine.getHardwareScalingLevel?.()??null},
      scene:{meshes:scene.meshes.length,materials:scene.materials.length,
        textures:scene.textures.length,lights:scene.lights.length},
      terrain:meshInfo(terrain),
      terrainLighting:this.captureTerrainLightingDiagnostics(),
      cliffs:meshInfo(scene.getMeshByName("terrain-cliffs")),
      lightField:{...meshInfo(field),litCells:this.environment?.lightFieldCells??null},
      visibilityHaze:{...meshInfo(haze),opticalSight:optical,visiblePublishedTiles:alive,
        publishedTiles:map.length},
      deployment:{expectedTiles:areaExpect,meshes:areas?.size??null,
        enabledMeshes:[...(areas?.values?.()||[])].filter(mesh=>mesh.isEnabled?.()).length,
        sample:[...(areas?.values?.()||[])].slice(0,8).map(mesh=>({name:mesh.name,alpha:mesh.material?.alpha??null,
          worldY:mesh.position.y,enabled:mesh.isEnabled?.()??null}))},
      cores:{count:this.objectives?.cores?.size??null,
        sample:[...this.objectives?.cores?.entries?.()||[]].slice(0,8).map(([id,mesh])=>({id,enabled:mesh.isEnabled?.()??null,
          emissive:[mesh.material?.emissiveColor?.r,mesh.material?.emissiveColor?.g,mesh.material?.emissiveColor?.b]}))},
      lights:{sourceTypes:types,physicalCount:physical.length,
        enabledPhysical:physical.filter(light=>light.isEnabled?.()).length,
        receivers:physical.slice(0,18).map(light=>({name:light.name,enabled:light.isEnabled?.()??null,
          intensity:light.intensity,range:light.range,includedMeshes:light.includedOnlyMeshes?.length??null}))},
      shadow:{candidateCasters:this.shadowState?.casters??null,
        actualShadowRenderList:shadowMap?.renderList?.length??null},
      performance:{...this.performanceStats}
    };
  }

  diagnostics(){
    return{
      performance:{...this.performanceStats,syncSubsystemMs:{...this.performanceStats?.syncSubsystemMs}},
      projection:this.camera.getViewState().projection,
      rotation:this.camera.getViewState().rotation,
      zoom:this.camera.getViewState().zoom,
      input:this.input.diagnostics(),
      sky:this.skyState||null,
      lighting:this.lightingState||null,
      shadows:{...(this.shadowState||{enabled:true,mapSize:1024,casters:0,receivers:0}),cache:{...this.shadowCache,rigidSnapshot:undefined}},
      terrain:this.terrain.diagnostics(),
      rendererErrors:Object.fromEntries(this.subsystemErrors),
      presentationCommits:this.presentationCommitHistory.slice(),
      mapObjects:this.mapObjects.diagnostics(),
      environment:this.environment.diagnostics(),
      units:this.units.diagnostics?.()||{units:this.units.meshes?.size??null},
      ...this.vfxManager.legacyDiagnostics(),
      vfxManager:this.vfxManager.diagnostics(),
      unitHud:this.unitHud.diagnostics(),
      tiles:this.terrain.meshes?.size??null
    };
  }
}
