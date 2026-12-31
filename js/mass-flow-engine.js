import {TerrainMaterial} from "./terrain-database.js";
export const MassFlowEngine=(()=>{
  "use strict";

  const MATERIAL=Object.freeze({SOIL:"SOIL",ROCK:"ROCK",DEBRIS:"DEBRIS",SNOW:"SNOW"});
  const CFG=Object.freeze({
    MAX_STEPS:12,
    MIN_DROP:.001,
    OBJECT_RESISTANCE_FACTOR:.18,
    SOIL:{pickup:.35,transport:.68},
    ROCK:{pickup:.18,transport:.78,terminalCapture:.75},
    DEBRIS:{pickup:.18,transport:.76},
    SNOW:{pickup:.30,transport:1}
  });
  const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
  const key=(x,y)=>`${x},${y}`;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value||0)));
  const round=value=>Math.round(Number(value||0)*1000)/1000;
  const clean=value=>Math.max(0,round(value));
  // Shared canonical Grid tile index; no second hydrology state or coordinate cache.
const tileAt=(map,x,y)=>globalThis.TacticalEngine?.tile?globalThis.TacticalEngine.tile(map,x,y):map?.tiles?.find(t=>t.x===x&&t.y===y)||null;
  const elevation=tile=>Number(tile?.elevation||0);
  const snow=tile=>Math.max(0,Number(tile?.snowDepth||0));
  const moisture=tile=>Math.max(0,Number(globalThis.HydrologyEngine?.soilMoisture?.(tile)||0));
  const rockMass=(tile,map)=>Math.max(0,Number(tile?.rockMass??((TerrainMaterial.isRock(tile)||TerrainMaterial.exposedCliffFace(map,tile))?Math.max(.5,elevation(tile)*.35):0)));
  const normalizedMaterial=value=>String(value||MATERIAL.SOIL).toUpperCase();

  function flowPassable(tile){return !!tile&&tile.terrain!=="WALL"&&!tile.coveredPassage;}
  function pickupFor(tile,material,map){
    const cfg=CFG[material]||CFG.SOIL;
    if(material===MATERIAL.SNOW)return Math.min(.45,snow(tile)*cfg.pickup);
    if(material===MATERIAL.ROCK||material===MATERIAL.DEBRIS)return Math.min(.55,rockMass(tile,map)*cfg.pickup);
    const sandBonus=tile?.terrain==="SAND"?.12:0;
    return Math.min(.48,moisture(tile)*cfg.pickup+(tile?.terrain==="MUD"?.06:0)+sandBonus);
  }
  function downhill(map,tile,visited=new Set(),material=MATERIAL.SOIL){
    return DIRS.map(([dx,dy])=>tileAt(map,tile.x+dx,tile.y+dy))
      .filter(next=>flowPassable(next)&&!visited.has(key(next.x,next.y)))
      .map(next=>{
        const drop=elevation(tile)-elevation(next),resistance=Math.max(0,Number(globalThis.EnvironmentObjectEngine?.flowResistanceAt?.(map,next)||0));
        return{tile:next,drop,resistance,score:drop-resistance*CFG.OBJECT_RESISTANCE_FACTOR};
      })
      .filter(entry=>entry.drop>CFG.MIN_DROP&&entry.score>CFG.MIN_DROP)
      .sort((a,b)=>b.score-a.score||b.drop-a.drop||elevation(a.tile)-elevation(b.tile))[0]||null;
  }
  // Head is in the existing elevation units, not a second velocity simulation.
  // Gravity adds head, the existing material transport and surface friction spend it.
  // A stopped flow can still deposit laterally, but cannot manufacture a new path.
  function trace(map,start,material,initialMass,{maxSteps=CFG.MAX_STEPS,canEnter=flowPassable}={}){
    material=normalizedMaterial(material);if(!map||!flowPassable(start)||!canEnter(start))return null;
    const cfg=CFG[material]||CFG.SOIL,visited=new Set([key(start.x,start.y)]);
    const baseMass=Math.max(0,Number(initialMass||0));
    const path=[{x:start.x,y:start.y,elevation:elevation(start),drop:0,pickup:0,resistance:Number(globalThis.EnvironmentObjectEngine?.flowResistanceAt?.(map,start)||0),head:0}];
    let current=start,carried=baseMass,head=0,heading=null;
    for(let i=0;i<Math.min(CFG.MAX_STEPS,Math.max(1,Math.trunc(Number(maxSteps)||CFG.MAX_STEPS)));i++){
      const candidates=DIRS.map(([dx,dy])=>{
        const t=tileAt(map,current.x+dx,current.y+dy);if(!flowPassable(t)||!canEnter(t)||visited.has(key(t.x,t.y)))return null;
        const drop=elevation(current)-elevation(t),resistance=Math.max(0,Number(globalThis.EnvironmentObjectEngine?.flowResistanceAt?.(map,t)||0));
        const friction=Number(t.surfaceFriction??globalThis.EnvironmentResolver?.surfaceFriction?.({},t)??1);
        const loss=Math.max(0,friction)*(1-cfg.pickup)+resistance*CFG.OBJECT_RESISTANCE_FACTOR;
        const gravity=drop-resistance*CFG.OBJECT_RESISTANCE_FACTOR;
        if(gravity<=CFG.MIN_DROP&&(head<=CFG.MIN_DROP||drop<0||head<=resistance*CFG.OBJECT_RESISTANCE_FACTOR))return null;
        // Do not turn uphill or double back. Straight continuation wins a level tie.
        const alignment=heading?dx*heading[0]+dy*heading[1]:0;
        if(drop<=CFG.MIN_DROP&&alignment<0)return null;
        return{tile:t,drop,resistance,dx,dy,alignment,score:gravity,head:Math.max(0,(head+Math.max(0,drop))*cfg.transport-loss)};
      }).filter(Boolean).sort((a,b)=>b.score-a.score||b.alignment-a.alignment||b.head-a.head||a.tile.y-b.tile.y||a.tile.x-b.tile.x);
      const next=candidates[0];if(!next)break;
      current=next.tile;heading=[next.dx,next.dy];head=next.head;visited.add(key(current.x,current.y));
      const pickup=next.drop>CFG.MIN_DROP?pickupFor(current,material,map):0;carried+=pickup;
      path.push({x:current.x,y:current.y,elevation:elevation(current),drop:next.drop,pickup:clean(pickup),resistance:clean(next.resistance),head});
    }
    return{material,initialMass:clean(baseMass),mass:clean(carried),path,end:current};
  }
  // Allocate exact thousandths of one tile-height volume; remainder stays in
  // the last cell rather than creating material through independent rounding.
  const units=v=>Math.max(0,Math.floor((Number(v)||0)*1000+1e-7));
  const volume=n=>n/1000;
  function allocate(total,weights){
    const sum=weights.reduce((a,b)=>a+b,0);if(!sum||!total)return weights.map(()=>0);
    const raw=weights.map(w=>total*w/sum),result=raw.map(Math.floor);
    const order=raw.map((v,i)=>({i,f:v-result[i]})).filter(e=>weights[e.i]>0).sort((a,b)=>b.f-a.f||a.i-b.i);
    for(let i=0,left=total-result.reduce((a,b)=>a+b,0);i<left;i++)result[order[i%order.length].i]++;
    return result;
  }
  function depositPlan(map,flow,total,records,{snowLayer=false,canEnter=flowPassable}={}){
    const path=flow.path,keys=new Set(path.map(p=>key(p.x,p.y))),n=path.length;
    const weights=path.map((p,i)=>{const t=i/(n-1);return t>=(snowLayer?.55:.30)?Math.pow(t,snowLayer?2.2:1.8):0;});
    // An authored rock catchment is a finite basin/unnavigable corner,
    // not a teleport target. It catches the coarse leading load only if
    // the normal downhill trace ends here. The rest still fans out.
    const terminal=tileAt(map,path[n-1].x,path[n-1].y);
    const captures=flow.material===MATERIAL.ROCK&&terminal?.surfaceDisruption?.rockCatchment===true;
    const retained=captures?Math.floor(total*CFG.ROCK.terminalCapture):0;
    if(retained){
      const id=key(terminal.x,terminal.y),record=records.get(id)||{tile:terminal,erosion:0,deposit:0,at:n-1};
      record.deposit+=retained;records.set(id,record);
    }
    const amounts=allocate(total-retained,weights);
    for(let i=0;i<n;i++){
      const amount=amounts[i];if(!amount)continue;
      const p=path[i],center=tileAt(map,p.x,p.y),prev=path[i-1];
      const height=t=>elevation(t)+(snowLayer?snow(t):0)+volume(records.get(key(t.x,t.y))?.deposit||0)-volume(records.get(key(t.x,t.y))?.erosion||0);
      const options=[center];
      // At a slope break or the terminus, spread across physically reachable
      // neighbouring cells, never up the incoming channel or through walls.
      if(i===n-1||p.drop<=CFG.MIN_DROP||p.drop<(prev?.drop||0)){
        for(const [dx,dy] of DIRS){
          const t=tileAt(map,p.x+dx,p.y+dy);if(!flowPassable(t)||!canEnter(t)||keys.has(key(t.x,t.y)))continue;
          if(prev&&dx*(p.x-prev.x)+dy*(p.y-prev.y)<0)continue;
          if(height(t)<=height(center)+volume(amount))options.push(t);
        }
      }
      // Fill the lowest reachable surface first. Integer allocation keeps the
      // physical volume exact even where a deposit is shared between cells.
      const ordered=options.map(t=>({t,h:height(t)})).sort((a,b)=>a.h-b.h||a.t.y-b.t.y||a.t.x-b.t.x);
      let remaining=amount,level=ordered[0].h,active=1;
      for(;active<ordered.length;active++){
        const needed=units((ordered[active].h-level)*active);
        if(needed>remaining)break;
        level=ordered[active].h;remaining-=needed;
      }
      const finalLevel=level+volume(remaining)/active;
      const shares=allocate(amount,ordered.map((o,j)=>j<active?Math.max(0,finalLevel-o.h):0));
      for(let j=0;j<ordered.length;j++)if(shares[j]){
        const t=ordered[j].t,k=key(t.x,t.y),r=records.get(k)||{tile:t,erosion:0,deposit:0,at:i};
        r.deposit+=shares[j];records.set(k,r);
      }
    }
  }
  function erosionFactor(map,tile,material){
    let susceptibility=1;
    if(tile?.terrain==="SAND")susceptibility=1.35;
    else if(tile?.terrain==="FOREST")susceptibility=.9;
    if(material===MATERIAL.ROCK||material===MATERIAL.DEBRIS)susceptibility*=1.08;
    const resistance=Math.max(0,Number(globalThis.EnvironmentObjectEngine?.erosionResistanceAt?.(map,tile)||0));
    return susceptibility*clamp(1-resistance,.35,1);
  }
  function markTerrainChange(tile,before,events,source,material){
    if(before===tile.terrain)return;
    events.push({type:"TERRAIN_CHANGED",x:tile.x,y:tile.y,from:before,to:tile.terrain,source,material});
  }
  function markElevation(tile,before,events,source,material,erosion,deposition){
    const after=elevation(tile);if(Math.abs(after-before)<=.00005)return;
    events.push({type:"ELEVATION_CHANGED",x:tile.x,y:tile.y,from:before,to:after,deltaElevation:Math.round((after-before)*10000)/10000,source,material,erosion,deposit:deposition});
  }
  function applySoilSurface(tile,erosion,deposition,events,source){
    const impact=erosion+deposition,before=tile.terrain;if(impact<=.025)return;
    if(deposition>=.14){
      if(TerrainMaterial.bedComposition(tile))globalThis.HydrologyEngine.setGroundMaterial(tile,"SILT",events,source);
      else if(!TerrainMaterial.hasSoil(tile))globalThis.HydrologyEngine.setGroundMaterial(tile,"SOIL",events,source);
    }
    if(!TerrainMaterial.hasSoil(tile))return;
    const stored=globalThis.HydrologyEngine.soilMoisture(tile);
    // Preserve the existing pore water store: moving dry-equivalent solid
    // volume is not a second source/sink of water.
    if(tile.terrain==="WATER"&&deposition>=.14)tile.dryTerrain="MUD";
    else if(tile.terrain==="PLAIN"||tile.terrain==="FOREST"){tile.terrain="MUD";if(before==="FOREST")tile.vegetation=0;}
    else if(tile.terrain==="SAND"&&deposition>=.18)tile.terrain="MUD";
    // A legacy PLAIN tile may not yet have an explicit moisture value.
    // Changing its label to MUD must not activate MUD's implicit full store.
    const retained=globalThis.HydrologyEngine.hasSoil(tile)?Math.min(stored,globalThis.HydrologyEngine.soilCapacity(tile)):0;
    tile.soilMoisture=retained;
    if(stored>retained)globalThis.HydrologyEngine.setWaterDepth(tile,globalThis.HydrologyEngine.waterDepth(tile)+stored-retained,events,source);
    tile.massFlowResidue=clean(Number(tile.massFlowResidue||0)+impact);
    markTerrainChange(tile,before,events,source,MATERIAL.SOIL);
  }
  function applyRockSurface(tile,erosion,deposition,events,source,material,map){
    const impact=erosion+deposition,before=tile.terrain;
    tile.rockMass=clean(Math.max(0,Number(tile.rockMass??rockMass(tile,map))-erosion+deposition));
    tile.debrisMass=clean(Math.max(0,Number(tile.debrisMass||0)-erosion)+deposition);
    if(tile.debrisMass>=.28&&(TerrainMaterial.of(tile)!=="ROCK"||TerrainMaterial.hasSoil(tile)))globalThis.HydrologyEngine.setGroundMaterial(tile,"ROCK",events,source);
    if(before==="FOREST"&&impact>=.18){tile.terrain="PLAIN";tile.vegetation=0;}
    tile.massFlowResidue=clean(Number(tile.massFlowResidue||0)+impact);
    markTerrainChange(tile,before,events,source,material);
  }
  function planGround(map,flow,canEnter=flowPassable){
    const path=flow.path,records=new Map(),rock=flow.material!==MATERIAL.SOIL;
    let total=0;
    for(let i=0;i<path.length;i++){
      const p=path[i],tile=tileAt(map,p.x,p.y);if(!tile)continue;
      const next=path[i+1],relief=next?Math.max(0,elevation(tile)-elevation(tileAt(map,next.x,next.y))):0;
      // Source mass already comes from the existing stability/release rule.
      // Downstream pickup is limited by actual local relief and resistance.
      const requested=i===0?flow.initialMass:Number(p.pickup||0)*erosionFactor(map,tile,flow.material);
      const available=rock?rockMass(tile,map):TerrainMaterial.hasSoil(tile)?relief:0;
      const amount=units(Math.min(requested,available,relief));
      records.set(key(p.x,p.y),{tile,erosion:amount,deposit:0,at:i,rockBefore:rock?rockMass(tile,map):null});total+=amount;
    }
    // A newly exposed, unsupported rock shoulder may join the collapse. Limit
    // the release to actual rock inventory and the newly created excess relief.
    if(rock&&total>0){
      const first=records.get(key(path[0].x,path[0].y)),t=first.tile,low=elevation(t)-volume(first.erosion);
      const threshold=globalThis.EnvironmentResolver?.CFG?.ROCK_FAILURE_MIN_DROP??1;
      for(const [dx,dy] of DIRS){
        const n=tileAt(map,t.x+dx,t.y+dy),k=n&&key(n.x,n.y);if(!flowPassable(n)||!canEnter(n)||records.has(k)||!TerrainMaterial.isRock(n))continue;
        const before=elevation(n)-elevation(t),after=elevation(n)-low;
        if(before>threshold||after<=threshold)continue;
        const available=rockMass(n,map),cohesion=Math.max(0,Math.min(1,Number(n.rockCohesion??globalThis.EnvironmentResolver?.CFG?.ROCK_BASE_COHESION??.78)));
        const erosion=units(Math.min(available*(1-cohesion),after-threshold));if(!erosion)continue;
        records.set(k,{tile:n,erosion,deposit:0,at:0,rockBefore:available});total+=erosion;
      }
    }
    depositPlan(map,flow,total,records,{canEnter});
    return {records,total,rock};
  }

  // A pre-action projection never mutates terrain, eligibility or warnings.
  // The actual water column may suspend some of this gross deposited mass.
  function previewGround(map,flow,{canEnter=flowPassable}={}){
    if(!flow||flow.material===MATERIAL.SNOW||flow.path?.length<2)return [];
    const {records}=planGround(map,flow,canEnter);
    return [...records.values()].map(({tile,deposit,erosion})=>({
      x:tile.x,y:tile.y,elevationBefore:elevation(tile),
      elevationAfter:Math.round((elevation(tile)+volume(deposit)-volume(erosion))*10000)/10000,
      erosion:volume(erosion),deposit:volume(deposit)
    }));
  }

  function evolveGround(map,flow,{events=[],source="MASS_FLOW",canEnter=flowPassable}={}){
    const path=flow.path,{records,total,rock}=planGround(map,flow,canEnter);
    let elevationChanges=0,terrainChanges=0,totalDeposit=0,totalSuspended=0;
    for(const r of records.values()){
      const {tile}=r,before=elevation(tile),beforeTerrain=tile.terrain,erosion=volume(r.erosion),gross=volume(r.deposit);
      // The old concentration coefficients become a fraction of the actual
      // arriving solid volume, bounded by the receiving liquid column.
      const suspended=globalThis.HydrologyEngine?.suspendSediment?.(tile,gross*(rock?.28:.42),events,source,flow.material)||0;
      const deposition=gross-suspended;
      tile.elevation=Math.round((before+deposition-erosion)*10000)/10000;
      if(rock)tile.rockMass=r.rockBefore??rockMass({...tile,elevation:before},map);
      const loose=Math.max(0,Number(tile.sedimentDeposit||0));
      if(loose>0||(!rock&&deposition>0))tile.sedimentDeposit=Math.round((Math.max(0,loose-erosion)+(rock?0:deposition))*10000)/10000;
      if(rock)applyRockSurface(tile,erosion,deposition,events,source,flow.material,map);
      else applySoilSurface(tile,erosion,deposition,events,source);
      markElevation(tile,before,events,source,flow.material,erosion,deposition);
      if(Math.abs(elevation(tile)-before)>.00005)elevationChanges++;
      if(tile.terrain!==beforeTerrain)terrainChanges++;
      totalDeposit+=deposition;totalSuspended+=suspended;
      r.node={x:tile.x,y:tile.y,elevation:before,elevationBefore:before,elevationAfter:elevation(tile),erosion,deposit:deposition,suspended,at:r.at};
    }
    flow.cells=[...records.values()].map(r=>r.node);
    for(const p of path)Object.assign(p,records.get(key(p.x,p.y))?.node||{});
    flow.mass=volume(total);
    const result={changed:elevationChanges>0||terrainChanges>0||totalSuspended>0,elevationChanges,terrainChanges,totalErosion:volume(total),totalDeposit,totalSuspended};
    events.push({type:"MASS_FLOW_TERRAIN_CHANGED",material:flow.material,source,tiles:flow.cells.length,...result,path:path.map(p=>({...p})),cells:flow.cells.map(p=>({...p}))});
    return result;
  }
  function evolveSnow(map,flow,{events=[],source="AVALANCHE"}={}){
    const records=new Map();let total=0,carriedWater=0;
    const waterOf=t=>Math.max(0,Number(t.snowWaterEquivalent??t.snowDepth??0));
    for(let i=0;i<flow.path.length;i++){
      const p=flow.path[i],tile=tileAt(map,p.x,p.y);if(!tile)continue;
      const take=units(Math.min(snow(tile),i===0?flow.initialMass:Number(p.pickup||0)));
      records.set(key(p.x,p.y),{tile,erosion:take,deposit:0,at:i});total+=take;
      if(take&&snow(tile)>0)carriedWater+=waterOf(tile)*volume(take)/snow(tile);
    }
    depositPlan(map,flow,total,records,{snowLayer:true});let snowChanges=0;
    for(const r of records.values()){
      const {tile}=r,from=snow(tile),swe=waterOf(tile),removed=volume(r.erosion),added=volume(r.deposit);
      tile.snowDepth=clean(from-removed+added);
      tile.snowWaterEquivalent=Math.max(0,swe-(from>0?swe*removed/from:0)+(total?carriedWater*r.deposit/total:0));
      const to=snow(tile);r.node={x:tile.x,y:tile.y,elevation:elevation(tile),snowDepthBefore:from,snowDepthAfter:to,erosion:removed,deposit:added,at:r.at};
      if(Math.abs(to-from)>.0005){snowChanges++;events.push({type:"SNOW_DEPTH_CHANGED",x:tile.x,y:tile.y,from,to,source,material:MATERIAL.SNOW});}
    }
    flow.cells=[...records.values()].map(r=>r.node);for(const p of flow.path)Object.assign(p,records.get(key(p.x,p.y))?.node||{});
    flow.mass=volume(total);events.push({type:"MASS_FLOW_SNOW_REDISTRIBUTED",material:MATERIAL.SNOW,source,tiles:flow.cells.length,snowChanges,mass:flow.mass,path:flow.path.map(p=>({...p})),cells:flow.cells.map(p=>({...p}))});
    return{changed:snowChanges>0,snowChanges};
  }
  function apply(map,flow,{events=[],source="MASS_FLOW",canEnter=flowPassable}={}){
    if(!flow||flow.path?.length<2)return{changed:false};
    const terrain=flow.material===MATERIAL.SNOW?evolveSnow(map,flow,{events,source}):evolveGround(map,flow,{events,source,canEnter});
    const objects=globalThis.EnvironmentObjectEngine?.resolveMassFlow?.(map,flow,{events,source})||{affected:0,moved:0,destroyed:0};
    return{...terrain,objects,changed:!!terrain.changed||objects.affected>0};
  }

  function moltenOutflows(t,stores,byKey,rules,{accept=()=>true,capacity=Infinity}={}){
    const amount=stores.get(t);if(!(amount>0))return[];
    const head=elevation(t)+volume(amount);
    const receivers=DIRS.map(([dx,dy])=>byKey.get(key(t.x+dx,t.y+dy))).filter(to=>to&&accept(to))
      .map(to=>({to,capacity:units(Math.max(0,head-elevation(to)-volume(stores.get(to)))/2)}))
      .filter(e=>e.capacity>0);
    const budget=Math.min(capacity,receivers.reduce((total,e)=>total+e.capacity,0),
      Math.floor(amount*rules.transferNumerator/rules.transferDenominator));
    const shares=allocate(budget,receivers.map(e=>e.capacity));
    return receivers.flatMap(({to},i)=>shares[i]>0?[{to,amount:shares[i]}]:[]);
  }

  function initializeMoltenOutflows(map,rules){
    const tiles=map.tiles.filter(t=>naturalMoltenReceiver(map,t));
    const byKey=new Map(tiles.map(t=>[key(t.x,t.y),t])),stores=new Map(tiles.map(t=>[t,units(t.lavaDepth)]));
    for(const t of tiles){
      const edges=moltenOutflows(t,stores,byKey,rules);
      if(edges.length)t.lavaOutflows=edges.map(({to,amount})=>({x:to.x,y:to.y,volume:volume(amount)}));
      else delete t.lavaOutflows;
    }
  }

  function lakeComponents(cells,byKey){
    const remaining=new Set(cells),groups=[];
    while(remaining.size){
      const first=remaining.values().next().value,group=[first];
      remaining.delete(first);
      for(const t of group)for(const [dx,dy] of DIRS){
        const adjacent=byKey.get(key(t.x+dx,t.y+dy));
        if(remaining.delete(adjacent))group.push(adjacent);
      }
      groups.push(group);
    }
    return groups;
  }

  // A common free surface follows the available connected storage, not the
  // previous round's height or a set percentage of the lowest spill lip.
  function equalizeMolten(cells,stores,total){
    const beds=cells.map(t=>Math.round(elevation(t)*1000));
    const storage=head=>beds.reduce((sum,z)=>sum+Math.max(0,head-z),0);
    let lo=Math.min(...beds),hi=lo+total+1;
    while(hi-lo>1){
      const mid=Math.floor((lo+hi)/2);
      if(storage(mid)<=total)lo=mid;else hi=mid;
    }
    let leftover=total-storage(lo);
    cells.forEach((t,i)=>{
      const depth=Math.max(0,lo-beds[i])+(leftover>0&&beds[i]<=lo?(leftover--,1):0);
      stores.set(t,depth);
    });
  }

  function moltenRunoffAllowed(map,tile){
    if(!flowPassable(tile)||!tile.basalt||tile.captureZone||tile.core||tile.volcanicRidge===true)return false;
    const bounds=map.volcano?.raidBounds;
    if(bounds&&(tile.x<bounds.left||tile.x>bounds.right))return false;
    return !map.objects?.some(o=>o.x===tile.x&&o.y===tile.y&&!o.destroyed&&
      (o.type==="CORE"||o.type==="EXPEDITION_PORTAL"));
  }

  // A magical input may reach ordinary soil/rock, but never a protected
  // objective, covered passage or permanent volcanic reservoir. The stored
  // protection list is immutable objective geometry, NOT a second lava state.
  function spellMoltenAllowed(map,tile,protectedCells=null,{flow=false}={}){
    if(!flowPassable(tile)||tile.passageMouth||tile.captureZone||tile.core||tile.volcanicRidge===true||!flow&&tile.volcanic===true)return false;
    const k=key(tile.x,tile.y);
    if(protectedCells?protectedCells.has(k):(map.spellLavaProtectedCells||[]).includes(k))return false;
    const bounds=map.volcano?.raidBounds;
    if(bounds&&(tile.x<bounds.left||tile.x>bounds.right))return false;
    return !map.objects?.some(o=>o.x===tile.x&&o.y===tile.y&&!o.destroyed&&
      (o.type==="CORE"||o.type==="EXPEDITION_PORTAL"));
  }
  // Fixed authored spell volume, recorded as an external input, not a
  // permanent vent or free surface fabricated by the renderer.
  function addSpellMolten(map,tiles,{depth=0,protectedCells=new Set(),source="SPELL",events=[]}={}){
    if(!map?.tiles||units(depth)<=0)return events;
    const seen=new Set(),cells=[],protection=new Set([...(map.spellLavaProtectedCells||[]),...protectedCells]);let injected=0;
    map.spellLavaProtectedCells=[...protection].sort();
    for(const point of tiles||[]){
      const k=key(point.x,point.y),tile=tileAt(map,point.x,point.y);
      if(seen.has(k)||!spellMoltenAllowed(map,tile,protection))continue;
      seen.add(k);
      const before=units(tile.lavaDepth);
      // Do not reclassify a live natural lava source merely because it was hit.
      if(before&&!tile.spellMolten)continue;
      const amount=units(depth);
      tile.lavaDepth=volume(before+amount);tile.lavaScorched=true;tile.spellMolten=true;
      injected+=amount;cells.push({x:tile.x,y:tile.y,added:volume(amount),depth:tile.lavaDepth});
    }
    if(injected)events.push({type:"MOLTEN_SPELL_INPUT",source,injected:volume(injected),cells});
    return events;
  }
  // Cooling always translates the same conserved lava mass into rock and
  // physical elevation. For contact/quench callers, collect the batch edits.
  function solidifyMolten(map,t,crust,remaining,events,source,edits=null){
    if(!(crust>0))return;
    t.rockMass=clean(rockMass(t,map)+volume(crust));
    if(!t.basalt){globalThis.HydrologyEngine.setGroundMaterial(t,"ROCK",events,source);t.basalt=true;}
    if(!remaining)t.volcanicFacies="GLASS";
    const next=elevation(t)+volume(crust);
    if(edits)edits.push({x:t.x,y:t.y,setElevation:next});
    else events.push(...globalThis.HydrologyEngine.deformTerrain(map,t.x,t.y,{setElevation:next,source}));
  }
  function coolSpellMoltenContact(map,tile,waterAmount,{events=[],edits=[]}={}){
    if(!tile?.spellMolten)return 0;
    const amount=units(tile.lavaDepth),crust=Math.min(amount,units(waterAmount)),remainder=amount-crust;
    if(!crust)return 0;
    if(remainder>0)tile.lavaDepth=volume(remainder);
    else {delete tile.lavaDepth;delete tile.lavaScorched;delete tile.spellMolten;delete tile.lavaOutflows;}
    solidifyMolten(map,tile,crust,remainder,events,"MOLTEN_WATER_CONTACT",edits);
    events.push({type:"MOLTEN_SPELL_COOLED",source:"MOLTEN_WATER_CONTACT",x:tile.x,y:tile.y,solidified:volume(crust),before:volume(amount),after:volume(remainder)});
    return volume(crust);
  }

  // Most existing maps keep the exact original natural liquid footprint.
  // A map can open a basalt crossing to overland flow without turning it
  // into a source; if the live head is low or deposits raise the road, it
  // stays dry. Protected objectives remain excluded even if mis-authored.
  function naturalMoltenReceiver(map,tile){
    return flowPassable(tile)&&tile.volcanicRidge!==true&&(tile.volcanic===true||
      tile.surfaceDisruption?.lavaCrossing===true&&moltenRunoffAllowed(map,tile));
  }

  // A certified fire footprint may melt part of the actual rock inventory.
  // Terrain, elevation events and water recalculation stay canonical.
  function meltRock(map,tiles,{energy=0,events=[]}={}){
    if(!map?.volcano?.lake||units(energy)<=0)return events;
    const source="VOLCANIC_ROCK_MELT",pool=new Set(map.volcano.lake.map(t=>key(t.x,t.y))),seen=new Set();
    const edits=[],melted=[];
    for(const point of tiles||[]){
      const k=key(point.x,point.y),tile=tileAt(map,point.x,point.y);
      if(seen.has(k)||pool.has(k)||!moltenRunoffAllowed(map,tile)||!TerrainMaterial.isRock(tile))continue;
      seen.add(k);
      const stock=rockMass(tile,map),amount=Math.min(units(stock),units(energy));
      if(!amount)continue;
      tile.rockMass=clean(stock-volume(amount));
      tile.lavaDepth=volume(units(tile.lavaDepth)+amount);
      tile.lavaScorched=true;
      edits.push({x:tile.x,y:tile.y,setElevation:elevation(tile)-volume(amount)});
      melted.push({type:"VOLCANIC_ROCK_MELTED",source,x:tile.x,y:tile.y,volume:volume(amount)});
    }
    if(edits.length)events.push(...globalThis.HydrologyEngine.deformTerrainBatch(map,edits,{source}),...melted);
    return events;
  }

  function advanceMolten(map,rules,{events=[],inflow=0,wet=false,cycle=null}={}){
    if(!map?.tiles||!map.volcano&&!map.spellLavaProtectedCells)return events;
    const volcano=map.volcano,source=volcano?"VOLCANIC_LAVA":"MOLTEN_SPELL",allowed=t=>!!volcano&&naturalMoltenReceiver(map,t);
    const scorched=map.tiles.filter(t=>flowPassable(t)&&t.volcanicRidge!==true&&
      (volcano?.lake&&t.lavaScorched||t.spellMolten||!volcano&&units(t.lavaDepth)>0)&&units(t.lavaDepth)>0);
    const protectedCells=new Set(map.spellLavaProtectedCells||[]);
    const canRunoff=(from,to)=>from.spellMolten||!volcano?spellMoltenAllowed(map,to,protectedCells,{flow:true}):moltenRunoffAllowed(map,to);
    const dynamic=new Set(scorched),runoff=new Set();
    for(const t of scorched)for(const [dx,dy] of DIRS){
      const next=tileAt(map,t.x+dx,t.y+dy);
      if(canRunoff(t,next))runoff.add(next);
    }
    const tiles=map.tiles.filter(t=>allowed(t)||dynamic.has(t)||runoff.has(t));
    const byKey=new Map(tiles.map(t=>[key(t.x,t.y),t]));
    // Existing volumes on terrain changed to a wall still solidify in place.
    const occupied=map.tiles.filter(t=>allowed(t)||runoff.has(t)||units(t.lavaDepth)>0);
    const stores=new Map(occupied.map(t=>[t,units(t.lavaDepth)]));
    const before=[...stores.values()].reduce((a,b)=>a+b,0);
    const delta=new Map(),add=(t,value)=>delta.set(t,(delta.get(t)||0)+value);
    let injected=0,returned=0,transferred=0,spilled=0,solidified=0,cells=0;
    const reservoirs=new Map(),basinLevels=[];
    const supply=(t,target)=>{
      const prior=stores.get(t);
      injected+=Math.max(0,target-prior);
      returned+=Math.max(0,prior-target);
      stores.set(t,target);
    };
    const lake=(cycle?volcano?.lake??[]:[]).map(p=>byKey.get(key(p.x,p.y))).filter(Boolean);
    const lakeGroups=lakeComponents(lake,byKey);
    if(lake.length){
      const ventKeys=new Set(map.volcano.vents.map(t=>key(t.x,t.y)));
      const feeds=lakeGroups.map(group=>group.reduce((n,t)=>n+Number(ventKeys.has(key(t.x,t.y))),0));
      const pulse=Math.floor(rules.pulseVolume*rules.transferNumerator/rules.transferDenominator*map.volcano.lake.length);
      const surge=Number.isFinite(map.volcano.runout?.eruptionPulseScale)?Math.max(1,map.volcano.runout.eruptionPulseScale):1;
      const injectedPulse=cycle.erupting?Math.round(pulse*surge):cycle.charging?pulse:0;
      const additions=allocate(injectedPulse,feeds);
      const drains=cycle.receding?allocate(Math.round(pulse*((rules.exteriorLava?.eruptionTurns??1)+surge-1)),feeds):feeds.map(()=>0);
      for(const [i,group] of lakeGroups.entries()){
        let total=group.reduce((v,t)=>v+stores.get(t),0);
        // Spilled magma is already absent from total. Recession must not
        // draw those same losses from the permanent caldera pool. Keep the
        // authored resting head on the live beds, without manufacturing a
        // minimum volume if the reservoir was already partially emptied.
        const restDepth=units(rules.geology.terraceStep*rules.exteriorLava.restingFill);
        const restHead=Math.min(...group.map(t=>Math.round(elevation(t)*1000)))+restDepth;
        const restVolume=group.reduce((sum,t)=>sum+Math.max(0,restHead-Math.round(elevation(t)*1000)),0);
        const inflowMass=additions[i],outflowMass=Math.min(Math.max(0,total-restVolume),drains[i]);
        injected+=inflowMass;returned+=outflowMass;
        total+=inflowMass-outflowMass;
        equalizeMolten(group,stores,total);
        for(const cell of group)reservoirs.set(cell,{lip:null,rim:0});
      }
    }
    for(const [i,vent] of (volcano?.vents||[]).entries()){
      const t=byKey.get(key(vent.x,vent.y));
      if(!t)continue;
      const p=cycle&&map.volcano.outlets?.[i];
      if(p&&(!lake.length||reservoirs.has(t))){
        // Keep the deep conduit open. Excess not spilled from its real lip
        // returns to the underground source, not to the downstream rock ledger.
        const lip=byKey.get(key(p.x,p.y))??null,rim=lip?units(elevation(lip)-elevation(t)):Infinity;
        reservoirs.set(t,{lip,rim});
        if(lake.length)continue;
        const target=cycle.flow?rim+inflow:Math.floor(rim*cycle.fill);
        supply(t,target);
        const shore=(map.volcano.basins?.[i]??[]).map(p=>byKey.get(key(p.x,p.y)))
          .filter(cell=>cell&&cell!==t);
        for(const cell of shore)reservoirs.set(cell,{lip:null,rim:0});
        basinLevels.push({sourceTile:t,shore});
      }else if(!lake.length&&inflow>0){stores.set(t,stores.get(t)+inflow);injected+=inflow;}
    }
    for(const t of map.tiles)if(t.lavaOutflows)delete t.lavaOutflows;
    const out=new Map();
    const record=(from,{to,amount})=>{
      if(!out.has(from))out.set(from,new Map());
      const edges=out.get(from);edges.set(to,(edges.get(to)||0)+amount);
    };
    for(const t of tiles){
      const mobile=dynamic.has(t),reservoir=reservoirs.get(t);
      // Closing the vent only ends crater discharge. Liquid already
      // on a slope keeps moving by head difference until it crusts over.
      // Never let this unseal a lake mouth during a quiet round.
      if(cycle&&!cycle.flow&&(reservoir||(!lake.length&&!mobile)))continue;
      const edges=moltenOutflows(t,stores,byKey,rules,reservoir?
        {accept:to=>to===reservoir.lip,capacity:Math.max(0,stores.get(t)-reservoir.rim)}:
        {accept:to=>!reservoirs.has(to)&&(!t.spellMolten||canRunoff(t,to))&&(allowed(to)||mobile&&runoff.has(to)&&canRunoff(t,to))});
      for(const edge of edges){
        const {to,amount}=edge;
        record(t,edge);
        add(t,-amount);add(to,amount);transferred+=amount;
        if(reservoir)spilled+=amount;
        if(mobile)to.lavaScorched=true;
        if((t.spellMolten||!volcano)&&!allowed(to))to.spellMolten=true;
      }
    }
    // Spill transfers remove exact volume from their connected pool before
    // solving the new free surface. Blocked outlets never become receivers.
    if(cycle?.flow)for(const group of lakeGroups){
      const total=group.reduce((sum,t)=>sum+stores.get(t)+(delta.get(t)||0),0);
      equalizeMolten(group,stores,total);
      for(const t of group)delta.delete(t);
    }
    // Equilibrate the connected basin to the spill cell's free height after
    // discharge. Internal level adjustment and underground exchange are not
    // surface outflows: only the actual spillway can produce visible current.
    for(const {sourceTile,shore} of basinLevels){
      const depth=volume(stores.get(sourceTile)+(delta.get(sourceTile)||0));
      const head=elevation(sourceTile)+depth;
      for(const cell of shore)supply(cell,units(head-elevation(cell)));
    }
    if(cycle&&map.volcano.runout){
      // Settle the primary conserved update, then integrate the same
      // head-driven downhill flux across several smaller terrain cells.
      // The crater feeds only once; follow-through never creates volume.
      for(const [t,change] of delta)stores.set(t,stores.get(t)+change);
      delta.clear();
      const steps=Math.min(CFG.MAX_STEPS,Math.max(0,Math.trunc(map.volcano.runout.substeps??rules.exteriorLava.runoutSubsteps)));
      for(let i=0;i<steps;i++){
        for(const t of tiles){
          if(reservoirs.has(t)||!allowed(t)||!stores.get(t))continue;
          for(const edge of moltenOutflows(t,stores,byKey,rules,{accept:to=>allowed(to)&&!reservoirs.has(to)})){
            const {to,amount}=edge;
            record(t,edge);add(t,-amount);add(to,amount);transferred+=amount;
            if(t.lavaScorched)to.lavaScorched=true;
          }
        }
        if(!delta.size)break;
        for(const [t,change] of delta)stores.set(t,stores.get(t)+change);
        delta.clear();
      }
    }
    for(const [t,edges] of out)t.lavaOutflows=[...edges].map(([to,amount])=>({x:to.x,y:to.y,volume:volume(amount)}));
    for(const [t,amount] of stores){
      const molten=amount+(delta.get(t)||0);
      if(!molten){delete t.lavaDepth;delete t.lavaScorched;delete t.spellMolten;continue;}
      const cooling=wet||globalThis.HydrologyEngine.isWater(t)?rules.wetCrust:rules.ambientCrust;
      const crust=reservoirs.has(t)||cycle?.flow&&!t.lavaScorched?0:Math.min(molten,
        cycle&&!t.lavaScorched?Math.max(cooling,Math.ceil(molten/cycle.coolingTurns)):cooling);
      const remainder=molten-crust;
      if(remainder>0)t.lavaDepth=volume(remainder);else {delete t.lavaDepth;delete t.lavaScorched;delete t.spellMolten;}
      if(crust>0){
        solidifyMolten(map,t,crust,remainder,events,source);
        solidified+=crust;cells++;
      }
    }
    if(!volcano&&!occupied.some(t=>units(t.lavaDepth)>0))delete map.spellLavaProtectedCells;
    if(injected||before){
      const after=occupied.reduce((sum,t)=>sum+units(t.lavaDepth),0);
      events.push({type:"VOLCANIC_LAVA_BALANCE",source,injected:volume(injected),transferred:volume(transferred),
        solidified:volume(solidified),...(cycle?{returned:volume(returned),spilled:volume(spilled)}:{}),before:volume(before),after:volume(after),
        residual:volume(before+injected-returned-solidified-after),cells});
    }
    return events;
  }

  function event(flow,{type="MASS_FLOW",source="STABILITY_FAILURE",damage=0,forceDistance=1,contactProfile="SURFACE_FLOW",extra={}}={}){
    return{type,material:flow.material,x:flow.path[0]?.x,y:flow.path[0]?.y,source,path:flow.path.map(p=>({...p})),cells:(flow.cells||flow.path).map(p=>({...p})),mass:clean(flow.mass),damage:Math.max(0,Math.round(Number(damage||0))),forceDistance:Math.max(0,Math.round(Number(forceDistance||0))),contactProfile,...extra};
  }

  const rockfallDamage=mass=>20+mass*24;
  function rockfallEvent(flow,{source,terrainEvolution}={}){
    return event(flow,{source,damage:rockfallDamage(flow.mass),forceDistance:Math.max(1,Math.min(4,Math.ceil(flow.mass/1.1))),
      extra:terrainEvolution?{terrainEvolution}:{}});
  }

  return Object.freeze({MATERIAL,CFG,advanceMolten,meltRock,spellMoltenAllowed,addSpellMolten,coolSpellMoltenContact,initializeMoltenOutflows,rockfallEvent,rockfallDamage,previewGround,tileAt,elevation,snow,rockMass,downhill,trace,apply,event});
})();
globalThis.MassFlowEngine=MassFlowEngine;
