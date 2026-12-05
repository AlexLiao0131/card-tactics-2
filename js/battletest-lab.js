/**
 * Dedicated Battle Test entry. This file is never imported by index.html.
 * The ONE production CardTacticsRuntime is used for combat, climate, AI,
 * unit creation and Babylon presentation; this module only controls its
 * existing debug API and registers a deterministic test stage/map fixture.
 */
import {
  LAB_STAGE_ID,LAB_WIDTH,LAB_HEIGHT,LAB_REGIONS,regionAt,registerBattleTestArena
} from './battletest-arena.js';

const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const labelTeam=team=>team==='P'?'我方':team==='E'?'敵方':'中立';
const sleepReady=async()=>{
  // Main uses top-level await. Do not race ShellUI.bind()/renderer event wiring.
  for(let n=0;n<1200;n++){
    if(globalThis.MAPS&&globalThis.STAGES&&globalThis.CARDS&&
       globalThis.CardTacticsRuntime?.debug?.spawnCharacterCard&&
       globalThis.CardTacticsPresentation&&
       $('titleScreen')?.classList.contains('active'))return;
    if($('bootStatus')?.textContent?.includes('啟動失敗'))throw Error($('bootStatus').textContent);
    await sleep(50);
  }
  throw Error('正式遊戲啟動逾時；請檢查 Babylon.js 或其他核心程式是否成功載入。');
};
const uniqueLabel=(unit)=>`${labelTeam(unit.team)}｜${unit.name}｜${unit.id} (${unit.x},${unit.y})`;

function buildPanel(){
  const panel=document.createElement('aside');
  panel.id='battleTestLab';panel.className='bt-lab';panel.setAttribute('aria-label','獨立戰鬥測試控制台');
  panel.innerHTML=`<header><strong>BATTLE TEST｜自由召喚</strong><button id="labHide" type="button" title="收起控制台">收起</button><button id="labExit" type="button">離開</button></header>
    <div class="bt-lab-body">
      <section><h4>固定矩形地形｜20 × 14</h4><div class="bt-lab-grid" id="labGrid" role="grid" aria-label="測試地形座標選擇"></div>
        <p id="labCellInfo" class="bt-lab-legend">選格設定召喚／移動座標。</p>
        <p class="bt-lab-hint">平地／森林／高地／岩壁／泥地／淺水／深水／斷崖／砂地各為規則矩形。這是真正的戰場地形，不是顯示用圖片。</p>
      </section>
      <section><h4>直接召喚角色</h4><label for="labCharacter">角色卡（可重複召喚同角色）</label><input id="labSearch" type="search" placeholder="搜尋角色名稱／ID"><select id="labCharacter" aria-label="角色"></select>
        <div class="bt-lab-row three"><label>陣營<select id="labOwner"><option value="PLAYER">我方</option><option value="ENEMY">敵方</option><option value="NEUTRAL">中立</option></select></label>
          <label>X<input id="labSpawnX" type="number" min="0" max="19" step="1" value="2"></label>
          <label>Y<input id="labSpawnY" type="number" min="0" max="13" step="1" value="2"></label></div>
        <button id="labPickSpawn" class="bt-pick-map" type="button" style="width:100%">點擊 3D 地圖選召喚座標</button>
        <button id="labSpawn" type="button" style="width:100%">在指定座標生成角色</button></section>
      <section><h4>已生成角色／重設站位</h4><select id="labUnits" aria-label="現有角色"></select>
        <div class="bt-lab-row three"><label>X<input id="labMoveX" type="number" min="0" max="19" step="1" value="0"></label>
          <label>Y<input id="labMoveY" type="number" min="0" max="13" step="1" value="0"></label>
          <button id="labMove" type="button" style="align-self:end">移到座標</button></div>
        <button id="labPickMove" class="bt-pick-map" type="button" style="width:100%">點擊 3D 地圖選移動座標</button></section>
      <section id="labMotionSection"><h4>動作預覽｜不消耗回合與資源</h4>
        <p class="bt-lab-hint">選上方「已生成角色」作為演員；需要對手時選目標。位移預覽使用上方重設站位的 X/Y，不會真正移動。</p>
        <label>動作／技能<select id="labMotion"></select></label>
        <label>目標角色<select id="labMotionTarget"><option value="">無／自身</option></select></label>
        <div class="bt-lab-row"><label>播放速度<select id="labMotionSpeed"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label>
          <label>面向<select id="labMotionFacing"><option value="AUTO">自動朝向目標</option><option value="N">北</option><option value="E">東</option><option value="S">南</option><option value="W">西</option></select></label></div>
        <div class="bt-lab-row"><button id="labMotionPlay" type="button">播放並收起</button><button id="labMotionStop" type="button">停止／還原</button></div>
        <p class="bt-lab-hint">死亡可重播，角色不會真的死亡。此處驗收骨架與位移；技能傷害、特效與實際命中仍用正常戰鬥測試。</p></section>
      <section><h4>氣候與環境回合</h4><div class="bt-lab-row"><select id="labWeather" aria-label="氣候">
          <option value="CLEAR">晴朗</option><option value="FOG">迷霧</option><option value="RAIN">下雨</option><option value="HEAVY_RAIN">豪雨</option><option value="THUNDERSTORM">雷雨</option><option value="TYPHOON">颱風</option><option value="SNOW">降雪</option><option value="BLIZZARD">暴風雪</option><option value="SCORCHING_SUN">烈日</option>
        </select><button id="labSetWeather" type="button">切換天氣</button></div>
        <div class="bt-lab-row"><select id="labDayNight" aria-label="日夜"><option value="DAY">白天</option><option value="NIGHT">夜晚</option></select><button id="labSetTime" type="button">切換日夜</button></div>
        <div class="bt-lab-row"><select id="labMoon" aria-label="世界月相"><option value="NEW">新月</option><option value="WAXING_CRESCENT">眉月</option><option value="FIRST_QUARTER">上弦月</option><option value="WAXING_GIBBOUS">盈凸月</option><option value="FULL">滿月</option><option value="WANING_GIBBOUS">虧凸月</option><option value="LAST_QUARTER">下弦月</option><option value="WANING_CRESCENT">殘月</option></select><button id="labSetMoon" type="button">切換月光</button></div>
        <div class="bt-lab-row"><select id="labWind" aria-label="風向"><option value="CALM">無風</option><option value="N">向北</option><option value="E">向東</option><option value="S">向南</option><option value="W">向西</option><option value="NE">向東北</option><option value="SE">向東南</option><option value="SW">向西南</option><option value="NW">向西北</option></select><button id="labSetWind" type="button">風向／風力</button></div>
        <label>風力（0–8）<input id="labWindStrength" type="number" min="0" max="8" step="0.5" value="2"></label>
        <div class="bt-lab-row"><button id="labAdvance" type="button">環境推進 1 回合</button><button id="labReset" type="button">清空／重設戰場</button></div>
        <p class="bt-lab-hint">降雨、積雪、水流等由原環境引擎運算。按環境推進可觀察變化；角色技能與一般攻擊使用原始戰鬥選單。</p>
      </section><p id="labStatus" class="bt-lab-status" role="status" aria-live="polite">啟動測試場...</p>
    </div>`;
  const toggle=document.createElement('button');toggle.className='bt-lab-toggle';toggle.id='labRestore';toggle.type='button';toggle.hidden=true;toggle.textContent='開啟 TEST 控制台';
  const replay=document.createElement('button');replay.className='bt-lab-toggle';replay.id='labMotionReplay';replay.type='button';replay.hidden=true;replay.textContent='重播';replay.style.left='auto';replay.style.right='10px';
  const stop=document.createElement('button');stop.className='bt-lab-toggle';stop.id='labMotionQuickStop';stop.type='button';stop.hidden=true;stop.textContent='停止';stop.style.left='auto';stop.style.right='82px';
  const picker=document.createElement('div');picker.className='bt-pick-banner';picker.id='labPickBanner';picker.hidden=true;
  picker.setAttribute('role','status');picker.setAttribute('aria-live','polite');
  const prompt=document.createElement('span');prompt.id='labPickPrompt';
  const cancel=document.createElement('button');cancel.id='labCancelPick';cancel.type='button';cancel.textContent='取消選格';
  picker.append(prompt,cancel);
  document.body.append(panel,toggle,picker,replay,stop);
  return {panel,toggle,picker,replay,stop};
}

async function start(){
  await sleepReady();
  document.body.classList.add('battletest-page');
  registerBattleTestArena(globalThis.MAPS,globalThis.STAGES);
  // No second game engine. This selects a stage for the existing resetBattle().
  globalThis.CardTacticsBattleSetup={stageId:LAB_STAGE_ID};
  const game=globalThis.CardTacticsRuntime;
  game.resetBattle();
  for(const screen of document.querySelectorAll('.game-screen'))
    screen.classList.toggle('active',screen.id==='battleScreen');
  await new Promise(resolve=>requestAnimationFrame(resolve));
  window.dispatchEvent(new CustomEvent('cardtactics:battle-screen-enter'));
  $('battleBack').onclick=()=>window.location.assign('./index.html');
  const {panel,toggle,picker,replay,stop}=buildPanel();
  let lastPreview=null;
  const find=id=>panel.querySelector('#'+id);
  const setPanelVisible=shown=>{
    panel.hidden=!shown;
    toggle.hidden=shown;replay.hidden=shown||!lastPreview;stop.hidden=shown||!lastPreview;
    document.body.classList.toggle('bt-lab-open',shown);
  };
  setPanelVisible(true);
  const info=(message,bad=false)=>{
    const target=find('labStatus');target.textContent=message;target.classList.toggle('error',bad);
  };
  const valid=(x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&!!regionAt(x,y);
  const coords=(xId,yId)=>[xId,yId].map(id=>{const v=find(id).value;return v===''?NaN:Number(v);});
  const buttons=new Map();
  const chooseCell=(x,y,target='both')=>{
    if(target==='both'||target==='spawn'){
      find('labSpawnX').value=x;find('labSpawnY').value=y;
    }
    if(target==='both'||target==='move'){
      find('labMoveX').value=x;find('labMoveY').value=y;
    }
    for(const [key,b] of buttons)b.classList.toggle('selected',key===`${x},${y}`);
    const region=regionAt(x,y);
    find('labCellInfo').textContent=`選擇 (${x},${y})｜${region?.name||'超出範圍'}｜${region?.terrain||'—'}`;
  };
  for(let y=0;y<LAB_HEIGHT;y++)for(let x=0;x<LAB_WIDTH;x++){
    const r=regionAt(x,y),button=document.createElement('button');
    button.type='button';button.style.background=r.color;
    button.title=`(${x},${y}) ${r.name}`;button.setAttribute('role','gridcell');
    button.setAttribute('aria-label',button.title);
    button.onclick=()=>chooseCell(x,y);find('labGrid').appendChild(button);
    buttons.set(`${x},${y}`,button);
  }
  chooseCell(2,2);
  // Only one coordinate capture at a time. The ONE native Babylon canvas
  // supplies tile X/Y via js/main.js, and this consumes exactly that click.
  // Outside this explicit selection mode, every map tap remains normal combat.
  let pickMode=null;
  const stopPicking=()=>{
    pickMode=null;picker.hidden=true;
    document.body.classList.remove('bt-lab-is-picking');
    setPanelVisible(true);
  };
  const beginPicking=mode=>{
    if(!['spawn','move'].includes(mode))return;
    pickMode=mode;
    picker.querySelector('#labPickPrompt').textContent=mode==='spawn'
      ?'請點選 3D 戰場格子，設定召喚 X/Y（不會執行戰鬥操作）'
      :'請點選 3D 戰場格子，設定移動 X/Y（不會執行戰鬥操作）';
    setPanelVisible(false);
    toggle.hidden=true;replay.hidden=true;stop.hidden=true;picker.hidden=false;
    document.body.classList.add('bt-lab-is-picking');
  };
  find('labPickSpawn').onclick=()=>beginPicking('spawn');
  find('labPickMove').onclick=()=>beginPicking('move');
  picker.querySelector('#labCancelPick').onclick=()=>{
    stopPicking();info('已取消地圖選格，未移動或召喚角色。');
  };
  window.addEventListener('keydown',event=>{
    if(pickMode&&event.key==='Escape'){
      event.preventDefault();stopPicking();info('已取消地圖選格。');
    }
  });
  globalThis.CardTacticsBattleTest=Object.freeze({onTilePicked(x,y){
    if(!pickMode)return false;
    const mode=pickMode;
    if(!valid(x,y)){
      stopPicking();info('所選地格無效，請重新選擇。',true);
      return true;
    }
    chooseCell(x,y,mode);
    stopPicking();
    const name=regionAt(x,y)?.name||'未知地形';
    info(`已從 3D 地圖填入${mode==='spawn'?'召喚':'移動'}座標 (${x},${y})｜${name}。確認後按對應的生成／移動按鈕。`);
    return true;
  }});
  const allCards=Object.values(globalThis.CARDS).filter(c=>
    globalThis.CardDatabase?.isCharacter?.(c)||c.type==='CHARACTER').sort((a,b)=>
      Number(b.unitType==='HERO')-Number(a.unitType==='HERO')||a.name.localeCompare(b.name,'zh-Hant'));
  const choices=find('labCharacter');
  const refreshCards=()=>{
    const current=choices.value,term=find('labSearch').value.trim().toLocaleLowerCase();
    choices.replaceChildren();
    for(const card of allCards){
      if(term&&!`${card.name} ${card.id} ${card.characterId||''}`.toLocaleLowerCase().includes(term))continue;
      const o=new Option(`${card.unitType==='HERO'?'★ ':''}${card.name}｜${card.characterId||card.id}`,card.id);
      choices.appendChild(o);
    }
    if([...choices.options].some(o=>o.value===current))choices.value=current;
  };
  refreshCards();find('labSearch').oninput=refreshCards;
  const liveUnits=()=>game.debug.state().units||[];
  const unitRenderer=()=>globalThis.CardTacticsRenderer?.units;
  const entryFor=id=>unitRenderer()?.entries?.get(String(id));
  const spawnLoadouts=new Map();
  const characterFor=entry=>{
    const unit=entry?.lastUnit;if(!unit?.characterId)return null;
    try{return globalThis.LoadoutDatabase?.resolveCharacter?.(unit.characterId,spawnLoadouts.get(String(unit.id))||null);}catch(_){return null;}
  };
  const commonMotions=[['IDLE','待機'],['WALK','行走'],['ATTACK','武器普攻'],['CAST','一般施法'],['HURT','受傷'],['DODGE','迴避'],['PARRY','招架'],['BLOCK','格擋'],['DEATH','死亡'],['KNOCKBACK','擊退'],['AIRBORNE','擊飛'],['FALL','摔落'],['LEAP','跳躍'],['STUN','暈眩'],['FEAR','恐懼'],['SILENCE','沉默'],['SWIM','游泳'],['DROWN','溺水']];
  const refreshMotionChoices=()=>{
    const select=find('labMotion'),old=select.value,actorId=find('labUnits').value;
    const entry=entryFor(actorId),character=characterFor(entry);
    select.replaceChildren(...commonMotions.map(([id,label])=>new Option(label,id)));
    const skills=document.createElement('optgroup');skills.label='角色正式技能';
    for(const id of character?.skillIds||character?.skills||[]){
      const skill=globalThis.SKILLS?.[id];if(!skill)continue;
      skills.appendChild(new Option(skill.name,`skill:${id}`));
      for(const variant of skill.variants||[])skills.appendChild(new Option(`${skill.name}・${variant.name}`,`skill:${id}:${variant.id}`));
      for(const [form,variant] of Object.entries(globalThis.ResourceEngine?.RESOURCE_PROFILES?.duality?.spellForms?.[id]||{}))
        skills.appendChild(new Option(variant.name,`skill:${id}:duality-${form}`));
    }
    if(skills.children.length)select.appendChild(skills);
    if([...select.options].some(o=>o.value===old))select.value=old;
    const target=find('labMotionTarget'),former=target.value;
    target.replaceChildren(new Option('無／自身',''),...liveUnits().filter(u=>String(u.id)!==String(actorId)).map(u=>new Option(uniqueLabel(u),u.id)));
    if([...target.options].some(o=>o.value===former))target.value=former;
  };
  const direction=(a,b,fallback='S')=>{
    const dx=Number(b.x)-Number(a.x),dy=Number(b.y)-Number(a.y);
    return !dx&&!dy?fallback:Math.abs(dx)>Math.abs(dy)?(dx>0?'E':'W'):(dy>0?'S':'N');
  };
  const point=u=>({x:Number(u.x),y:Number(u.y),z:Number(u.renderZ??u.z??0)});
  const previewPlan=()=>{
    const id=find('labUnits').value,entry=entryFor(id),targetEntry=entryFor(find('labMotionTarget').value);
    if(!entry)throw Error('角色尚未出現在 3D 戰場，請先召喚。');
    const u=entry.lastUnit,character=characterFor(entry),a={...u,...point(u),character},b=targetEntry?{...targetEntry.lastUnit,...point(targetEntry.lastUnit),character:characterFor(targetEntry)}:a;
    const facing=find('labMotionFacing').value==='AUTO'?direction(a,b,u.facing):find('labMotionFacing').value;
    a.facing=facing;
    const anim=globalThis.UnitAnimationEngine,kind=find('labMotion').value;
    const stateEvent=(actor,state,extra={})=>({unitId:actor.id,...point(actor),facing:actor.facing,state,duration:anim.visualDefinition(actor.visualId,state).duration,...extra});
    const action=(actor,victim,skill,extra={})=>anim.describeAction(actor,victim,skill,extra);
    const tileAt=(x,y)=>globalThis.CardTacticsRenderer?.lastState?.map?.tiles?.find(t=>t.x===x&&t.y===y);
    const [mx,my]=coords('labMoveX','labMoveY');
    let end=valid(mx,my)?{x:mx,y:my,z:Number(tileAt(mx,my)?.elevation??a.z)}:point(a);
    if(end.x===a.x&&end.y===a.y){const [dx,dy]=({N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]})[facing]||[0,1];const x=a.x+dx,y=a.y+dy;if(valid(x,y))end={x,y,z:Number(tileAt(x,y)?.elevation??a.z)};}
    const path=[point(a),end];
    // These are explicitly synthetic preview positions; never written to the board.
    const adjacent=(victim,from)=>[[1,0],[0,1],[-1,0],[0,-1]].map(([dx,dy])=>({x:victim.x+dx,y:victim.y+dy}))
      .filter(p=>valid(p.x,p.y)&&regionAt(p.x,p.y)?.terrain!=='WALL'&&!liveUnits().some(u=>String(u.id)!==String(a.id)&&u.x===p.x&&u.y===p.y))
      .map(p=>({...p,z:Number(tileAt(p.x,p.y)?.elevation??from.z)}));
    const relocated=(actor,p)=>({...actor,...p,renderZ:p.z});
    if(kind.startsWith('skill:')){
      const [,id,variant]=kind.split(':');let skill=globalThis.SkillDatabase?.get?.(id);
      if(variant?.startsWith('duality-'))skill={...skill,...globalThis.ResourceEngine?.RESOURCE_PROFILES?.duality?.spellForms?.[id]?.[variant.slice(8)]};
      else if(variant)skill=globalThis.SkillDatabase?.resolveVariant?.(skill,variant);
      if(!skill)throw Error('技能不存在。');
      if(skill.ganfan){
        if(a===b)throw Error('雁反需要另一名已召喚角色作為反擊者。');
        const incoming={...b,facing:direction(b,a,b.facing)},weapon=Object.entries(incoming.character?.weapons||{}).find(([,w])=>['SLASH','PIERCE','STRIKE'].includes(w.attackType));
        const counter={id:null,category:'ATTACK',attackType:weapon?.[1]?.attackType||'SLASH',weapon:weapon?.[0]};
        return [action(a,b,skill),action(incoming,a,counter,{after:0,afterProgress:1}),stateEvent(a,'PARRY',{skillId:skill.id,after:1,afterProgress:.5}),action(a,b,skill,{role:'GANFAN_FOLLOWUP',after:2,afterProgress:1})];
      }
      if(skill.jumpShockwave)return [stateEvent(a,'WALK',{path,kind:'LEAP',arcHeight:1,duration:750}),action(relocated(a,end),b,skill)];
      if(skill.id==='lion_flash')return [action(a,b,skill,{path,transitCommitted:true})];
      if(skill.id==='shadow_step')return [stateEvent(a,'WALK',{path,kind:'TELEPORT',duration:450})];
      if(skill.backstep)return [action(a,b,skill,{backstepLanding:end})];
      if(skill.id==='nether_slash'&&Number(skill.hitCount)>1){
        const sites=a===b?[]:adjacent(b,a).filter(p=>p.x!==a.x||p.y!==a.y),route=[point(a)];
        for(let i=1;i<skill.hitCount;i++)route.push(sites.length?sites[(i-1)%sites.length]:point(a));
        return [action(a,b,skill,{path:route,transitCommitted:true,blinkCombo:true})];
      }
      if(skill.danceSequence){
        const events=[],sites=a===b?[]:adjacent(b,a).filter(p=>p.x!==a.x||p.y!==a.y);let actor=a;
        for(let i=0;i<3;i++){
          if(i&&sites.length){const p=sites[(i-1)%sites.length];events.push(stateEvent(actor,'WALK',{kind:'DANCE_STEP',path:[point(actor),p],duration:360}));actor=relocated(actor,p);actor.facing=direction(actor,b,facing);}
          events.push(action(actor,b,skill,{danceStep:i+1,hitCount:1}));
        }return events;
      }
      if(skill.deathDance){
        if(a===b)throw Error('死亡之舞請選擇另一名角色作為第一個演出目標。');
        const others=liveUnits().filter(u=>String(u.id)!==String(a.id)&&String(u.id)!==String(b.id)&&u.team===b.team).map(u=>entryFor(u.id)?.lastUnit).filter(Boolean);
        const events=[];let actor=a;
        for(const [i,victim] of [b,...others].entries()){
          const p=adjacent(victim,actor).sort((m,n)=>Math.abs(m.x-actor.x)+Math.abs(m.y-actor.y)-Math.abs(n.x-actor.x)-Math.abs(n.y-actor.y))[0];
          if(p&&(p.x!==actor.x||p.y!==actor.y)){events.push(stateEvent(actor,'WALK',{kind:'DANCE_STEP',path:[point(actor),p],duration:360}));actor=relocated(actor,p);}
          actor={...actor,facing:direction(actor,victim,facing)};
          events.push(action(actor,victim,{...skill,...skill.deathDance.strike},{deathDanceStep:i+1,hitCount:1}));
        }return events;
      }
      return [action(a,b,skill)];
    }
    if(kind==='ATTACK'){
      const weapon=Object.entries(character?.weapons||{})[0];
      const type=weapon?.[1]?.attackType||'SLASH';
      return [action(a,b,{category:'ATTACK',attackType:type,weapon:weapon?.[0]})];
    }
    if(['WALK','KNOCKBACK','AIRBORNE','FALL','LEAP','SWIM'].includes(kind)){
      const extra=kind==='AIRBORNE'?{kind:'AIRBORNE_FORCE',path:[point(a),{...point(a),z:a.z+2}, {...end,z:end.z+2},end]}:
        kind==='FALL'?{kind:'FORCED_MOVE',path:[{...point(a),z:a.z+2},point(a)]}:
        kind==='KNOCKBACK'?{kind:'FORCED_MOVE',path}:kind==='LEAP'?{kind:'LEAP',path,arcHeight:1}:{kind:'UNIT',path};
      if(kind==='SWIM')extra.previewPose={verticalMode:'SWIMMING'};
      return [stateEvent(a,'WALK',{...extra,duration:1200})];
    }
    if(['STUN','FEAR','SILENCE','DROWN'].includes(kind))return [stateEvent(a,'IDLE',{duration:2500,previewPose:kind==='DROWN'?{verticalMode:'SINKING',waterBreathing:false,waterInteractionState:'SINKING'}:{effects:[{id:kind,type:kind,classification:'NEGATIVE'}]}})];
    return [stateEvent(a,kind,{duration:kind==='IDLE'?2000:anim.visualDefinition(a.visualId,kind).duration})];
  };
  const runPreview=(saved=null)=>{
    try{
      const data=saved||{events:previewPlan(),speed:Number(find('labMotionSpeed').value),label:find('labMotion').selectedOptions[0]?.text||'動作'};
      if(!unitRenderer()?.previewMotion?.(data.events,{speed:data.speed}))throw Error('戰鬥動畫播放中或角色已消失，請稍後重播。');
      lastPreview=data;info(`預覽：${data.label}（${data.speed}×），僅演出，不影響戰鬥。`);setPanelVisible(false);
    }catch(error){info(error.message,true);setPanelVisible(true);}
  };
  const clearPreview=()=>{unitRenderer()?.stopMotionPreview?.();lastPreview=null;replay.hidden=true;stop.hidden=true;};
  find('labMotionPlay').onclick=()=>runPreview();find('labMotionStop').onclick=()=>{clearPreview();info('已停止預覽。');};
  replay.onclick=()=>lastPreview&&runPreview(lastPreview);stop.onclick=clearPreview;

  const refreshUnits=(keep=true)=>{
    const list=find('labUnits'),previous=keep?list.value:null;
    list.replaceChildren();
    for(const unit of liveUnits())list.appendChild(new Option(uniqueLabel(unit),unit.id));
    if(previous&&[...list.options].some(o=>o.value===previous))list.value=previous;
    if(!keep||!previous)syncUnitPosition();
    refreshMotionChoices();
  };
  const syncUnitPosition=()=>{
    const unit=liveUnits().find(u=>u.id===find('labUnits').value);
    if(unit){find('labMoveX').value=unit.x;find('labMoveY').value=unit.y;}
  };
  find('labUnits').onchange=()=>{clearPreview();syncUnitPosition();refreshMotionChoices();};
  find('labSpawn').onclick=()=>{
    const [x,y]=coords('labSpawnX','labSpawnY'),cardId=choices.value;
    if(!valid(x,y))return info(`無效座標：X 0–${LAB_WIDTH-1}、Y 0–${LAB_HEIGHT-1}，且必須為整數。`,true);
    if(regionAt(x,y)?.terrain==='WALL')return info('岩壁屬於不可通行地形，請選擇其他落點。',true);
    if(liveUnits().some(u=>u.x===x&&u.y===y))return info(`(${x},${y}) 已有角色，請換空格。`,true);
    const ok=cardId&&game.debug.spawnCharacterCard(cardId,find('labOwner').value,x,y);
    if(!ok)return info('召喚失敗：檢查角色卡或地形條件。',true);
    const spawned=liveUnits().find(u=>u.x===x&&u.y===y);const card=allCards.find(c=>c.id===cardId);
    if(spawned&&card?.loadoutId)spawnLoadouts.set(String(spawned.id),card.loadoutId);
    refreshUnits();
    if(spawned){find('labUnits').value=spawned.id;syncUnitPosition();}
    requestAnimationFrame(refreshMotionChoices);
    info(`已生成 ${allCards.find(c=>c.id===cardId)?.name||cardId}｜${find('labOwner').selectedOptions[0].text} (${x},${y})`);
  };
  find('labMove').onclick=()=>{
    const [x,y]=coords('labMoveX','labMoveY'),id=find('labUnits').value;
    if(!valid(x,y))return info('移動座標超出 20 × 14 方格範圍。',true);
    clearPreview();
    if(!id)return info('尚未召喚任何角色。',true);
    if(regionAt(x,y)?.terrain==='WALL')return info('岩壁是不可通行地形，不能指定為站位。',true);
    const ok=game.debug.moveUnit(id,x,y);
    if(!ok)return info('移動失敗：目標已有單位或座標無效。',true);
    chooseCell(x,y);refreshUnits();info(`已將 ${id} 移到 (${x},${y})。`);
  };
  find('labSetWeather').onclick=()=>{
    const name=find('labWeather').value;
    info(game.debug.setWeather(name,8,{applyPulse:true})?`天氣已切換為 ${find('labWeather').selectedOptions[0].text}。`:'天氣切換失敗。',false);
  };
  find('labSetTime').onclick=()=>info(game.debug.setTimeOfDay(find('labDayNight').value)?'日夜已切換。':'日夜切換失敗。');
  find('labSetMoon').onclick=()=>info(game.debug.setMoonlight(find('labMoon').value)?'月光已切換。':'月光切換失敗。');
  find('labSetWind').onclick=()=>{
    const dir=find('labWind').value,n=Number(find('labWindStrength').value);
    if(!Number.isFinite(n)||n<0||n>8)return info('風力必須為 0–8。',true);
    const ok=game.debug.setWind(dir,dir==='CALM'?0:n);
    info(ok?'已透過原環境引擎更新風向／風力。':'風況切換失敗。',!ok);
  };
  find('labAdvance').onclick=()=>{
    const ok=game.debug.advanceEnvironmentTurns(1);
    info(ok?`已透過原 EnvironmentEngine 推進一個環境回合。`:'推進失敗。',!ok);
  };
  find('labReset').onclick=()=>{
    clearPreview();spawnLoadouts.clear();game.resetBattle();refreshUnits(false);info('已清空角色並重建固定方形測試場。');
  };
  find('labExit').onclick=()=>window.location.assign('./index.html');
  find('labHide').onclick=()=>setPanelVisible(false);
  toggle.onclick=()=>{setPanelVisible(true);refreshMotionChoices();};
  $('resetMap').onclick=()=>{clearPreview();spawnLoadouts.clear();game.resetBattle();refreshUnits(false);info('固定測試場已重置。');};
  // A free-spawn arena intentionally has no automatic defeat condition. Warn
  // instead of leaving players to mistake an empty controlled roster for a hang.
  let hadPlayerUnit=false,reportedPlayerWipe=false;
  window.addEventListener('cardtactics:state',()=>{
    refreshUnits();
    const playerAlive=liveUnits().some(unit=>unit.team==='P');
    if(playerAlive){hadPlayerUnit=true;reportedPlayerWipe=false;}
    else if(hadPlayerUnit&&!reportedPlayerWipe){
      reportedPlayerWipe=true;
      info('我方最後一名測試角色已陣亡（可能是流血／中毒等持續傷害）。BattleTest 不會自動結束：請召喚新的我方角色，或重設戰場。',true);
    }
  });
  refreshUnits(false);
  info(`測試場載入完成｜${LAB_WIDTH} × ${LAB_HEIGHT}｜角色卡 ${allCards.length} 張。可直接召喚並使用原戰棋選單測試。`);
}

if(new URL(location.href).searchParams.get("mode")!=="boss")start().catch(error=>{
  const message=`Battle Test 啟動失敗：${error?.message||String(error)}`;
  const boot=$('bootStatus');
  if(boot){boot.textContent=message;boot.style.color='#ff9b9b';}
  const visible=document.createElement('div');visible.setAttribute('role','alert');
  visible.style.cssText='position:fixed;z-index:9999;top:10px;left:10px;right:10px;padding:14px;background:#3d1820;color:#ffd6d6;border:1px solid #e17b89;border-radius:8px';
  visible.textContent=message;document.body.appendChild(visible);
  console.error(message,error);
});
