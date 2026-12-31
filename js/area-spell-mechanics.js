/**
 * Canonical AREA_PUSH / AREA_DAMAGE terrain and shockwave reductions shared
 * by card spells and unit skills. The owning action controller pays its own
 * resources and resolves its own primary damage; this layer never duplicates
 * an attack roll or a fixed card base damage.
 */
export const AreaSpellMechanics=Object.freeze({
  spellTerrainProtection(world){
    const protectedCells=new Set();
    const add=p=>{if(Number.isSafeInteger(p?.x)&&Number.isSafeInteger(p?.y))protectedCells.add(`${p.x},${p.y}`);};
    for(const point of world?.stage?.deploymentPoints||[])for(const p of [...(point.area||[]),...(point.captureTiles||[])])add(p);
    for(const p of world?.cores||world?.stage?.cores||[])add(p);
    return protectedCells;
  },
  // Ground dragonfire cannot enter a roofed passage; direct targets are still
  // live occupants, so objective ground protection cannot grant invulnerability.
  damageFootprint(map,center,effect,aoeTiles=(p,r)=>TacticalEngine.aoeTiles(map,p,r)){
    return aoeTiles(center,Math.max(0,Number(effect?.radius||0))).filter(t=>
      TacticalEngine.passageContact?.(map,center,t)!==false&&(!effect?.protectedTerrain||t.terrain!=="WALL"&&!t.coveredPassage));
  },
  canDirectDamage(unit,effect){return !!unit?.alive&&(!effect?.groundOnly||!globalThis.VerticalMobilityEngine?.isAirborne(unit));},
  applyAreaMoltenImpact({world,affected,effect,source,logEnvironmentEvent}){
    const map=world.map,env=world.environmentState,mass=globalThis.MassFlowEngine;
    const protectedCells=this.spellTerrainProtection(world);
    const grounds=affected.filter(tile=>mass?.spellMoltenAllowed(map,tile,protectedCells));
    // Resolve a single certified footprint, once. No repeated full-map molten
    // scans per card tile. Existing Heat/terrain/object forces own the burning.
    const events=this.applyTerrainImpact({map,environmentState:env,affected:grounds,forces:effect.forces||[],logEnvironmentEvent});
    const start=events.length;
    mass.addSpellMolten(map,grounds,{depth:effect.moltenDepth,protectedCells,source,events});
    EnvironmentEngine.resolveMoltenWaterContact(map,env,events,grounds);
    events.slice(start).forEach(logEnvironmentEvent);
    return events;
  },
  // Within one intended impact, a body is a target, not one target per tile.
  // A second authored impact (e.g. a separate projectile) calls this anew.
  distinctLivingOccupants(tiles,unitAt){
    const seen=new Set(),targets=[];
    for(const tile of tiles){
      const unit=unitAt(tile.x,tile.y);
      if(!unit?.alive||seen.has(unit.id))continue;
      seen.add(unit.id);
      targets.push(unit);
    }
    return targets;
  },
  resolveAreaPush({map,environmentState,center,affected,effect,name,
    unitAt,applyForcedMovement,logEnvironmentEvent,resolveEnvironmentEvents,pushLog,defeatCredit=null}){
    if(!map||!environmentState||!center||!Array.isArray(affected)||!effect||effect.type!=='AREA_PUSH')
      throw Error('CANONICAL_AREA_PUSH_CONTEXT_REQUIRED');
    for(const key of ['unitAt','applyForcedMovement','logEnvironmentEvent','resolveEnvironmentEvents'])
      if(typeof ({unitAt,applyForcedMovement,logEnvironmentEvent,resolveEnvironmentEvents})[key]!=='function')
        throw Error(`CANONICAL_AREA_PUSH_HOOK_REQUIRED:${key}`);
    // These values come from the official card. Never insert a druid-only
    // damage/lift multiplier or create a fake one-cell Babylon tornado.
    const events=affected.map(tile=>EnvironmentEngine.createTornado(
      environmentState,tile.x,tile.y,{map,duration:2,
        pushDistance:Number(effect.distance||2),lift:Number(effect.lift||3),
        damage:Number(effect.damage||20),fireDamage:Number(effect.fireTornadoDamage||45),
        resistAxes:effect.resistAxes||{horizontal:false,vertical:true}}));
    events.forEach(logEnvironmentEvent);
    resolveEnvironmentEvents(events,{reason:`${name} 捲起實際水量`,defeatCredit});
    if(events.some(e=>e.type==='FIRE_TORNADO_CREATED'))pushLog?.('🔥🌪 火焰與龍捲風結合，形成火龍捲！','SYSTEM');
    let contacts=0;
    const contactedUnitIds=new Set();
    for(const tile of affected){
      const unit=unitAt(tile.x,tile.y);
      if(!unit?.alive||contactedUnitIds.has(unit.id))continue;
      // One multi-tile body receives exactly one displacement/damage roll.
      contactedUnitIds.add(unit.id);
      const wind=EnvironmentEngine.effectAt(environmentState,tile.x,tile.y).find(
        e=>e.type===EnvironmentEngine.EFFECT.FIRE_TORNADO)||
        EnvironmentEngine.effectAt(environmentState,tile.x,tile.y).find(
          e=>e.type===EnvironmentEngine.EFFECT.TORNADO);
      const element=String(wind?.element||'AIR').toUpperCase();
      const windName=wind?.type===EnvironmentEngine.EFFECT.FIRE_TORNADO||element==='FIRE'?
        '火龍捲':element==='WATER'?'水龍捲':'龍捲風';
      applyForcedMovement(center,unit,Number(wind?.pushDistance||effect.distance||2),{
        name:windName,lift:Number(wind?.lift||effect.lift||0),
        damage:Number(wind?.damage||effect.damage||0),
        damageType:wind?.damageType||'PHYSICAL',resistAxes:wind?.resistAxes||effect.resistAxes,
        ...(defeatCredit?{defeatCredit}:{})});
      contacts++;
    }
    return{events,contacts,affectedTiles:affected.length};
  },
  resolveShockwave({center,innerRadius,shockwave,aoeTiles,unitAt,applyForcedMovement,name,pushLog,defeatCredit=null}){
    if(!shockwave)return{contacts:0,outerRadius:innerRadius};
    for(const [key,fn] of Object.entries({aoeTiles,unitAt,applyForcedMovement}))
      if(typeof fn!=='function')throw Error(`CANONICAL_SHOCKWAVE_HOOK_REQUIRED:${key}`);
    const core=Math.max(0,Number(innerRadius||0));
    const radius=core+Math.max(0,Number(shockwave.outerRadius||0));
    if(radius<=core)return{contacts:0,outerRadius:radius};
    const targets=[],seen=new Set();
    for(const tile of aoeTiles(center,radius)){
      const distance=Math.abs(Number(tile.x)-Number(center.x))+Math.abs(Number(tile.y)-Number(center.y));
      if(distance<=core)continue;
      const unit=unitAt(tile.x,tile.y);
      if(!unit?.alive||seen.has(unit.id))continue;
      seen.add(unit.id);targets.push(unit);
    }
    if(targets.length)pushLog?.(`${name} 的衝擊波掃過外圈｜${targets.length} 個目標。`,'BATTLE');
    for(const unit of targets){
      if(!unit.alive)continue;
      applyForcedMovement(center,unit,Math.max(0,Number(shockwave.distance||0)),{
        name:`${name}衝擊波`,lift:Math.max(0,Number(shockwave.lift||0)),
        damage:Math.max(0,Number(shockwave.damage||0)),
        damageType:shockwave.damageType||'PHYSICAL',resistAxes:shockwave.resistAxes||null,
        ...(defeatCredit?{defeatCredit}:{})});
    }
    return{contacts:targets.length,outerRadius:radius};
  },
  applyTerrainImpact({map,environmentState,affected,forces,logEnvironmentEvent}){
    if(!map||!environmentState||!Array.isArray(affected)||!Array.isArray(forces))
      throw Error('CANONICAL_TERRAIN_IMPACT_CONTEXT_REQUIRED');
    const events=[];
    for(const tile of affected){
      const next=EnvironmentEngine.apply({map,state:environmentState,x:tile.x,y:tile.y,forces})||[];
      events.push(...next);next.forEach(logEnvironmentEvent);
    }
    // Later impacted tiles may displace rainwater into the crater again.
    // Settle once after the complete shared card/skill footprint.
    const before=events.length;
    EnvironmentEngine.resolveMoltenWaterContact?.(map,environmentState,events);
    events.slice(before).forEach(logEnvironmentEvent);
    return events;
  }
});
globalThis.AreaSpellMechanics=AreaSpellMechanics;
