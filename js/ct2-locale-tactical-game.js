import {escortDeployments,createEscortState,boardEscortUnit} from "./campaign-escort.js";
import {createCampaignTutorial,campaignAdvance,campaignOpen,campaignBeat,campaignZones,campaignComplete,campaignView} from "./campaign-tutorial.js";
import {BossEncounter} from "./monster-database.js";
import {RESOURCE_PROFILES} from './resource-profile-database.js';
import {attackWeaponFor} from './equipment-database.js';
import {officialEngagementForecast} from './battle-engagement-forecast.js';
import {BattleRoundRuleEngine} from './battle-round-rule-engine.js';
import {BattlefieldFieldEngine} from './battlefield-field-engine.js';
import {NeutralActorEngine} from './neutral-actor-engine.js';
import {beginPlayerRoundSequence,tickRoundStatusEffects} from './battle-round-sequence.js';
import {createBattleEngagementPlayback} from './battle-engagement-playback.js';
import {AngelWingBarrierEngine} from './angel-wing-barrier-engine.js';
import { TILE_SIZE,ELEVATION_HEIGHT,UNIT_VISUAL_HEIGHT } from "./coordinate-system.js";
import { BattleCommandMenuUI, battleCommandEntries, battleSkillStep, battleSkillFolders, renderBattleSkillFlow, renderBattleSkillVariants, renderBattleSkillAim, battleAreaAimLabel, battleItemMenuEntries, enchantmentRecipientGroups as groupEnchantRecipients, enchantRecipientMark, enchantWeaponIcon, createEnchantmentRecipientMarker } from "./battle-command-menu-ui.js";
import { magicBarrierProtectsUnit,createBattleAreaFieldEngine,createBattleAreaFieldState } from "./battle-area-field-engine.js";
import {createBattlePerceptionEngine,createBattlePerceptionState} from "./battle-perception-engine.js";
(()=>{
  const ICON={PLAIN:"",MUD:"≋",FOREST:"🌲",HIGH_GROUND:"▲",WATER:"≈",WALL:"■"};
  const TEAM={PLAYER:"P",ENEMY:"E",NEUTRAL:"N"};
  const skillBar=document.getElementById("skillBar");
  const commandMenuUI=new BattleCommandMenuUI(skillBar);
  const PHASE={CARD:"CARD_PHASE",PLAYER:"PLAYER_TURN",ENEMY:"ENEMY_TURN",ENDED:"MATCH_ENDED"};

  let map,units,selected,mode,selectedSkill,selectedSkillVariant,logs,round,phase,matchResult,stage,stageState,environmentState,inspectedTile,cores=[];
  // Read-only player confirmation of the exact canonical fan-shot footprint.
  // This is not a second combat rule and cannot spend resources on preview.
  let pendingAreaAim=null,areaAimCache=null,areaAimConfirmButton=null;
  let pendingPositiveDispel=null;
  let logState=BattleLog.create(),cardState=null,enemyCardState=null,pendingCard=null,unitSerial=0;
  let enemyView={active:false,kind:null,message:"",cardId:null,unitId:null};
  let pendingEngagement=null;
  let engagementPlayback=null;
  let engagementFocusSerial=0;
  let supportSelection=new Map();
  let pendingCopySkill=null;
  let battleContext=null,enemyController=null,cardPhaseController=null,presentationController=null,objectiveController=null,environmentController=null,coreCaptureController=null,deathLifecycle=null,encounterRewards=null;
  let renderRevision=0;
  let debugEnvironmentSteps=0;
  let pendingEnemyAttack=null;
  let pendingBerserkResume=null;
  let pendingReactionType=null;
  let pendingCardReaction=null;
  let selectedGuardian=null;
  let selectedGuardInterception=null;
  let commandPanelCollapsed=false;
  const perceptionState=createBattlePerceptionState();
  // One canonical terrain-field owner for browser, Gemini and Worker.
  // Presentation consumes its fields; it never decides field mechanics.
  const areaFields=createBattleAreaFieldEngine({
    state:createBattleAreaFieldState(),map:()=>map,units:()=>units,round:()=>round,
    effect:()=>globalThis.EffectEngine,pushLog:(...args)=>pushLog(...args),
    handleDefeated:(...args)=>handleDefeated(...args),environmentState:()=>environmentState,resolveEnvironmentEvents:(...args)=>environmentController?.resolveEnvironmentEvents(...args)
  });
  const sanctuaries=areaFields.sanctuaries,smokeFields=areaFields.smokeFields;
  const {sanctuaryTiles,syncSmokeCover,activateSmoke,expireSmoke,
    sanctuaryProtects,activateSanctuary,activatePersistentArea,tickSanctuaries}=areaFields;

  // Gemini is opt-in, with a user-entered bearer token kept only in this page's
  // runtime memory. Never commit secrets into GitHub Pages, localStorage, or logs.
  const GEMINI_WORKER="https://card-tactics-gemini-ai.as315012.workers.dev";
  // Preparation can involve model discovery and long structured generation.
  // Keep a separate, shorter waiting budget for each tactical decision.
  // Client budgets exceed the Worker's own deadline to allow response delivery.
  const GEMINI_REQUEST_TIMEOUT_MS=Object.freeze({
    ENEMY_DECK:125000,
    ENEMY_MULLIGAN:85000,
    ENEMY_DECISION:70000
  });
  const geminiTimeoutFor=(endpoint,phase)=>
    endpoint==="/v1/prepare" ?
      (phase==="ENEMY_DECK" ? GEMINI_REQUEST_TIMEOUT_MS.ENEMY_DECK : GEMINI_REQUEST_TIMEOUT_MS.ENEMY_MULLIGAN) :
      GEMINI_REQUEST_TIMEOUT_MS.ENEMY_DECISION;
  let geminiSession=null,geminiSerial=0;
  const matchId=()=>"match_"+Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,"0")).join("");
  // The existing Gemini Worker accepts at most 48 KiB per request. The full
  // playable card pool can exceed that as new heroes and passives are added.
  // Keep EVERY legal card, skill and passive, plus their IDs, costs, stats and
  // combat fields. Only shrink optional natural-language descriptions when the
  // serialized ENEMY_DECK request actually needs it. No parallel card database.
  function compactGeminiDeckEnvelope(envelope,byteLimit){
    const encoder=new TextEncoder(),measure=body=>encoder.encode(body).length;
    const original=JSON.stringify(envelope);
    if(measure(original)<=byteLimit)return{body:original,bytes:measure(original),tier:0};
    if(envelope?.phase!=="ENEMY_DECK"||!Array.isArray(envelope.cards))
      return{body:null,bytes:measure(original),tier:-1};
    const tiers=[
      {mechanic:80,passiveDescription:100,passiveRules:180,tags:4},
      {mechanic:65,passiveDescription:80,passiveRules:130,tags:3},
      {mechanic:50,passiveDescription:60,passiveRules:100,tags:3},
      {mechanic:36,passiveDescription:44,passiveRules:70,tags:2},
      {mechanic:24,passiveDescription:30,passiveRules:42,tags:1},
      {mechanic:0,passiveDescription:0,passiveRules:0,tags:0}
    ];
    const short=(value,max)=>String(value??"").replace(/\s+/g," ").trim().slice(0,max);
    let lastBytes=measure(original);
    for(let i=0;i<tiers.length;i++){
      const tier=tiers[i];
      const cards=envelope.cards.map(card=>({
        ...card,
        ...(Array.isArray(card.skills)?{skills:card.skills.map(skill=>{
          const {mechanic,tags,...core}=skill;
          const note=tier.mechanic>0?short(mechanic,tier.mechanic):"";
          const keptTags=Array.isArray(tags)?tags.slice(0,tier.tags):[];
          return{...core,...(note?{mechanic:note}:{}),...(keptTags.length?{tags:keptTags}:{})};
        })}:{}),
        ...(Array.isArray(card.passives)?{passives:card.passives.map(passive=>{
          const {description,rules,...core}=passive;
          const note=tier.passiveDescription>0?short(description,tier.passiveDescription):"";
          const rule=tier.passiveRules>0?short(rules,tier.passiveRules):"";
          return{...core,...(note?{description:note}:{}),...(rule?{rules:rule}:{})};
        })}:{})
      }));
      const body=JSON.stringify({...envelope,cards}),bytes=measure(body);
      if(bytes<=byteLimit)return{body,bytes,tier:i+1};
      lastBytes=bytes;
    }
    // Never silently remove legal cards or skills to force a smaller payload.
    return{body:null,bytes:lastBytes,tier:-1};
  }
  async function geminiRequest(endpoint,payload){
    const session=geminiSession;
    if(!session?.token)return null;
    const requestSerial=++geminiSerial;
    session.lastError=null;
    const controller=new AbortController();
    const startedAt=performance.now();
    const timeoutMs=geminiTimeoutFor(endpoint,payload?.phase);
    const timeout=setTimeout(()=>controller.abort(),timeoutMs);
    session.inflight??=new Set();
    session.inflight.add(controller);
    try{
      const deckPrepare=endpoint==="/v1/prepare"&&payload?.phase==="ENEMY_DECK";
      // The historical Worker limit is 48 KiB; keep a 2 KiB safety margin.
      // If a deployed Worker uses a smaller cap, HTTP 413 triggers an immediate
      // stricter retry without reselecting cards or changing request identity.
      const budgets=deckPrepare?[46*1024,40*1024,28*1024]:[null];
      const envelope={...payload,battle_id:session.battleId,revision:requestSerial};
      for(let attempt=0;attempt<budgets.length;attempt++){
        const fitted=deckPrepare?compactGeminiDeckEnvelope(envelope,budgets[attempt]):
          {body:JSON.stringify(envelope),bytes:null,tier:0};
        if(!fitted.body)throw Error("GEMINI_DECK_PAYLOAD_TOO_LARGE");
        if(deckPrepare)globalThis.CardTacticsDiagnostics?.push?.("GEMINI_PREPARE_PAYLOAD",{
          cards:payload.cards.length,bytes:fitted.bytes,detailTier:fitted.tier,
          retry:attempt
        });
        const response=await fetch(`${GEMINI_WORKER}${endpoint}`,{
          method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.token}`},
          body:fitted.body,signal:controller.signal
        });
        if(deckPrepare&&response.status===413&&attempt+1<budgets.length)continue;
        if(response.status===413)throw Error("GEMINI_WORKER_PAYLOAD_LIMIT");
        let data=null;
        try{data=await response.json();}catch{throw Error(`HTTP_${response.status}_INVALID_JSON`);}
        if(geminiSession!==session)return null;
        if(!response.ok)throw Error(String(data?.error||`HTTP_${response.status}`));
        if(data?.battle_id!==session.battleId||data?.revision!==requestSerial)throw Error("RESPONSE_MISMATCH");
        return data;
      }
      throw Error("GEMINI_WORKER_PAYLOAD_LIMIT");
    }catch(error){
      if(session===geminiSession){
        session.lastError=error?.name==="AbortError"?"REQUEST_TIMEOUT":
          error instanceof TypeError?"NETWORK_OR_CORS_ERROR":String(error?.message||"NETWORK_ERROR").slice(0,100);
      }
      return null;
    }finally{
      clearTimeout(timeout);
      session.inflight?.delete(controller);
      globalThis.CardTacticsDiagnostics?.push?.("GEMINI_REQUEST_TIMING",{phase:payload?.phase,ms:Math.round(performance.now()-startedAt),timeoutMs,error:session.lastError});
    }
  }
  function recordGeminiResult(phase,result,legalActions=[]){
    const session=geminiSession;
    if(!session)return;
    session.stats??={requests:0,success:0,fallback:0,models:{}};
    session.stats.requests++;
    if(result){
      session.stats.success++;
      const model=result.model||"unknown";
      session.stats.models[model]=(session.stats.models[model]||0)+1;
      globalThis.CardTacticsDiagnostics?.push?.("GEMINI_DECISION",{
        phase,model,reason:result.reason||"",action_id:result.action_id||null,
        action_label:legalActions.find(a=>a.id===result.action_id)?.label||null,
        legal_options:legalActions.length
      });
    }else{
      session.stats.fallback++;
      globalThis.CardTacticsDiagnostics?.push?.("GEMINI_FALLBACK",{
        phase,error:session.lastError||"INVALID_OR_UNSUPPORTED_RESPONSE",legal_options:legalActions.length
      });
    }
  }
  async function geminiPlan(snapshot){
    if(!geminiSession?.enabled)return null;
    const result=await geminiRequest("/v1/prepare",{phase:"ENEMY_PLAN",snapshot});
    recordGeminiResult("ENEMY_PLAN",result);
    if(result?.plan){
      pushLog(`Gemini 整隊戰術｜${result.model||"auto"}｜${result.plan.strategy}｜${result.plan.reason||""}`,"SYSTEM");
      return result.plan;
    }
    if(geminiSession?.lastError)pushLog(`Gemini 整隊規劃失敗（${geminiSession.lastError}），繼續使用合法行動決策。`,"SYSTEM");
    return null;
  }
  async function geminiDecide({phase,legalActions,snapshot,roundNumber}){
    if(!geminiSession?.enabled||!legalActions?.length)return null;
    const result=await geminiRequest("/v1/decision",{
      turn:Math.max(0,Number(roundNumber||round||0)),phase,
      snapshot,legal_actions:legalActions.map(a=>({id:a.id,kind:a.kind,label:a.label}))
    });
    const valid=legalActions.some(a=>a.id===result?.action_id);
    recordGeminiResult(phase,valid?result:null,legalActions);
    if(!valid&&geminiSession){
      const message=geminiSession.lastError||"ILLEGAL_MODEL_ACTION";
      if(geminiSession.lastLoggedError!==message){
        geminiSession.lastLoggedError=message;
        pushLog(`Gemini 決策未成功（${message}），本次改用原本 AI。`,"SYSTEM");
      }
    }
    return valid?result.action_id:null;
  }
  async function geminiMulligan(state){
    if(!geminiSession?.enabled)return null;
    const hand=(state?.zones?.hand||[]).map((id,index)=>({id,index,name:CardDatabase.get(id)?.name||id,cost:CardDatabase.get(id)?.cost||0}));
    const result=await geminiRequest("/v1/prepare",{phase:"ENEMY_MULLIGAN",hand,starting_crystals:state.startingCrystals});
    return Array.isArray(result?.indices)?result.indices:null;
  }
  function geminiPreparationScreen(){
    return new Promise(resolve=>{
      const cover=document.createElement("div");
      cover.style.cssText="position:fixed;inset:0;z-index:99999;background:rgba(6,12,24,.94);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;color:#fff;font:16px system-ui,sans-serif;overflow-y:auto";
      const panel=document.createElement("section");
      panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label","Gemini 對戰敵方選牌整備");
      panel.style.cssText="max-width:420px;width:100%;max-height:calc(100dvh - 24px);overflow-y:auto;background:#18233a;border:1px solid #465474;border-radius:16px;padding:20px;box-sizing:border-box;display:grid;gap:12px";
      const title=document.createElement("h2");title.textContent="Gemini 對戰｜敵方選牌整備";title.style.cssText="margin:0;font-size:20px";
      const help=document.createElement("p");help.textContent="輸入 Cloudflare 的 GAME_ACCESS_TOKEN，並非 Google API Key。密碼只保留在這場對戰的瀏覽器記憶體中。";help.style.cssText="font-size:14px;line-height:1.5;margin:0";
      const key=document.createElement("input");key.type="password";key.placeholder="GAME_ACCESS_TOKEN";key.autocomplete="off";key.autocapitalize="off";key.spellcheck=false;
      key.setAttribute("aria-label","Cloudflare GAME_ACCESS_TOKEN");
      key.style.cssText="width:100%;padding:12px;border-radius:8px;box-sizing:border-box;font-size:16px;min-height:48px";
      const status=document.createElement("p");status.textContent="準備就緒。點下方按鈕後，這裡會顯示連線狀態。";
      status.setAttribute("role","status");status.setAttribute("aria-live","polite");
      status.style.cssText="font-size:14px;line-height:1.5;color:#e2e8f0;margin:0;min-height:42px;padding:10px;border-radius:8px;background:#27364e;overflow-wrap:anywhere";
      const start=document.createElement("button");start.type="button";start.textContent="讓 Gemini 整備並開戰";
      start.style.cssText="padding:13px;border-radius:8px;background:#517df7;color:white;border:0;font-size:16px;min-height:48px;touch-action:manipulation;cursor:pointer";
      const offline=document.createElement("button");offline.type="button";offline.textContent="改玩原本電腦 AI";
      offline.style.cssText="padding:10px;border:1px solid #8997b1;border-radius:8px;background:transparent;color:white;min-height:44px;touch-action:manipulation";
      let completed=false;
      const setStatus=(message,error=false)=>{status.textContent=message;status.style.color=error?"#fecaca":"#e2e8f0";};
      const close=()=>{completed=true;key.value="";cover.remove();};
      const errorDescription=code=>({
        NOT_FOUND:"Cloudflare Worker 尚未更新至支援選牌的版本。請先更新後端 worker.mjs，並確認自動部署成功。",
        METHOD_NOT_ALLOWED:"Worker 的選牌 API 不接受此請求，請確認後端版本。",
        UNAUTHORIZED:"通行密碼與 Cloudflare 的 GAME_ACCESS_TOKEN 不一致。請重新輸入；不是 Google API Key。",
        SERVER_NOT_CONFIGURED:"Cloudflare 缺少 GEMINI_API_KEY 或 GAME_ACCESS_TOKEN Secret。",
        ORIGIN_DENIED:"Cloudflare 的 ALLOWED_ORIGIN 與遊戲網域不一致。",
        RATE_LIMITER_NOT_CONFIGURED:"Cloudflare 未建立 AI_RATE_LIMITER 限流綁定，請核對 wrangler.toml 與部署設定。",
        REQUEST_LIMIT:"Cloudflare 限流已達上限，請稍後再試。",
        MODEL_QUOTA:"Google Gemini API 已超過目前配額，請確認 AI Studio 的使用額度。",
        GEMINI_DECK_PAYLOAD_TOO_LARGE:"Gemini 卡池資料量超過安全傳輸上限；已保留完整卡池，請同步調整 Gemini Worker 的請求上限。",
        GEMINI_WORKER_PAYLOAD_LIMIT:"Gemini Worker 拒絕過大的整備資料（HTTP 413），已自動精簡重試；請檢查 Worker 的接收上限。",
        MODEL_UNAVAILABLE:"Google Gemini API 呼叫失敗，請檢查模型可用性與 Cloudflare 的 Worker 日誌。",
        INVALID_MODEL_RESPONSE:"Gemini 沒有回傳有效資料，可以再試一次。",
        INVALID_DECK:"Gemini 回傳的牌組不合法，可以再試一次。",
        DUPLICATE_HERO:"Gemini 的牌組包含重複英雄，可以再試一次。",
        INVALID_DECISION_REQUEST:"遊戲與 Worker 的整備請求格式不一致，請確認兩端都已更新。",
        REQUEST_TIMEOUT:"這次請求已超過等待上限，可能是 Google 生成過慢；請查看 Cloudflare Worker 日誌。可再次整備，不需要換密碼。",
        MODEL_TIMEOUT:"Google 模型生成逾時（Worker 已停止重試）。可以重新整備。",
        MODEL_DISCOVERY_TIMEOUT:"Google 模型清單查詢逾時。可以重新整備。",
        REQUEST_BUDGET_EXCEEDED:"Worker 已用完本次請求的總等待時間。可以重新整備。",
        NETWORK_OR_CORS_ERROR:"無法連線到 Cloudflare，或跨來源授權被阻擋。請確認網路與 Worker 的 ALLOWED_ORIGIN。",
        RESPONSE_MISMATCH:"Worker 回傳的對戰識別資料不一致，已拒絕套用這次結果。"
      })[code]||`後端回覆錯誤：${code||"沒有取得合法牌組"}。請查看 Cloudflare Worker 日誌。`;
      offline.onclick=()=>{
        if(completed)return;
        for(const pending of geminiSession?.inflight||[])pending.abort();
        geminiSession=null;
        if(window.CardTacticsBattleSetup)delete window.CardTacticsBattleSetup.enemyDeck;
        close();resolve("offline");
      };
      start.onclick=async()=>{
        if(completed||start.disabled)return;
        // Cloudflare authenticates against the *exact* configured Secret.
        // No minimum length is enforced by the Worker; reject only an empty input.
        const token=key.value;
        if(token.length===0){setStatus("請輸入你在 Cloudflare 設定的 GAME_ACCESS_TOKEN。",true);return;}
        // Make the status visible immediately on a phone; keyboard dismissal
        // must not wait for the network, which may take several seconds.
        key.blur();start.disabled=true;start.textContent="Gemini 整備中…";
        setStatus("已收到指令。首次整備可能需要較長時間，請看這裡的連線結果。");
        const startedAt=Date.now();
        const progressTimer=setInterval(()=>{
          if(completed)return;
          const seconds=Math.floor((Date.now()-startedAt)/1000);
          setStatus(`Gemini 正在選擇 20 張牌｜已等待 ${seconds} 秒（最長約 2 分鐘）。`);
        },1000);
        try{
          const battleId=matchId();
          const session={token,battleId,enabled:true,lastError:null};
          geminiSession=session;
          // One authoritative card/loadout/skill database. Only actually playable
          // enemy card categories enter the model's pool; no fabricated powers.
          const allowed=DeckEngine.opponentCardPool().map(card=>DeckEngine.opponentCardProfile(card));
          if(!allowed.length)throw Error("合法卡池為空，請檢查卡牌資料庫。");
          const stage=StageDatabase.get(window.CardTacticsBattleSetup?.stageId||"versus_core_battle");
          const rules=stage?.enemyCardRules||stage?.cardRules||{};
          const reply=await geminiRequest("/v1/prepare",{phase:"ENEMY_DECK",cards:allowed,
            stage:stage?.id||"versus_core_battle",
            rules:{deck_size:DeckEngine.BATTLE_DECK_SIZE,starting_crystals:rules.startingCrystals,
              max_crystals:rules.maxCrystals,crystal_growth:rules.crystalGrowth,
              hand_size:rules.handSize},
            objective:"CORE_CAPTURE: 3 neutral capture points and opposing Core"});
          if(completed)return;
          if(!reply){setStatus(`整備失敗：${errorDescription(session.lastError)}`,true);return;}
          const selected=reply.deck;
          const valid=DeckEngine.validate(Array.isArray(selected)?selected:[]);
          if(!valid.valid||!selected.every(id=>allowed.some(card=>card.id===id))){
            setStatus("Gemini 傳回的 20 張牌組不符合 DeckEngine 的合法規則，已阻止開戰。",true);return;
          }
          window.CardTacticsBattleSetup??={};window.CardTacticsBattleSetup.enemyDeck=[...valid.deck];
          setStatus("Gemini 已完成敵方 20 張選牌，正在建立戰場。");
          close();resolve("gemini");
        }catch(error){
          if(!completed)setStatus(`整備發生程式錯誤：${String(error?.message||error).slice(0,160)}`,true);
        }finally{
          clearInterval(progressTimer);
          if(!completed){geminiSession=null;start.disabled=false;start.textContent="重新讓 Gemini 整備並開戰";}
        }
      };
      panel.append(title,help,key,status,start,offline);
      cover.append(panel);document.body.append(cover);
    });
  }

  function currentWorld(){return{map,units,stage,stageState,environmentState,cores};}
  function realWorld(){return perceptionState.session?.real||currentWorld();}
  function presentationWorld(){return perceptionState.session?.active&&perceptionState.session.team===TEAM.ENEMY?perceptionState.session.real:currentWorld();}
  // UI-only read cache. Every ordinary render invalidates it; confirmation
  // still consults the live canonical controller, never the cached legality.
  function areaAimData(actor=selected,skill=selectedSkill){
    if(!areaAimCache||areaAimCache.revision!==renderRevision||areaAimCache.actor!==actor||areaAimCache.skill!==skill){
      const legalTiles=mapTargetTiles(actor,skill),byKey=new Map(legalTiles.map(t=>[`${t.x},${t.y}`,t])),footprints=new Map();
      areaAimCache={revision:renderRevision,actor,skill,legalTiles,byKey,footprint(t){
        if(!t)return[];const key=`${t.x},${t.y}`;
        if(!byKey.has(key))return[];
        if(!footprints.has(key))footprints.set(key,actionController.aimedAreaTiles(actor,skill,byKey.get(key),{legalTiles}));
        return footprints.get(key);
      }};
    }return areaAimCache;
  }
  function presentationState(){const w=presentationWorld();return{...w,round,phase,mode,selected:w===perceptionState.session?.real?null:selected,selectedSkill:w===perceptionState.session?.real?null:selectedSkill,inspectedTile,pendingCard,enemyCardState,smokeFields,fieldState:areaFields.state,cardReactionTiles:pendingCardReaction?.options.find(o=>o.cardId===pendingCardReaction.selectedCardId)?.tiles||[],cardReactionImpact:pendingCardReaction?.impact||[],areaAimActive:phase===PHASE.PLAYER&&mode==="map-target"&&!!selected&&!selected.acted&&TacticalEngine.isAreaAimSkill(selectedSkill),aimCenter:phase===PHASE.PLAYER&&mode==="map-target"&&selected&&!selected.acted&&TacticalEngine.isAreaAimSkill(selectedSkill)&&pendingAreaAim?{x:pendingAreaAim.x,y:pendingAreaAim.y}:null,aimLegalTiles:phase===PHASE.PLAYER&&mode==="map-target"&&selected&&!selected.acted&&TacticalEngine.isAreaAimSkill(selectedSkill)?areaAimData().legalTiles:null,aimPreview:phase===PHASE.PLAYER&&selected&&mode==="self-area-confirm"?actionController.previewSkillArea(selected,selectedSkill)?.tiles||[]:phase===PHASE.PLAYER&&mode==="map-target"&&selected&&pendingAreaAim&&TacticalEngine.isAreaAimSkill(selectedSkill)?areaAimData().footprint(pendingAreaAim):[],renderRevision};}
  function presentationUnitAt(x,y){return presentationWorld().units.find(u=>u.alive&&u.x===x&&u.y===y)||null;}
  function presentationCoreAt(x,y){return presentationWorld().cores.find(core=>core.x===x&&core.y===y)||null;}
  function checkMatchEnd(options){return perceptionState.session?.active?false:objectiveController.checkMatchEnd(options);}
  // A single shared gameplay owner runs perception in browser, Gemini and PvP.
  // This UI only supplies the original live-world handles and inventory hooks.
  const perception=createBattlePerceptionEngine({
    state:perceptionState,world:()=>currentWorld(),
    replaceWorld:next=>{({map,units,stage,stageState,environmentState,cores}=next);},
    tactical:TacticalEngine,
    itemDatabase:()=>globalThis.ItemDatabase,
    groundItems:()=>globalThis.ItemInventoryEngine?.battleGroundItems?.()||[],
    cardStates:()=>[cardState,enemyCardState],
    restoreGroundItems:items=>globalThis.ItemInventoryEngine?.restoreBattleGroundItems?.(items),
    onSwitch:()=>{UnitRuntimeEngine.syncLiveRoster(units);clearSelection();clearEnemyReaction();},
    onRestore:()=>{UnitRuntimeEngine.syncLiveRoster(units);
      UnitRuntimeEngine.reconcileCompanions(units);clearSelection();clearEnemyReaction();}
  });
  function commitHallucinationSkillExpense(unit,spent){return perception.charge(unit,spent);}
  function perceptionEvidence(kind,team,extra={}){
    const diag=globalThis.CardTacticsDiagnostics;if(!diag?.isEnabled?.())return;
    try{
      const session=perceptionState.session,real=session?.real||currentWorld();
      const compact=u=>({id:u.id,characterId:u.character?.id,team:u.team,x:u.x,y:u.y,z:u.z,alive:u.alive,occupiesTile:u.occupiesTile!==false,verticalMode:u.verticalState?.mode??null});
      const differences=session?units.filter(u=>{const original=real.units.find(r=>r.id===u.mirrorOfUnitId);return u.hallucination||!original||u.x!==original.x||u.y!==original.y||u.z!==original.z||u.alive!==original.alive||u.occupiesTile!==original.occupiesTile||u.verticalState?.mode!==original.verticalState?.mode;}).slice(0,24).map(u=>({mirror:compact(u),real:real.units.find(r=>r.id===u.mirrorOfUnitId)?compact(real.units.find(r=>r.id===u.mirrorOfUnitId)):null})):[];
      diag.recordPerception?.({kind,team,round,phase,active:!!session,realCount:real.units.length,liveCount:units.length,differences,fieldCounts:{sanctuaries:areaFields.state.sanctuaries?.length??0,smoke:areaFields.state.smokeFields?.length??0,persistent:areaFields.state.persistentAreas?.length??0},...extra});
    }catch(_){/* diagnostic must never interrupt a turn */}
  }
  function scheduleTurnSimulation(args){const result=perception.schedule(args);if(result)perceptionEvidence("SCHEDULE",args.targetTeam,{sourceId:args.source?.id,skillId:args.skill?.id});return result;}
  function beginHallucinationTurn(team){const result=perception.begin(team);if(result)perceptionEvidence("BEGIN",team);return result;}
  function endHallucinationTurn(team){const active=perception.activeFor(team);if(active)perceptionEvidence("BEFORE_RESTORE",team);const result=perception.end(team);if(result)perceptionEvidence("RESTORED",team);return result;}
  function hallucinationActiveFor(team){return perception.activeFor(team);}

  function pushLog(text,type="SYSTEM",scope=null){
    const message=String(text),diag=globalThis.CardTacticsDiagnostics;
    if(diag?.isEnabled?.())try{diag.recordBattleLog?.({type,text:message,round,phase,perception:perceptionState.session?.team??null,unitIds:(scope?.units||[]).map(u=>u?.id??null),scope:scope?.public?"PUBLIC":scope?.viewerTeam?"SEAT":scope?"OBSERVED":"UNCLASSIFIED"});}catch(_){}
    // An enemy's simulated turn is never a player-observable battle event.
    if(perceptionState.session?.active&&perceptionState.session.team!==TEAM.PLAYER)return;
    if(!BattleLog.mayPublish(currentWorld(),TEAM.PLAYER,scope))return;
    logs.push(message);if(logs.length>240)logs.splice(0,logs.length-240);BattleLog.add(logState,type,message);window.dispatchEvent(new CustomEvent("cardtactics:log",{detail:{type,text:message}}));
  }
  function logPostEffect(entry){const {source,target,effect,result}=entry;if(!result)return;const scoped=(message,type)=>pushLog(message,type,{units:[source,target]});if(!result.applied){scoped(`${target.character.name}｜${effect.type} 未生效${result.reason?`（${result.reason}）`:""}。`,"DETAIL");return;}const moved=result.steps?.length||0;if(moved>0)EffectEngine.interruptChannel(target,"FORCED_MOVE");const visitCollisions=(r,mover=target)=>{for(const collision of r?.collisions||[]){environmentController.resolveCollisionRuntime(collision,{mover,source});if(collision.chain&&collision.surface?.unit)visitCollisions(collision.chain,collision.surface.unit);}};visitCollisions(result);scoped(`${source.character.name} → ${target.character.name}：${effect.type==="PULL"?"拉近":"擊退"} ${moved} 格。`,"BATTLE");if(result.falls?.length){const drops=result.falls.map(f=>`Z${f.from}→H${f.to}`).join("、");scoped(`${target.character.name} 墜落 ${drops}｜墜落傷害 ${result.fallDamage}｜HP ${target.hp}。`,"BATTLE");}else scoped(`${target.character.name} 強制位移完成｜無墜落傷害。`,"DETAIL");if(result.applied&&target.alive)enterTile(target);}
  function handleDefeated(unit,source,skillOrEffect){
    if(unit&&stageState?.palaceFinale?.boss===unit){unit.hp=unit.campaignHpFloor;unit.alive=true;return {scriptProtected:true};}
    if(unit?.hallucination){unit.hp=0;unit.alive=false;
      globalThis.BattlefieldFieldEngine?.pruneManaWells?.(map,units);
      return{hallucination:true};}
    if(perceptionState.session?.active&&unit?.mirrorOfUnitId){
      unit.hp=0;unit.alive=false;
      // No deferred real-world death: the original actor was never hit.
      globalThis.BattlefieldFieldEngine?.pruneManaWells?.(map,units);
      return{perceptionDefeat:true};
    }
    const result=deathLifecycle.finalize(unit,source,skillOrEffect);
    globalThis.BattlefieldFieldEngine?.pruneManaWells?.(map,units);
    return result;
  }
  function resolveCollisionRuntime(...args){return environmentController.resolveCollisionRuntime(...args);}
  function applyForcedMovement(...args){return environmentController.applyForcedMovement(...args);}
  function traverseUnitPath(...args){
    const unit=args[0],before=unit?{x:unit.x,y:unit.y}:null;
    const path=args[1]||[],beforeTile=before&&TacticalEngine.tile(map,before.x,before.y);
    const duality=globalThis.BattlefieldFieldEngine;
    duality?.beginMove(unit);
    let result={completed:true};
    for(const step of path){
      if(unit)unit._fieldEntryFrom={x:unit.x,y:unit.y};
      result=environmentController.traverseUnitPath(unit,[step],args[2]);
      if(unit?._fieldMoveInterrupted){
        result={completed:false,reason:"SPACE_DISTORTION"};break;
      }
      if(!result?.completed||!unit?.alive)break;
    }
    duality?.endMove(unit);
    if(unit&&before&&(unit.x!==before.x||unit.y!==before.y)){
      EffectEngine.interruptChannel(unit,"MOVE");syncSmokeCover(unit);
      const shield=globalThis.ColinShieldMobilityEngine;
      if(shield?.hasShield(unit)){
        let previous=beforeTile;
        const modes=path.map(step=>{
          const m=shield.modeAt(unit,step,previous);previous=step;return m;
        });
        const mode=shield.modeAt(unit,TacticalEngine.tile(map,unit.x,unit.y),
          path.length>1?path.at(-2):beforeTile);
        unit.shieldMobilityMode=mode;
        unit._shieldMoveKind=modes.some(m=>m==="SNOW_SLED")?"SNOW_SLED":null;
      }
      shield?.syncPassenger(units,unit,{movement:true});
      // The shared environment traversal has already published the traveled
      // waypoints, including shield transit. No second WALK from the wrapper.
      if(result?.completed)delete unit._shieldMoveKind;
    }
    return result;
  }
  function damageUnitFlat(unit,damage,sourceName,defeatCredit=null,{damageType="PHYSICAL"}={}){if(!unit?.alive)return;const dealt=EffectEngine.applyDamage(unit,Math.max(0,Number(damage||0)),{kind:"EXTERNAL",damageType,...(damageType==="FIRE"?{map,environmentState}:{})}).hpLoss;pushLog(`${sourceName} → ${unit.character.name}｜${dealt} 傷害｜HP ${unit.hp}。`,"BATTLE");if(unit.hp<=0&&unit.alive){unit.alive=false;handleDefeated(unit,defeatCredit?.unit??null,DeathLifecycleEngine.creditedCause(defeatCredit?.cause??{type:"CARD_SPELL",name:sourceName},defeatCredit));}}
  function createMap(){return MapDatabase.createMap(stage.mapId);}
  function grantInitialGeneratedCards(){if(!cardState?.zones?.hand||!globalThis.CardPhaseEngine?.grantGeneratedCards)return[];const granted=[];for(const unit of units||[]){if(!unit?.alive||unit.team!==TEAM.PLAYER)continue;const ids=unit.character?.generatedCardsOnDeploy||[];if(ids.length)granted.push(...CardPhaseEngine.grantGeneratedCards(cardState,ids,unit.id));}return granted;}
  function createUnit(id,team,characterId,x,y){return UnitRuntimeEngine.create({id,team,characterId,x,y,map});}

  let tutorial=null,tutorialSerial=0;
  const tutorialCardLocked=()=>!!tutorial&&tutorial.step!=="travel";
  function tutorialDialogue(){
    const beat=campaignBeat(tutorial,stage);
    stageEvent({type:"TUTORIAL_DIALOGUE",beat:beat.story});
  }
  function prepareTutorialRangedArrival(beat){
    const {characterId,skillId,enemyCells}=beat.rangedArrival;
    const card=CardDatabase.get(beat.cards[0]);
    const character=LoadoutDatabase.resolveCharacter(card.characterId,card.loadoutId);
    const enemyCharacter=LoadoutDatabase.resolveCharacter(characterId);
    const point=stage.deploymentPoints.find(p=>p.id===beat.point);
    const skill=SkillDatabase.get(skillId);
    // Evaluate the authored ambush squares against the live board. The same
    // visibility and target checks used by combat filter the deployment overlay.
    const probe=(id,team,ch,x,y)=>({id,team,character:ch,x,y,z:TacticalEngine.elevation(TacticalEngine.tile(map,x,y)),alive:true,effects:[],moved:true});
    for(const {x,y} of enemyCells){
      const target=probe("tutorial-target",TEAM.ENEMY,enemyCharacter,x,y);
      if(!TacticalEngine.canOccupyFootprint(map,units,target,x,y))continue;
      const area=point.area.filter(p=>{
        if(p.x===x&&p.y===y)return false;
        if(!DeploymentEngine.canDeploy({stage:{deploymentPoints:[{...point,owner:"PLAYER"}]},map,units,owner:"PLAYER",...p}))return false;
        const actor=probe("tutorial-support",TEAM.PLAYER,character,p.x,p.y);
        return TacticalEngine.canTarget(map,actor,target,skill,environmentState)&&
          TacticalEngine.teamCanSee(map,[...units,actor],TEAM.PLAYER,target,environmentState);
      });
      if(!area.length)continue;
      const enemy=spawnFromScript({characterId,team:"ENEMY",x,y});
      if(!enemy)continue;
      point.area=area;tutorial.rangedTarget=enemy;
      return true;
    }
    return false;
  }
  function startTutorialNode(nodeId){
    const next=stage.tutorial[tutorial.node+1];
    if(next?.id!==nodeId||tutorial.step!=="travel")return false;
    const beat=next.beats[0];
    if(beat.rangedArrival&&!prepareTutorialRangedArrival(beat))return false;
    if(beat.escort&&escortDeployments(stage.escort,map,units).length<stage.escort.count)return false;
    if(!campaignOpen(tutorial,stage,nodeId))return false;
    tutorialDialogue();return true;
  }
  function finaleScene(spec,kind){
    const f=stageState.palaceFinale;
    f.step=kind;
    clearSelection();
    tutorial.step="dialogue";tutorial.key++;tutorial.lines=[];tutorial.line=0;
    stageEvent({type:"TUTORIAL_DIALOGUE",beat:spec[kind]});
  }
  function tickPalaceFinale(){
    const spec=stage?.finale;
    if(!spec||!tutorial||matchResult||phase!==PHASE.PLAYER||tutorial.step!=="travel"||
       tutorial.node!==stage.tutorial.length-1||engagementPlayback?.isActive()||
       pendingEngagement||pendingEnemyAttack||actionController.pendingMove())return;
    const hero=units.find(u=>u.alive&&u.team===TEAM.PLAYER&&u.character?.id===spec.heroId);
    if(!hero)return;
    const active=stageState.palaceFinale;
    if(active?.step==="fight"){
      if(active.boss.hp<=active.boss.campaignHpFloor)finaleScene(spec,"retreat");
      return;
    }
    if(active||!stage.objectiveAreas[spec.arrivalArea].some(p=>p.x===hero.x&&p.y===hero.y))return;
    for(const cell of spec.spawnCells){
      const boss=spawnFromScript({...cell,team:"ENEMY",characterId:spec.bossId});
      if(!boss)continue;
      boss.campaignHpFloor=Math.ceil(boss.hp*spec.threshold);
      stageState.palaceFinale={boss,step:null};
      finaleScene(spec,"intro");
      break;
    }
  }
  function tutorialGuide(){
    if(matchResult)return null;
    const f=stageState?.palaceFinale;
    if(f){
      const inScene=f.step==="intro"||f.step==="retreat";
      return {id:"palace_finale",number:stage.tutorial.length,total:stage.tutorial.length,
        key:`${tutorial.serial}:${tutorial.key}`,title:f.step==="retreat"?"側門・斷後":"側門・禁衛長",step:inScene?"dialogue":"support",
        dialogue:inScene?tutorial.lines[tutorial.line]??null:null,lastLine:tutorial.line>=tutorial.lines.length-1,
        confirmLabel:f.step==="intro"?"迎戰":"撤離皇宮",
        hint:`將禁衛長打到 ${Math.round(stage.finale.threshold*100)}%：${f.boss.hp} / ${f.boss.character.combat.hp} HP，目標 ${f.boss.campaignHpFloor}。`,
        focus:[{x:f.boss.x,y:f.boss.y}],lookLabel:"看禁衛長"};
    }
    const guide=campaignView(tutorial,stage,cardState,pendingCard);
    const actor=tutorial?.rangedAlly,target=tutorial?.rangedTarget;
    if(!guide||!actor?.alive||actor.acted||actor.waited||!target?.alive||phase!==PHASE.PLAYER)return guide;
    const lesson=campaignBeat(tutorial,stage)?.rangedArrival;
    const skill=UnitRuntimeEngine.skillForUnit(actor,SkillDatabase.get(lesson.skillId));
    if(!actionController.targetableEntities(actor,skill).includes(target))return guide;
    return {...guide,step:"support",key:guide.key+":support",hint:lesson.shot,focus:[actor,target].map(({x,y})=>({x,y}))};
  }
  function tutorialCheckArrival(){
    if(!tutorial||phase!==PHASE.PLAYER||matchResult||engagementPlayback?.isActive()||
       pendingEnemyAttack||pendingEngagement||!["idle","command","inspect"].includes(mode))return false;
    const next=campaignAdvance(tutorial,stage,units,{player:TEAM.PLAYER,pendingMove:actionController.pendingMove()});
    return !!next&&startTutorialNode(next.id);
  }
  function tutorialNextLine(){
    if(tutorial?.step!=="dialogue")return false;
    if(++tutorial.line<tutorial.lines.length){render();return true;}
    const finale=stageState?.palaceFinale;
    if(finale?.step==="intro"){finale.step="fight";tutorial.step="travel";tutorial.key++;render();return true;}
    if(finale?.step==="retreat"){objectiveController.finishMatch("VICTORY","PALACE_REARGUARD");render();return true;}
    const beat=campaignBeat(tutorial,stage);
    tutorial.step="deploy";tutorial.key++;
    campaignZones(tutorial,stage);
    // Scripted copies enter the hand (not the generated-card de-duplication
    // path), and are spent through the ordinary card commit.
    const first=cardState.turnsStarted===0;
    if(first){
      cardState.zones.deck.push(...beat.cards);
      cardPhaseController.begin({initial:true});
    }else{
      cardState.zones.hand.push(...beat.cards);
      if(phase!==PHASE.CARD){clearSelection();phase=PHASE.CARD;cardState.active=true;}
      render();
    }
    pushLog(`手牌加入：${beat.cards.map(id=>CardDatabase.get(id).name).join("、")}。`,"SYSTEM");
    return true;
  }
  function tutorialFinishDeployment(){
    const result=campaignComplete(tutorial,stage);
    if(result==="dialogue"){tutorialDialogue();render();return true;}
    if(result!=="travel")return false;
    if(tutorial.node===stage.tutorial.length-1){
      cardState.zones.deck.push(...stage.reserveAfterTutorial);
      if(stage.escort){
        const spec=stage.escort;
        const cells=escortDeployments(spec,map,units);
        const roster=cells.map(({x,y},index)=>{
          const id=index===0&&spec.captiveHeroId?spec.captiveHeroId:spec.characterId;
          const unit=spawnFromScript({characterId:id,team:"PLAYER",x,y});
          if(unit&&id===spec.captiveHeroId){unit.canAttack=false;unit.canCapture=false;}
          return unit;
        }).filter(Boolean);
        stageState.escort=createEscortState(spec,roster,round);
        if(!stageState.escort)throw new Error("西渠救援：無法建立完整的俘虜名單。");
        pushLog(`水閘將在第 ${stageState.escort.deadline} 回合結束後關閉。`,"SYSTEM");
      }
    }
    return cardPhaseController.end({automatic:true});
  }
  function tutorialSkipDeployment(){
    if(tutorial?.step!=="deploy"||!campaignBeat(tutorial,stage)?.optional)return false;
    pendingCard=null;
    return tutorialFinishDeployment();
  }
  function onEscortMoveCommitted(unit){
    const escort=stageState?.escort;if(!escort)return;
    if(!boardEscortUnit(escort,unit,stage.objectiveAreas[stage.escort.areaId],round))return;
    units.splice(units.indexOf(unit),1);
    UnitRuntimeEngine.syncLiveRoster(units,map);
    pushLog(`一名俘虜通過水閘。已撤離 ${escort.rescued.size}/${escort.required}。`,"SYSTEM");
  }
  function onTutorialDeployment(unit){
    if(tutorial?.step!=="deploy")return false;
    const beat=campaignBeat(tutorial,stage);
    if(!beat.cards.includes(unit.cardId))return false;
    if(beat.facing)TacticalEngine.setFacing(unit,beat.facing);
    if(beat.rangedArrival&&tutorial.rangedTarget?.alive){
      const target=tutorial.rangedTarget,skill=UnitRuntimeEngine.skillForUnit(unit,SkillDatabase.get(beat.rangedArrival.skillId));
      if(actionController.targetableEntities(unit,skill).includes(target)){
        // Campaign-only arrival: normal movement stays spent. The bow shot
        // still uses the ordinary combat action, resources, hit and reaction.
        unit.acted=false;unit.waited=false;tutorial.rangedAlly=unit;
        TacticalEngine.faceToward(unit,target);
      }
    }
    if(cardState.zones.hand.some(id=>beat.cards.includes(id)))return false;
    return tutorialFinishDeployment();
  }
  function resetBattle(){
    finishCardReaction(null);
    engagementPlayback?.cancel();
    skillBar.style.removeProperty("display");
    debugEnvironmentSteps=0;
    areaFields.reset();
    enemyController?.reset?.();actionController?.reset?.();perceptionState.session=null;perception.reset();
    pendingBerserkResume=null;
    globalThis.ItemInventoryEngine?.beginBattle?.(window.CardTacticsBattleSetup?.itemLoadouts||{});
    const requestedStageId=window.CardTacticsBattleSetup?.stageId||"prototype_battle";
    const setup=BattleSetupEngine.create({stageId:requestedStageId,battleSetup:window.CardTacticsBattleSetup,TEAM});
    ({stage,map,stageState,cores,environmentState,units,cardState,enemyCardState,unitSerial}=setup);
    tutorial=createCampaignTutorial(stage);
    if(tutorial)tutorial.serial=++tutorialSerial;
    enchantIdentityById.clear();enchantIdentityCounters.clear();releaseEnchantmentMarkers();
    EffectEngine.syncConditionalPassives(units,environmentState,{map});
    logState=BattleLog.create();deathLifecycle?.reset?.();selected=null;inspectedTile=null;selectedSkill=null;selectedSkillVariant=null;pendingAreaAim=null;pendingEngagement=null;supportSelection=new Map();pendingEnemyAttack=null;pendingReactionType=null;selectedGuardian=null;selectedGuardInterception=null;mode="idle";logs=[];grantInitialGeneratedCards();UnitRuntimeEngine.reconcileCompanions(units);round=1;phase=PHASE.CARD;matchResult=null;globalThis.BattlefieldFieldEngine?.spawnWells?.(map,units,round,Math.random);stageEvent({type:"ROUND_START",round,team:"PLAYER"});if(tutorial){pendingCard=null;startTutorialNode(stage.tutorial[0].id);render();}else cardPhaseController.begin({initial:true});
    const usageMode=requestedStageId!=="versus_core_battle"?"SOLO_CAMPAIGN":
      window.CardTacticsBattleSetup?.scenario?.mode==="PVPVE"?"SOLO_VOLCANO":
      geminiSession?.enabled?"SOLO_GEMINI":"SOLO_AI";
    window.dispatchEvent(new CustomEvent("cardtactics:solo-start",{detail:{mode:usageMode}}));
  }
  function unitAt(x,y){return TacticalEngine.occupantAt(units,x,y);}
  function shieldBoardOrDismount(unit,{passenger=null,tile=null}={}){
    const shield=globalThis.ColinShieldMobilityEngine;
    if(!shield||!unit?.alive||unit.acted||unit.waited||unit.team!==TEAM.PLAYER)return false;
    const accepted=passenger?shield.board(map,units,unit,passenger):
      tile?shield.dismount(map,units,unit,tile.x,tile.y):false;
    if(!accepted)return false;
    const occupant=passenger||units.find(u=>u.id!==unit.id&&u.shieldRidingOn===unit.id);
    shield.syncPassenger(units,unit);
    pushLog(`${unit.character.name} ${passenger?"讓 "+passenger.character.name+" 搭乘大盾":"將乘客送至安全落點"}。`,"SYSTEM");
    render();return true;
  }
  function spawnFromScript(action){const requested=String(action.team||"ENEMY").toUpperCase();const team=requested==="PLAYER"?TEAM.PLAYER:requested==="NEUTRAL"?TEAM.NEUTRAL:TEAM.ENEMY;if(unitAt(action.x,action.y))return null;const character=CHARACTERS[action.characterId];if(!character)return null;
    const preview={character,x:Number(action.x),y:Number(action.y),alive:true};
    if(!TacticalEngine.canOccupyFootprint(map,units,preview,preview.x,preview.y))return null;const prefix=team===TEAM.PLAYER?"p":team===TEAM.NEUTRAL?"n":"e";let n=0,id;do{id=`${prefix}s${n++}`;}while(units.some(u=>u.id===id));const unit=createUnit(id,team,action.characterId,action.x,action.y);if(!unit)return null;
    const monster=team===TEAM.NEUTRAL?globalThis.MonsterDatabase?.forCharacter?.(action.characterId):null;
    if(monster){unit.monsterId=monster.id;unit.footprint={...monster.footprint};}
    units.push(unit);onUnitCreated(unit);pushLog(`${character.name} 出現在 (${action.x},${action.y})。`);return unit;}
  function captureOwnerForTeam(team){return coreCaptureController.ownerForTeam(team);}function coreForOwner(owner){return coreCaptureController.coreForOwner(owner);}function enemyOwner(owner){return coreCaptureController.enemyOwner(owner);}function coreAt(x,y){return coreCaptureController.coreAt(x,y);}function capturePointForUnit(unit){return coreCaptureController.capturePointForUnit(unit);}function canUnitCapture(unit){return coreCaptureController.canUnitCapture(unit);}function damageCore(...args){return coreCaptureController.damageCore(...args);}function executeCapture(unit){return coreCaptureController.executeCapture(unit);}function coreCombatTarget(core,attackerTeam){return coreCaptureController.coreCombatTarget(core,attackerTeam);}function combatTargetEntities(unit){return coreCaptureController.combatTargetEntities(unit);}function applyEnvironmentHazardToUnit(...args){return environmentController.applyEnvironmentHazardToUnit(...args);}function applyEnvironmentHazards(...args){return environmentController.applyEnvironmentHazards(...args);}function resolveEnvironmentEvents(...args){return environmentController.resolveEnvironmentEvents(...args);}function enterTile(...args){const result=environmentController.enterTile(...args);
      if(args[0])syncSmokeCover(args[0]);return result;}
  function stageEvent(event){
    if(!stageState)return;
    return StageEngine.runBattleEvent(stageState,event,{
      map,units,round,random:Math.random,
      log:(text,kind)=>pushLog(text,kind),
      onDialogue:line=>{if(tutorial?.step==="dialogue")tutorial.lines.push(line);},
      commit:unit=>actionController?.commitPendingMove?.(unit),
      createEncounterUnit:(id,team,characterId,x,y)=>UnitRuntimeEngine.create({id,team,characterId,x,y,map,cores}),
      onEncounterSpawn:onUnitCreated,
      spawn:spawnFromScript,
      onObjectiveChanged:(active,action)=>{const target=String(action.target||"").toUpperCase();const label=action.objectives?"勝敗條件":target==="VICTORY"?"勝利條件":"失敗條件";pushLog(`${label}已更新。`,"SYSTEM");}
    });
  }
  function shortName(name){return name.replace(/（.*?）/g,"").slice(0,4);}
  // Stable per-battle identity: a unit retains its ordinal even if it moves,
  // finishes its turn, is defeated or leaves the current enchantment range.
  const enchantIdentityById=new Map(),enchantIdentityCounters=new Map();
  function registerEnchantIdentity(unit){
    if(!unit||enchantIdentityById.has(unit.id))return;
    const type=String(unit.character?.name||unit.characterId||"友軍");
    const next=(enchantIdentityCounters.get(type)||0)+1;
    enchantIdentityCounters.set(type,next);enchantIdentityById.set(unit.id,{type,ordinal:next});
  }
  function enchantIdentity(unit){
    // Allocate by roster order, never by distance or an availability-filtered list.
    for(const entry of units||[])if(entry.team===TEAM.PLAYER)registerEnchantIdentity(entry);
    const identity=enchantIdentityById.get(unit.id);
    const ordinal=identity?.ordinal||1;
    return{ordinal,mark:enchantRecipientMark(ordinal),
      name:identity?.type||unit.character?.name||"友軍"};
  }
  function onUnitCreated(unit){if(!unit)return unit;
    // Only polarity-trait units own resourceMechanicStates. Other characters
    // may still have shared resources (faith, forestSoul, humidity, etc.) but
    // must not index a null UnitTraitEngine.resourceKey.
    const key=globalThis.UnitTraitEngine?.resourceKey?.(unit)??null;
    if(key){
      unit.resourceMechanicStates??={};
      unit.resourceMechanicStates[key]??={round};
      unit.resourceMechanicStates[key].round=round;
      globalThis.BattlefieldFieldEngine?.spawnWells?.(map,units,round,Math.random);
    }
    EffectEngine.syncConditionalPassives([unit],environmentState,{map});syncSmokeCover(unit);
    UnitRuntimeEngine.syncForestSouls(map,units,round);
    return unit;}
  function living(team){return UnitRuntimeEngine.living(units,team);}function turnActors(team){return UnitRuntimeEngine.turnActors(units,team);}function resetActions(team){const result=UnitRuntimeEngine.resetActions(units,team);EffectEngine.syncConditionalPassives(units,environmentState,{rearmTeam:team,map});return result;}function allFinished(team){return UnitRuntimeEngine.allFinished(units,team);}function resourceFor(unit,skill){return UnitRuntimeEngine.resourceFor(unit,skill);}function canUseSkill(unit,skill){return UnitRuntimeEngine.canUseSkill(unit,skill)&&(!skill?.tsunamiWave?.fullMap||!!TacticalEngine.tsunamiFormationPlan(map,units,unit,skill,environmentState,{canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s)}));}function consumeSkill(unit,skill){
    const result=UnitRuntimeEngine.consumeSkill(unit,skill);
    if(result){commitHallucinationSkillExpense(unit,result);window.CardTacticsDiagnostics?.gameAction?.("SKILL_COMMIT",{
      unitId:unit?.id,unit:unit?.character?.name,team:unit?.team,skillId:skill?.id,skill:skill?.name,
      reason:`MP ${result.cost||0}; remaining ${result.remaining??"?"}; extra ${Object.keys(result.resources||{}).join(",")||"none"}`
    });}
    return result;
  }function resourceLabel(unit,skill){return UnitRuntimeEngine.resourceLabel(unit,skill);}function targetType(skill){return UnitRuntimeEngine.targetType(skill);}
  // Only the one existing Babylon scene clock can acknowledge a fully drawn
  // frame. A browser-frame fallback is for offline startup without a renderer;
  // neither path uses a speculative fixed animation delay.
  function afterBattlefieldFrame(callback){
    const renderer=globalThis.CardTacticsRenderer;
    const observer=renderer?.scene?.onAfterRenderObservable;
    if(observer?.addOnce&&renderer?.canvas?.parentElement?.classList?.contains("active")){
      // Register AFTER the current render observer batch: Babylon may traverse
      // observers added during notification in the SAME frame otherwise.
      queueMicrotask(()=>observer.addOnce(callback));return;
    }
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>requestAnimationFrame(callback));
    else callback();
  }
  function engagementVisualsPending(participants){
    const renderer=globalThis.CardTacticsRenderer;
    if(!renderer?.units)return false;
    for(const [id] of renderer.units.activeAnimations||[])
      if(participants.has(String(id)))return true;
    for(const [id,events] of renderer.units.animationQueues||[])
      if(participants.has(String(id))&&events.length)return true;
    // Include nonpersistent impact flashes. Buff/status auras have their own
    // authoritative lifetime, and must NOT keep the command phase locked.
    for(const handler of renderer.vfxManager?.instances?.values?.()||[])
      for(const effect of handler.active||[])
        if(participants.has(String(effect?.event?.unitId??effect?.sourceId??effect?.actorId??"")))return true;
    return false;
  }
  engagementPlayback=createBattleEngagementPlayback({
    afterFrame:afterBattlefieldFrame,hasPendingVisuals:engagementVisualsPending
  });
  function beginConfirmedEngagement(){
    if(!pendingEngagement||engagementPlayback.isActive())return false;
    const {attacker,defender}=pendingEngagement;
    const participants=[attacker.id,defender.id,
      ...actionController.selectedSupportActions().map(action=>action.actor.id)];
    return engagementPlayback.begin({participants,
      close:()=>{
        // Do not resolve damage or move a charging actor while the support
        // confirmation modal is still on screen. Paint a clean battle frame.
        mode="engagement-playback";render();
      },
      commit:()=>{
        // This calls the unchanged official BattleResolution ONCE, after the
        // unobstructed scene has already rendered its first frame.
        actionController.confirmEngagement();return true;
      },
      complete:()=>{
        // Only after all relevant unit/impact animations have played may
        // the existing automatic end-turn/next-round path run.
        if(!matchResult)checkMatchEnd();
        if(!matchResult)maybeAutoEndPlayerTurn();
        render();
      },
      failed:error=>{
        mode="attack";
        pushLog(`交戰演出未完成：${String(error?.message||error)}`,'SYSTEM');
        render();
      }
    });
  }
  function clearEngagement(){pendingEngagement=null;supportSelection=new Map();}
  function clearEnemyReaction(){pendingEnemyAttack=null;pendingReactionType=null;selectedGuardian=null;selectedGuardInterception=null;}
  function clearSelection(){releaseEnchantmentMarkers();commandPanelCollapsed=false;selected=null;selectedSkill=null;selectedSkillVariant=null;pendingAreaAim=null;pendingPositiveDispel=null;clearEngagement();mode="idle";}
  function resolveWeatherEvents(...args){return environmentController.resolveWeatherEvents(...args);}
  function beginPlayerTurn(){
    const trace=(name)=>window.CardTacticsDiagnostics?.crashStep?.(name,{round,phase,weather:environmentState?.weather});
    const mark=(name,run)=>{trace(name+"_BEGIN");const result=run();trace(name+"_END");return result;};
    const completed=beginPlayerRoundSequence({
      endEnemyPerception:()=>endHallucinationTurn(TEAM.ENEMY),
      checkMatchEnd:()=>checkMatchEnd(),
      advanceRound:()=>{round++;phase=PHASE.PLAYER;
        const dual=globalThis.BattleRoundRuleEngine?.onRoundStart?.({map,units,round,random:Math.random});
        if(dual?.berserk?.length)pushLog(`高維污染失控：${dual.berserk.join("、")} 進入鬼魅暴走，待${RESOURCE_PROFILES.duality.label}恢復平衡才恢復操控。`,"BATTLE");},
      expireSmoke:()=>{trace("ROUND_ENTER");return expireSmoke();},
      resetActions:()=>resetActions(TEAM.PLAYER),
      clearInput:()=>{clearSelection();clearEnemyReaction();},
      logRoundStart:()=>pushLog(`Round ${round}｜我方回合開始。`,"SYSTEM",{public:true}),
      environmentAvailable:()=>!!environmentState,
      applyEnvironmentHazards:()=>applyEnvironmentHazards({reason:"回合開始仍處於燃燒區"}),
      tickEffects:()=>tickRoundStatusEffects({units,effectEngine:window.EffectEngine,onDefeated:handleDefeated,pushLog}),
      tickSanctuaries:()=>tickSanctuaries(TEAM.PLAYER),
      stageRoundStart:()=>stageEvent({type:"ROUND_START",round,team:"PLAYER"}),
      tickEnvironment:()=>mark("ENVIRONMENT_TICK",()=>EnvironmentEngine.tick(environmentState)),
      resolveWeatherEvents:()=>mark("WEATHER_RESOLVE",()=>resolveWeatherEvents()),
      beginPlayerPerception:()=>beginHallucinationTurn(TEAM.PLAYER),
      beginCardPhase:()=>mark("CARD_PHASE",()=>{if(stage.escort&&checkMatchEnd()){render();return;}tickPalaceFinale();if(tutorial?.step==="dialogue"){render();return;}cardPhaseController.begin();})
    });
    if(!completed)render();
  }
  function applySulfurTeamTurnEnd(team){
    EffectEngine.expireTeamEffects(units,team);
    EnvironmentEngine.applySulfurEndTurn({map,state:environmentState,units,team,
      onExposure:unit=>pushLog(`${unit.character.name} 滯留硫霧，陷入中毒。`,"BATTLE",{units:[unit]})});
  }
  function finishEnemyPhase(){
    applySulfurTeamTurnEnd(TEAM.ENEMY);
    // The real boss acts after both sides, matching the server round boundary.
    // Restore an enemy perception turn before reading the encounter state.
    if(!units.some(unit=>unit.boss&&unit.alive)){beginPlayerTurn();return;}
    endHallucinationTurn(TEAM.ENEMY);
    const bosses=NeutralActorEngine.availableActors(units,round).filter(unit=>unit.boss);
    runNeutralActors(bosses,beginPlayerTurn);
  }
  function createBattleContext(){return{onMoveCommitted:onEscortMoveCommitted,sanctuaryTiles,activateSanctuary,activatePersistentArea,activateSmoke,geminiDecide,geminiMulligan,geminiPlan,geminiEnabled:()=>!!geminiSession?.enabled,TEAM,PHASE,state:()=>({map,units,stage,round,phase,matchResult,cardState,enemyCardState,environmentState,cores,fieldState:areaFields.state}),requestCardReaction,map:()=>map,onUnitCreated,living,turnActors,resetActions,canUseSkill,targetType,combatTargets:combatTargetEntities,scheduleTurnSimulation,hallucinationActiveFor,coreForOwner,canUnitCapture,executeCapture,enterTile,checkMatchEnd:()=>engagementPlayback?.isActive()?false:checkMatchEnd(),beginPlayerTurn:finishEnemyPhase,pushLog,render,maybeAutoEndPlayerTurn:()=>engagementPlayback?.isActive()?false:maybeAutoEndPlayerTurn(),clearSelection,clearEnemyReaction,skillList:unit=>SkillDatabase.list(window.EffectEngine?EffectEngine.skillIds(unit):unit.character.skills).map(s=>UnitRuntimeEngine.skillForUnit(unit,s)),bloodShadowLanding:(u,t)=>actionController.bloodShadowLanding(u,t),performBloodShadow:(u,t,s)=>actionController.prepareAttack(u,t,s),performBloodBurst:(u,s)=>actionController.executeEffectSkill(u,u,s),mapSkillTiles:(u,s)=>actionController.mapTargetTiles(u,s),performMapSkill:(u,t,s)=>actionController.executeMapSkill(u,t,s),performEffectSkill:(u,t,s)=>actionController.executeEffectSkill(u,t,s),
      aiForecast:(u,t,s)=>officialEngagementForecast({map,attacker:u,defender:t,skill:s,units:TacticalEngine.formationRule(u)||TacticalEngine.formationRule(t)?units.filter(v=>v.team===u.team||v.id===t.id||TacticalEngine.teamCanIdentifyUnit(currentWorld(),u.team,v,environmentState)):[],environmentState}),
      aiCoreForecast:(u,t,s)=>actionController.previewCoreAttack(u,t,s),
      aiIsMapTransitSkill:s=>actionController.isMapTransitSkill(s),
      aiApproachPlan:(u,t,s)=>actionController.planApproachForSkill(u,t,s),
      aiCommitApproach:(u,t,s)=>actionController.approachForSkill(u,t,s)?actionController.committedApproachSkill(s):null,
      aiSkillTargets:(u,s)=>actionController.targetableEntities(u,s),
      aiPreviewArea:(u,s)=>actionController.previewSkillArea(u,s),
      aiAreaTiles:(u,s,t,legal)=>TacticalEngine.isAreaAimSkill(s)?actionController.aimedAreaTiles(u,s,t,{legalTiles:legal}):TacticalEngine.areaImpactTiles(map,u,t,s),
      aiEnchantmentTargets:(u,s)=>actionController.enchantmentCandidates(u,s),
      aiExecuteSkill:(action)=>actionController.executeAutonomousSkill(action),setPhase:value=>{phase=value;},setEnemyView:value=>{
        const actor=units?.find(u=>u.id===value?.unitId);
        const safe=!hallucinationActiveFor(TEAM.ENEMY)&&actor&&["MOVE","DEPLOY","WAIT"].includes(value?.kind)&&BattleLog.mayPublish(currentWorld(),TEAM.PLAYER,{units:[actor]});
        enemyView=!value?.active?value:safe?value:{active:true,kind:"ACTION",message:"敵方行動中…",cardId:null,unitId:null};},emitState:()=>window.dispatchEvent(new CustomEvent("cardtactics:state")),pendingEnemyAttack:()=>pendingEnemyAttack,setPendingEnemyAttack:attack=>{if(attack&&attack!==pendingEnemyAttack){engagementFocusSerial++;EffectEngine.interruptChannel(attack.defender,"ENGAGEMENT");}pendingEnemyAttack=attack;pendingReactionType=null;},resolveDirectTargetAttack:(...args)=>actionController.resolveDirectTargetAttack(...args),actionState:()=>({map,units,stage,round,selected,mode,selectedSkill,selectedSkillVariant,environmentState}),setMode:value=>{mode=value;},setSelectedSkill:value=>{selectedSkill=value;},setSelectedSkillVariant:value=>{selectedSkillVariant=value;},setCommandPanelCollapsed:value=>{commandPanelCollapsed=value;},getPendingEngagement:()=>pendingEngagement,setPendingEngagement:value=>{if(value&&value!==pendingEngagement)engagementFocusSerial++;pendingEngagement=value;},getSupportSelection:()=>supportSelection,setSupportSelection:value=>{supportSelection=value;},getPendingCopySkill:()=>pendingCopySkill,setPendingCopySkill:value=>{pendingCopySkill=value;},unitAt,coreAt,traverseUnitPath,applyForcedMovement,consumeSkill,effectiveSkill,damageCore,handleDefeated,damageUnitFlat,canUseSkill,targetType,logBattleAction,logPostEffect,logEnvironmentEvent,applyEnvironmentHazardToUnit,resolveEnvironmentEvents:(...args)=>environmentController.resolveEnvironmentEvents(...args),enterTile,clearEngagement,allFinished,lineTiles,aoeTiles,canTraverseMoveLine,createEnemyCardUnit:(card,tile)=>{const unit=UnitRuntimeEngine.createFromCard({id:`ec${unitSerial++}`,team:TEAM.ENEMY,card,x:tile.x,y:tile.y,map});if(!unit)return null;unit.cardId=card.id;unit.deployedRound=round;unit.moved=true;unit.acted=true;unit.waited=true;return unit;}};}
  function runEnemyPhase(){
    tickSanctuaries(TEAM.ENEMY);beginHallucinationTurn(TEAM.ENEMY);
    const actors=NeutralActorEngine.availableActors(units,round).filter(unit=>!unit.boss);
    runNeutralActors(actors,()=>enemyController?.runPhase());
  }
  function runNeutralActors(actors,done){
    const dual=NeutralActorEngine;
    // The neutral turn is a real state transition, not a render-only effect.
    // Preserve actual encounter skills, water depth and sight constraints.
    for(const actor of actors){
      const transition=dual.chooseAquaticStance?.({map,units,unit:actor,environmentState});
      if(transition)pushLog(`${actor.character.name} ${transition.to==='DIVING'?'下潛至水中':'上浮露出頭部'}。`,'SYSTEM');
    }
    if(!actors.length){done();return;}
    phase=PHASE.ENEMY;
    const processNext=()=>{
      if(checkMatchEnd()){render();return;}
      const actor=actors.shift();
      if(!actor){done();return;}
      if(!actor.alive){processNext();return;}
      dual.beginAction(actor);
      const stance=dual.syncBossFlight({map,units,unit:actor,round,traverse:path=>traverseUnitPath(actor,path)});
      if(!actor.alive){processNext();return;}
      if(stance)pushLog(`${actor.character.name} ${stance==="FLYING"?"振翼升空":"落回地面"}。`,"BATTLE",{units:[actor],public:actor.boss?.profile?.publicTelegraphs===true});
      const bossPlan=()=>dual.planBossAction({map,units,unit:actor,round,runtime:UnitRuntimeEngine,random:Math.random,environmentState});
      const logBossPlan=plan=>{if(plan.type==="WARNING"||plan.type==="MISSED")pushLog(plan.type==="WARNING"?`${actor.character.name} 將在下回合攻擊標記格。`:`${actor.character.name} 的預警攻擊未命中標記格。`,"BATTLE",{units:[actor],cells:[plan.warning],public:actor.boss?.profile?.publicTelegraphs===true});};
      const stone=dual.tryPickup?.({map,units,unit:actor,environmentState});
      if(stone){dual.finishAction(actor,round,actors);actor.moved=true;actor.acted=true;actor.waited=true;pushLog(`${actor.character.name} 拾起巨石。`,"BATTLE");render();processNext();return;}
      const bossStep=dual.bossOpeningStep({map,units,unit:actor,round,random:Math.random,environmentState});
      if(bossStep.length){
        const sweep=actor.boss?.arenaLap&&actor.boss.warning?.cells?.length>0&&
          !BossEncounter.skillDisabled(actor,actor.boss.warning.skillId);
        traverseUnitPath(actor,bossStep,sweep?{kind:"BOSS_AERIAL_SWEEP"}:undefined);
      }
      let plan=bossPlan();
      let attack=actor.boss?plan:dual.chooseAttack({map,units,unit:actor,runtime:UnitRuntimeEngine,
        random:Math.random,environmentState});
      if(!attack){
        const path=bossStep.length?[]:dual.chooseMove({map,units,unit:actor,random:Math.random,environmentState});
        if(path.length)traverseUnitPath(actor,path);
        // A submerged monster that reaches its prey must actually surface
        // before attacking, including when the movement changed four cells.
        if(actor.alive){
          const waterMode=dual.chooseAquaticStance?.({map,units,unit:actor,environmentState});
          if(waterMode)pushLog(`${actor.character.name} ${waterMode.to==='DIVING'?'下潛至水中':'上浮露出頭部'}。`,'SYSTEM');
          const picked=dual.tryPickup?.({map,units,unit:actor,environmentState});
          if(picked){dual.finishAction(actor,round,actors);actor.moved=true;actor.acted=true;actor.waited=true;pushLog(`${actor.character.name} 拾起巨石。`,"BATTLE");render();processNext();return;}
          plan=bossPlan();
          attack=actor.boss?plan:dual.chooseAttack({map,units,unit:actor,
            runtime:UnitRuntimeEngine,random:Math.random,environmentState});
        }
      }
      if(!actor.boss)dual.finishAction(actor,round,actors);
      const finishBoss=()=>{if(actor.boss)dual.finishAction(actor,round,actors);};
      if(!actor.alive){processNext();return;}
      if(plan?.type==="AREA"){
        if(!actionController.executeMapSkill(actor,plan.center,plan.skill,{impactCells:plan.warning.cells}))
          logBossPlan({type:"MISSED",warning:plan.warning});
        finishBoss();actor.moved=true;actor.acted=true;actor.waited=true;render();processNext();return;
      }
      if(plan&&plan.type!=="ATTACK"){logBossPlan(plan);finishBoss();actor.moved=true;actor.acted=true;actor.waited=true;render();processNext();return;}
      if(!attack){finishBoss();actor.moved=true;actor.acted=true;actor.waited=true;
        pushLog(actor.monsterId?`${actor.character.name} 在領地內待命，沒有合法攻擊目標。`:
          `${actor.character.name} 高維失控，本次未找到可攻擊的合法目標。`,"BATTLE");
        processNext();return;}
      const {skill,target}=attack;
      pushLog(actor.monsterId?`${actor.character.name} 使用 ${skill.name} 攻擊 ${target.character.name}。`:
        `${actor.character.name} 高維失控，敵我不分地攻擊 ${target.character.name}。`,"BATTLE");
      if(target.team===TEAM.PLAYER){
        pendingEnemyAttack={attacker:actor,defender:target,skill};
        if(actor.boss)pendingBerserkResume=()=>{finishBoss();processNext();};
        else pendingBerserkResume=processNext;
        mode="enemy-reaction";render();return;
      }
      BattleResolution.resolve({map,units,environmentState,initiator:actor,
        target,skill,actions:[]},{canUseSkill,consumeSkill,onDefeated:handleDefeated,
        onAction:logBattleAction,onPostEffect:logPostEffect,
        onBackstep:(unit,tile)=>enterTile(unit)});
      finishBoss();actor.moved=true;actor.acted=true;actor.waited=true;
      processNext();
    };
    processNext();
  }
  function maybeAutoEndPlayerTurn(){if(phase!==PHASE.PLAYER||matchResult||tutorial?.step==="dialogue"||!allFinished(TEAM.PLAYER))return false;pushLog("我方所有存活角色皆已完成行動，自動結束回合。","SYSTEM",{viewerTeam:TEAM.PLAYER});clearSelection();endPlayerTurn({automatic:true});return true;}
  function endPlayerTurn({automatic=false}={}){if(engagementPlayback?.isActive()||tutorial?.step==="dialogue")return false;if(phase!==PHASE.PLAYER||matchResult)return false;if(stage?.mode==="CAMPAIGN"&&selected){commitPendingMove(selected);if(checkMatchEnd()){render();return true;}}tickPalaceFinale();if(tutorial?.step==="dialogue"||tutorialCheckArrival()){render();return false;}pushLog(`Round ${round}｜我方回合結束。`,"SYSTEM",{public:true});applySulfurTeamTurnEnd(TEAM.PLAYER);const endTurnDraws=CardPhaseEngine.resolveTurnEndEffects(cardState,{units,team:TEAM.PLAYER});endTurnDraws.forEach(result=>{const sourceUnit=units.find(unit=>unit.id===result.unitId);const sourceLabel=sourceUnit?.character?.name?`${sourceUnit.character.name}【${result.sourceName}】`:`【${result.sourceName}】`;if(result.drawn.length){const drawnNames=result.drawn.map(cardId=>CardDatabase.get(cardId)?.name||cardId);pushLog(`${sourceLabel}發動｜額外抽牌：${drawnNames.join("、")}｜目前手牌 ${cardState.zones.hand.length} 張。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});}else pushLog(`${sourceLabel}發動｜牌庫已無可抽取卡牌。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});});endHallucinationTurn(TEAM.PLAYER);if(checkMatchEnd()){render();return true;}runEnemyPhase();return true;}
  function finishUnit(unit,reason,{waited=false}={}){if(waited)globalThis.EnvironmentObjectEngine?.supplyOnWait?.(map,unit,{pushLog});pendingAreaAim=null;unit.moved=true;unit.acted=true;unit.waited=waited;selectedSkill=null;clearEngagement();mode="inspect";pushLog(`${unit.character.name} ${reason}`,"SYSTEM",{units:[unit]});maybeAutoEndPlayerTurn();}
  function logBattleAction(entry){
    engagementPlayback?.addParticipants?.([entry.actor?.id,entry.target?.id,...(entry.formationParticipantIds||[])]);
    const diag=globalThis.CardTacticsDiagnostics;
    if(diag?.isEnabled?.())try{diag.recordBattleRecord?.({kind:"ENGAGEMENT_RESULT",round,phase,role:entry.role,actorId:entry.actor?.id,targetId:entry.target?.id,skillId:entry.skill?.id,hpAfter:entry.hpAfter,result:{hit:entry.result?.hit,crit:entry.result?.crit,damage:entry.result?.damage,physicalHpDamage:entry.result?.physicalHpDamage,magicHpDamage:entry.result?.magicHpDamage,hitRoll:entry.result?.hitRoll,critRoll:entry.result?.critRoll,evadeRoll:entry.result?.evadeRoll},defense:entry.resolved?.defense?{method:entry.resolved.defense.method?.id,roll:entry.resolved.defense.roll,chance:entry.resolved.defense.chance,success:entry.resolved.defense.success}:null});}catch(_){}
    const combatLog=(message,type,scope)=>pushLog(message,type,{units:[entry.actor,entry.target],...scope});
    if(entry.role==="GANFAN_PARRY"){
      const defense=entry.resolved?.defense;
      combatLog(`${entry.target.character.name}｜雁反招架 ${entry.actor.character.name} 的「${entry.skill.name}」成功｜招架骰 ${Number(defense.roll).toFixed(1)} / ${defense.chance}%｜反擊傷害歸零，立即返斬。`,"BATTLE");
      return;
    }
    const {actor,target,skill,result,resolved,spd}=entry;const resource=resourceFor(actor,skill);const resourceText=resource.type==="USES"?`｜剩餘 ${resource.remaining}/${resource.max}`:"";const roleText=entry.role==="SUPPORT"?"支援｜":entry.role==="FORMATION_SUPPORT"?"方陣・後排支援｜":entry.role==="COUNTER"?"反擊｜":entry.role==="FERVOR_FOLLOWUP"?"狂熱追擊｜":entry.role==="GANFAN_FOLLOWUP"?"雁反返斬｜":entry.role==="GANFAN_PARRY"?"雁反招架｜":"";const hpAfter=Math.max(0,Number(entry.hpAfter||0));const hpBefore=hpAfter+Math.max(0,Number(result.damage||0));const hitLabel=result.ganfanParry?"PARRY":result.hit?(result.graze?"GRAZE":"HIT"):"MISS";const critLabel=result.crit?"｜CRIT":"";combatLog(`${roleText}${actor.character.name}｜${skill.name} → ${target.character.name}｜${hitLabel}${critLabel}｜${result.damage||0} 傷害${Number(result.magicHpDamage||0)>0?`（物理 ${result.physicalHpDamage||0}＋魔法 ${result.magicHpDamage}）`:""}｜HP ${hpBefore} → ${hpAfter}`,"BATTLE");const normalRoll=Number.isFinite(result.hitRoll)?result.hitRoll:null;const evadeRoll=Number.isFinite(result.evadeRoll)?result.evadeRoll:null;const hitRollText=evadeRoll!==null?`迴避骰 ${evadeRoll.toFixed(1)}｜原命中 ${result.originalHitChance}%｜全中門檻 ${result.activeHitChance}%`:normalRoll!==null?`命中骰 ${normalRoll.toFixed(1)} / ${result.hc}% → ${result.hit?"HIT":"MISS"}`:`命中判定 ${result.guaranteedHit?"必中":result.hit?"強制命中":"強制未命中"}`;const critRollText=Number.isFinite(result.critRoll)?`｜暴擊骰 ${result.critRoll.toFixed(1)} / ${result.cc}% → ${result.crit?"CRIT":"NO CRIT"}`:(result.hit?`｜暴擊率 ${result.cc}%${result.crit?" → CRIT":""}`:"");const terrainText=`${resolved.terrain.eva?`｜地形EVA +${resolved.terrain.eva}`:""}${resolved.terrain.acc?`｜高地ACC +${resolved.terrain.acc}`:""}`;combatLog(`[${skill.name}] ${actor.character.name} → ${target.character.name}｜${hitRollText}${critRollText}｜ACC修正 ${result.accuracy>=0?"+":""}${result.accuracy}｜EVA修正 ${result.evasion>=0?"+":""}${result.evasion}${terrainText}｜SPD ${spd}${resourceText}`,"DETAIL");if(resolved.defense?.method){const d=resolved.defense;combatLog(`防禦判定｜${d.method.name}${Number.isFinite(d.roll)?`｜骰 ${d.roll.toFixed(1)} / ${d.chance}%`:""}${d.bypassed?"｜被突破":d.triggered?`｜${d.success===false?"失敗":"成功"}`:"｜未觸發"}`,"DETAIL");}if(entry.refundedMana>0)combatLog(`${actor.character.name}｜聖痕・暴擊返還 ${entry.refundedMana} MP。`,"BATTLE");if(entry.astralGained>0){const stored=UnitRuntimeEngine.resourceSnapshot(actor).astralPower;combatLog(`${actor.character.name}｜${skill.name} 星能 +${entry.astralGained}｜${stored?.value??0}/${stored?.max??'?'}`,"BATTLE");}BattleResolution.logStatusResults(entry,combatLog);environmentController?.resolveWaterSkillHit?.(entry);actionController?.resolveEnchantmentImpact?.(entry);for(const h of entry.formationEnchantments||[])actionController?.resolveEnchantmentImpact?.({...entry,...h,formationEnchantments:[]});if(entry.formationCount>1)combatLog(`方陣・集體突刺｜${entry.formationCount} 名槍兵共同進攻。`,"BATTLE");if(entry.formationRearCount>0)combatLog(`方陣・複合攻勢｜${entry.formationRearCount} 名後排兵種共同支援。`,"BATTLE");}
  function executeEnemyAttack(reaction=null,interception=null){if(!pendingEnemyAttack)return;const {attacker,defender,skill}=pendingEnemyAttack;const guardian=interception?.type==="GUARD_ALLY"&&interception.guardian?.alive?interception.guardian:EffectEngine.linkedGuardian(defender,units);if(guardian)pushLog(`${guardian.character.name} 援護 ${defender.character.name}，承接 ${attacker.character.name} 的攻擊。`,"BATTLE",{units:[guardian,defender,attacker]});BattleResolution.resolve({map,units,environmentState,initiator:attacker,target:defender,skill,actions:[],reaction,interception},{canUseSkill,consumeSkill,onDefeated:handleDefeated,onAction:logBattleAction,onPostEffect:logPostEffect,onBackstep:(unit,tile)=>enterTile(unit)});attacker.moved=true;attacker.acted=true;attacker.waited=true;clearEnemyReaction();mode="idle";if(checkMatchEnd()){render();return;}render();
    if(pendingBerserkResume){
      const resume=pendingBerserkResume;pendingBerserkResume=null;
      resume();
    }else enemyController?.continuePhase();}
  function guardCandidates(){if(!pendingEnemyAttack)return[];const {defender,attacker,skill}=pendingEnemyAttack;return BattleResolution.guardCandidates({map,units,target:defender,attacker,skill});}
  function chooseGuardian(guardian){selectedGuardian=guardian;selectedGuardInterception=null;pendingReactionType=null;mode="enemy-guard-reaction";render();}
  function chooseEnemyReaction(type){if(!pendingEnemyAttack)return;
    if(type==="EVADE"&&!globalThis.CombatContactRules?.canActiveEvade?.(pendingEnemyAttack.attacker,pendingEnemyAttack.skill))return;pendingReactionType=type;if(type==="EVADE"){executeEnemyAttack(BattleResolution.createReaction("EVADE"));return;}mode=type==="COUNTER"?"enemy-counter-select":"enemy-defense-select";render();}
  function resolvedSkill(skill,variant){const result=SkillDatabase.resolveVariant(skill,variant?.id);return result?UnitRuntimeEngine.skillForUnit(selected,result):result;}
  // Weapon enchantment changes the valid contact surfaces, not the attack's
  // underlying damage skill. The same aim mode owns both enemy and terrain hits.
  function attackWithEnchantmentTargets(unit,skill){
    if(!skill||skill.target!=="ENEMY"||skill.utilityAction||!skill.weapon)return skill;
    return globalThis.EffectEngine?.weaponEnchantment?.(unit,skill.weapon)
      ?{...skill,terrainTargeting:true}:skill;
  }
  function skillVariants(skill){return Array.isArray(skill?.variants)?skill.variants:[];}
  function executeSelfUtilityVariant(unit,parent,variant){const skill=resolvedSkill(parent,variant);if(skill.target!=="SELF"||!skill.utilityAction)return false;selectedSkillVariant=variant;selectedSkill=skill;commitPendingMove(unit);prepareAttack(unit,unit,skill);return true;}
  function effectiveSkill(attacker,skill){const out=globalThis.UnitRuntimeEngine?.applyResourceScaling?.(attacker,skill,environmentState)||skill;return TacticalEngine.applyTerrainSkillModifiers(map,attacker,out);}
  function lineTiles(attacker,end){return TacticalEngine.lineTiles(map,attacker,end);}
  function canTraverseMoveLine(attacker,end){return TacticalEngine.canTraverseMoveLine(map,attacker,end);}
  function aoeTiles(center,radius){return TacticalEngine.aoeTiles(map,center,radius);}
  function logEnvironmentEvent(...args){return environmentController.logEnvironmentEvent(...args);}
  function selectNextAvailableUnit(){
    if(engagementPlayback?.isActive())return false;
    if(phase!==PHASE.PLAYER||matchResult||pendingEngagement||pendingEnemyAttack)return false;
    const actors=(units||[]).filter(unit=>unit.alive&&unit.team===TEAM.PLAYER&&unit.participatesInTurn!==false&&!unit.acted&&!unit.waited);
    if(!actors.length)return false;
    const current=actors.findIndex(unit=>unit.id===selected?.id);
    const next=actors[(current+1)%actors.length];
    if(selected&&selected!==next)commitPendingMove(selected);
    // Reuse the original tile-selection authority. Clear targeting first so
    // changing actors can never accidentally confirm a spell or attack.
    clearSelection();
    return clickBattleTile(next.x,next.y);
  }
  function wingTargetTiles(unit,skill){
    if(skill?.utilityAction?.type!==AngelWingBarrierEngine.ACTION)return mapTargetTiles(unit,skill);
    if(!canUseSkill(unit,skill))return[];
    return AngelWingBarrierEngine.legalTiles(map,units,unit,{cores});
  }
  function castWingBarrier(unit,tile,skill){
    if(!wingTargetTiles(unit,skill).includes(tile))return false;
    commitPendingMove(unit);
    const fromAir=unit.verticalState?.mode==="FLYING";
    const result=AngelWingBarrierEngine.cast({map,units,actor:unit,landing:tile,skill,cores,
      traverse:traverseUnitPath,consumeSkill});
    if(result.interrupted){
      pushLog(`${unit.character.name} 的降落移動受到環境影響而中斷。`,"SYSTEM");
      selectedSkill=null;mode="command";render();return false;
    }
    if(!result.ok){pushLog(`聖翼壁障無法施放（${result.reason}）。`,"SYSTEM");render();return false;}
    globalThis.UnitAnimationEngine?.emitAction?.(unit,tile,skill,{targetKind:"MAP"});
    finishUnit(unit,`施展「${skill.name}」，${fromAir?"降落並":""}展開四格盾牆。`);
    render();return true;
  }
  function aimBattleTile(x,y){
    if(engagementPlayback?.isActive()||matchResult||phase!==PHASE.PLAYER||mode!=="map-target"||!selected?.alive||selected.acted||selected.waited||!TacticalEngine.isAreaAimSkill(selectedSkill))return false;
    const tile=TacticalEngine.tile(map,x,y);
    if(!tile)return false;
    const data=areaAimData(),cells=data.footprint(tile);
    if(!cells.length)return false;
    if(pendingAreaAim!==tile){
      pendingAreaAim=tile;
      if(areaAimConfirmButton)areaAimConfirmButton.textContent=battleAreaAimLabel(selectedSkill,cells.length);
      // The pending full publication, if any, already reads the latest aim.
      // Otherwise only the orange overlay is queued on the Babylon frame clock.
      globalThis.CardTacticsRenderer?.queueAreaAim?.({mapId:map.id,revision:renderRevision,center:tile,cells});
    }return true;
  }
  function clickBattleTile(x,y,{friendlyUnitId=null}={}){
    const tile=TacticalEngine.tile(map,Number(x),Number(y));if(!tile)return false;
    if(pendingCardReaction){
      const option=pendingCardReaction.options.find(o=>o.cardId===pendingCardReaction.selectedCardId);
      if(!option?.tiles.some(t=>t.x===tile.x&&t.y===tile.y))return false;
      finishCardReaction({cardId:option.cardId,x:tile.x,y:tile.y});return true;
    }
    if(friendlyUnitId){
      if(phase!==PHASE.PLAYER||matchResult||!["idle","command","inspect"].includes(mode))return false;
      const ally=units.find(u=>u.id===friendlyUnitId&&u.team===TEAM.PLAYER&&u.alive&&
        u.participatesInTurn!==false&&u.x===tile.x&&u.y===tile.y);
      if(!ally)return false;
      handleTileClick(tile,ally,null,new Map(),[]);return true;
    }
    const unit=unitAt(tile.x,tile.y),core=coreAt(tile.x,tile.y),reachable=selected&&phase===PHASE.PLAYER&&!selected.acted&&!selected.moved&&mode==="command"?TacticalEngine.reachable(map,units,selected):new Map();
    const single=selected&&phase===PHASE.PLAYER&&!selected.acted&&mode==="attack"&&selectedSkill&&targetType(selectedSkill)==="SINGLE";
    const diag=globalThis.CardTacticsDiagnostics;
    let audit=null,evidence=null;
    if(diag?.isEnabled?.()&&(mode==="attack"||mode==="inspect"))try{
      const renderer=globalThis.CardTacticsRenderer,snap=renderer?.lastState,pick=renderer?.picker?.lastDiagnosticPick;
      const currentPick=pick&&Date.now()-pick.at<1000&&pick.x===tile.x&&pick.y===tile.y?pick:null;
      const ids=new Set((snap?.units||[]).filter(u=>TacticalEngine.occupiedCells(u).some(c=>c.x===tile.x&&c.y===tile.y)||u.id===currentPick?.unitId).map(u=>u.id));
      if(unit)ids.add(unit.id);if(core)ids.add(`CORE:${core.owner}`);
      const compact=u=>u?{id:u.id,characterId:u.character?.id,team:u.team,x:u.x,y:u.y,z:u.z,alive:u.alive,occupiesTile:u.occupiesTile!==false,verticalMode:u.verticalState?.mode??null,waterState:u.waterInteraction?.state??null,effects:(u.effects||[]).slice(0,12).map(e=>({id:e.id,type:e.type,remaining:e.remaining??null})),hallucination:!!u.hallucination,mirrorOfUnitId:u.mirrorOfUnitId??null}:null;
      const v3=v=>v?{x:v.x,y:v.y,z:v.z}:null;
      const candidates=units.filter(u=>ids.has(u.id)).slice(0,12).map(u=>{
        const published=snap?.units?.find(v=>v.id===u.id),entry=renderer?.units?.entries?.get(u.id),hit=renderer?.picker?.unitHits?.get(String(u.id));
        return {runtime:compact(u),published:published?{id:published.id,x:published.x,y:published.y,renderZ:published.renderZ,verticalMode:published.verticalMode}:null,modelPosition:v3(entry?.root?.position),expectedModelPosition:v3(entry?.basePosition),pickerPosition:v3(hit?.position),pickerCell:hit?{x:hit.metadata?.x,y:hit.metadata?.y}:null,animationActive:!!renderer?.units?.activeAnimations?.has(u.id),animationQueued:renderer?.units?.animationQueues?.get(u.id)?.length??0};
      });
      audit=single?{ids,results:[]}:null;
      evidence={kind:"BATTLE_TILE_CLICK",round,phase,mode,revision:renderRevision,snapshotRevision:snap?.revision??null,cell:{x:tile.x,y:tile.y,elevation:tile.elevation,terrain:tile.terrain,waterDepth:globalThis.HydrologyEngine?.waterDepth?.(tile),iceThickness:tile.iceThickness??null,snowDepth:tile.snowDepth??null},weather:environmentState?.weather,timeOfDay:environmentState?.timeOfDay,moonlight:environmentState?.moonlight,pick:currentPick,occupantId:unit?.id??null,actor:compact(selected),skill:selectedSkill?{id:selectedSkill.id,range:selectedSkill.range,target:selectedSkill.target,targetType:targetType(selectedSkill)}:null,perceptionActive:!!perceptionState.session?.active,candidates,highlight:snap?.map?.tiles?.find(t=>t.x===tile.x&&t.y===tile.y)?.attackable??null};
    }catch(_){audit=null;evidence=null;}
    const targets=single?targetableEntities(selected,selectedSkill,audit):[];
    if(evidence)try{
      for(const item of audit?.results||[]){if(!item.reasons.TEAM_NOT_OBSERVED)continue;const target=units.find(u=>u.id===item.id)||targets.find(u=>u.id===item.id);if(target)item.fullWorldObserved=TacticalEngine.teamCanSee(map,units,selected.team,target,environmentState,currentWorld());}
      const selectedTarget=unit&&targets.includes(unit)?unit:(core?targets.find(candidate=>candidate.kind==="CORE"&&candidate.core===core):null);
      diag.recordTargeting?.({...evidence,legalTargetCount:targets.length,selectedTargetId:selectedTarget?.id??null,checks:audit?.results||[],reason:!single?"NOT_SINGLE_ATTACK_MODE":engagementPlayback?.isActive()?"ENGAGEMENT_PLAYBACK_ACTIVE":selectedTarget?"TARGET_ACCEPTED":unit?"OCCUPANT_NOT_LEGAL":"NO_OCCUPANT_OR_LEGAL_CORE"});
    }catch(_){/* diagnostic must never interrupt selection */}
    handleTileClick(tile,unit,core,reachable,targets);return true;
  }
  function render(){
    if(stageState?.escort&&selected&&stageState.escort.rescued.has(selected.id))clearSelection();
    // Remove stale team-private mana wells before publishing a new presentation
    // snapshot whenever their living Livia source has left the battlefield.
    globalThis.BattlefieldFieldEngine?.pruneManaWells?.(map,units);
    if(stage?.mode==="CAMPAIGN"&&phase===PHASE.PLAYER&&!engagementPlayback?.isActive())checkMatchEnd();
    tutorialCheckArrival();tickPalaceFinale();
    AngelWingBarrierEngine.reconcile(map,units);renderRevision++;areaAimCache=null;areaAimConfirmButton=null;renderTurnStatus();renderPanel();window.dispatchEvent(new CustomEvent("cardtactics:battle-render",{detail:{revision:renderRevision}}));}
  function handleTileClick(tile,unit,core,reachable,targets){if(engagementPlayback?.isActive()||tutorial?.step==="dialogue")return;inspectedTile=tile;window.dispatchEvent(new CustomEvent("cardtactics:inspection"));if(matchResult){render();return;}if(phase===PHASE.CARD){if(pendingCard&&CardDatabase.isSpell(pendingCard)){
      if(pendingCard.effect?.operation==="DISPEL_SELECTED"){
        const options=CardPhaseController.fieldSpellChoices({map,units,stage,round,environmentState,cardState},pendingCard,TEAM.PLAYER,tile);
        if(options.length===1)cardPhaseController.resolveAt(pendingCard,tile,{buffId:options[0].id});
        else if(options.length>1){pendingPositiveDispel={card:pendingCard,tile};render();}
        return;
      }
      cardPhaseController.resolveAt(pendingCard,tile);return;}if(pendingCard&&CardDatabase.isCharacter(pendingCard)&&!unit)cardPhaseController.deployAt(tile);return;}if(phase!==PHASE.PLAYER)return;
    if(mode==="enchant-weapon-select"){
      const pending=actionController?.enchantmentSelection?.();
      if(pending&&unit&&pending.candidates.some(entry=>entry.target.id===unit.id)){
        focusEnchantmentRecipient(unit.id);return;
      }
      // Prevent selecting a different actor, movement or attacks while this
      // read-only enchantment choice is open.
      return;
    }
    if(mode==="support-select"||mode==="self-area-confirm")return;if(selected&&!selected.acted&&mode==="map-target"&&selectedSkill){if(selectedSkill.utilityAction?.type===AngelWingBarrierEngine.ACTION){castWingBarrier(selected,tile,selectedSkill);return;}if(mapTargetTiles(selected,selectedSkill).includes(tile)){
        if(TacticalEngine.isAreaAimSkill(selectedSkill)){aimBattleTile(tile.x,tile.y);}
        else executeMapSkill(selected,tile,selectedSkill);
      }else if(selectedSkill.rangerVolley===true&&unit&&unit.team!==selected.team){
        pushLog(`${selectedSkill.name}：目前不能鎖定該目標地格（超出射程、未觀測或射線受阻）。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});
        render();
      }return;}if(selected&&!selected.acted&&mode==="attack"){const target=unit&&targets.includes(unit)?unit:(core?targets.find(candidate=>candidate.kind==="CORE"&&candidate.core===core):null);if(!target&&environmentTargetTiles(selected,selectedSkill).includes(tile)){executeEnvironmentTargetSkill(selected,tile,selectedSkill);return;}if(target){
        // A choice-only counterspell must not move or spend the actor's resources
        // until the player has selected the concrete positive effect.
        if(target.kind!=="CORE"&&selectedSkill?.dispelChoice==="POSITIVE"){
          const options=EffectEngine.positiveBuffChoices(target);
          if(options.length===1){
            if(!approachTargetForAttack(selected,target,selectedSkill)){
              pushLog(`${selectedSkill.name} 無可到達的合法施法位置。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});render();return;
            }
            actionController.executeEffectSkill(selected,target,selectedSkill,{buffId:options[0].id});
          }else if(options.length>1){pendingPositiveDispel={actor:selected,target,skill:selectedSkill};mode="positive-dispel-select";render();}
          else{pushLog(`${selectedSkill.name}：目標沒有可解除的 Buff。`,"SYSTEM");render();}
          return;
        }
        if(!approachTargetForAttack(selected,target,selectedSkill)){
          pushLog(`${selectedSkill.name} 無可到達的合法攻擊位置。`,"SYSTEM",{viewerTeam:TEAM.PLAYER});render();return;
        }
        if(target.kind==="CORE")resolveDirectTargetAttack(selected,target,selectedSkill);
        else prepareAttack(selected,target,selectedSkill,{confirmOrdinaryAttack:true});
        return;
      }
      if(selectedSkill?.dispelConstruct&&mapTargetTiles(selected,selectedSkill).some(t=>t.x===tile.x&&t.y===tile.y)){
        executeMapSkill(selected,tile,selectedSkill);return;
      }
      // A weapon's enchanted hit selects either a legal enemy (above) or a
      // legal terrain collision (here) inside the SAME attack aim mode.
      // No separate "single target / conduction" or map attack menu exists.
      if(selectedSkill?.terrainTargeting===true&&mapTargetTiles(selected,selectedSkill).includes(tile)){
        executeMapSkill(selected,tile,selectedSkill);return;
      }
    }
    // A legal new anchor can overlap the actor’s current multi-cell footprint.
    if(selected&&!selected.acted&&mode==="command"&&!selected.moved&&(!unit||unit.id===selected.id)&&reachable.has(tile.x+","+tile.y)){commandPanelCollapsed=true;const path=TacticalEngine.pathTo(map,units,selected,tile.x,tile.y);beginPendingMove(selected);const moveResult=traverseUnitPath(selected,path,{kind:"UNIT"});selected.moved=true;if(!moveResult.completed)commitPendingMove(selected);pushLog(`${selected.character.name} ${moveResult.completed?"移動完成，可在其他行動前取消移動":"移動途中受到環境影響而中斷"}。`,"DETAIL",{units:[selected]});render();return;}
    if(unit&&unit.team===TEAM.PLAYER&&unit.participatesInTurn!==false){const activeFollowup=actionController?.enchantmentFollowup?.();if(activeFollowup&&selected&&activeFollowup.unitId===selected.id){render();return;}if(selected&&selected!==unit)commitPendingMove(selected);commandPanelCollapsed=false;selected=unit;selectedSkill=null;pendingAreaAim=null;clearEngagement();mode=unit.acted?"inspect":"command";render();return;}
    if(selected&&!selected.acted&&mode==="command"&&!unit)commandPanelCollapsed=true;render();}
  function renderTurnStatus(){
    if(stage?.mode==="CAMPAIGN"){
      const phaseName=phase===PHASE.CARD?"卡牌階段":phase===PHASE.PLAYER?"我方戰棋階段":"敵方回合";
      if(stage.escort){
        const escort=stageState?.escort;
        const missed=escort&&round>escort.deadline;
        turnStatus.textContent=matchResult==="VICTORY"?"第二章完成｜三人已安全撤離":
          matchResult==="DEFEAT"?(missed?"救援失敗｜水閘已關閉":"救援失敗｜隊伍有人未能生還"):
          escort?`第 ${round} 回合｜撤離 ${escort.rescued.size}/${escort.required}｜第 ${escort.deadline} 回合後關閘`:`${phaseName}｜靠近磚窯牢門`;
        return;
      }
      turnStatus.textContent=matchResult==="VICTORY"?"第一章完成｜瑟坦孤身撤離":matchResult==="DEFEAT"?"第一章失敗｜可重置重試":
        stageState?.palaceFinale?`${phaseName}｜側門阻擊`:`${phaseName}｜護送瑟坦抵達側門`;
      return;
    }
    if(matchResult){turnStatus.textContent=`戰鬥結束｜${matchResult}｜Round ${round}`;return;}const phaseName=phase===PHASE.CARD?"卡牌階段":phase===PHASE.PLAYER?"我方戰棋階段":"敵方回合";const actors=turnActors(TEAM.PLAYER),ready=actors.filter(u=>!u.acted).length;turnStatus.textContent=`Round ${round}｜${phaseName}｜我方可行動 ${ready}/${actors.length}`;}
  // The skill selector owns one reusable read-only inspector, rather than a tooltip per button.
  // Use the same hold threshold as BattleInputController's battlefield inspector.
  const SKILL_HOLD_MS=420,SKILL_HOLD_SLOP=12;
  const inspectableSkillButtons=BattleCommandMenuUI.skillRegistry;
  const skillInspector=document.createElement("aside");
  skillInspector.className="battle-skill-inspector";
  skillInspector.setAttribute("role","tooltip");
  skillInspector.hidden=true;
  skillInspector.style.cssText="position:fixed;z-index:230;pointer-events:none;box-sizing:border-box;width:min(340px,calc(100vw - 24px));max-height:min(62vh,460px);overflow:hidden;padding:12px 14px;border:1px solid #b89b66;border-radius:12px;background:#0a1420f5;color:#edf1f4;box-shadow:0 12px 32px #000c;white-space:normal;line-height:1.55;";
  document.body.appendChild(skillInspector);
  let skillHold=null,skillHoldConsumedClick=null;
  function previewOnlineSkillRange(skill){
    // PvP's last interaction state is the server-published battlefield view.
    // Only project public geometry (never invent legal PVP target tiles).
    const renderer=globalThis.CardTacticsRenderer,state=renderer?.lastState;
    if(!state?.map?.tiles)return null;
    const actor=state.units?.find(unit=>unit.selected===true);
    if(!actor||actor.friendlyToViewer===false)return null;
    const published=actor.skills?.find(entry=>entry.id===skill.id||
      (skill.baseSkillId&&entry.id===skill.baseSkillId));
    if(!published)return null;
    const dist=tile=>Math.abs(tile.x-actor.x)+Math.abs(tile.y-actor.y);
    const self=skill.target==='SELF';
    const radius=(()=>{
      if(skill.channel)return Number(skill.channel.radius||0);
      if(skill.danceAura||skill.deathDance){
        const profile=globalThis.ResourceEngine?.RESOURCE_PROFILES?.reputation;
        const limits=profile?.rangeThresholds||[],radii=profile?.rangeRadii||[];
        if(!limits.length||limits.length!==radii.length)return 0;
        const fame=Number(actor.resources?.reputation?.value||0);
        let i=0;for(let j=0;j<limits.length;j++)if(fame>=limits[j])i=j;
        return Number(radii[i]||0);
      }
      if(skill.sanctuary)return Number(skill.radius||0);
      if(skill.areaDamage?.footprint==='ADJACENT_8')return 1;
      return Number(skill.radius||0);
    })();
    const range=published.range||skill.range||{min:0,max:0};
    const area=self||skill.sanctuary||skill.channel||skill.danceAura||skill.deathDance||
      skill.areaDamage?.footprint==='ADJACENT_8';
    const tiles=state.map.tiles.filter(tile=>{
      const d=dist(tile);
      const actual=d>range.max&&TacticalEngine.downhillRangeBonus?.(actor,skill)>0?(TacticalEngine.rangeForTarget?.(state.map,actor,tile,skill)||range):range;
      return area?d<=radius:(d>=Number(range.min||0)&&d<=Number(actual.max||0));
    });
    return {mapId:state.map.id,unitId:actor.id,skillId:skill.id,
      kind:skill.danceAura||skill.channel?'ALLY':'AIM',
      radius:area?radius:null,tiles,targets:[],approximate:true};
  }
  function previewOfflineSkillRange(skill){
    if(!selected?.alive||phase!==PHASE.PLAYER)return null;
    const usable=UnitRuntimeEngine.skillForUnit(selected,skill)||skill;
    // Effective skill form/resource is recomputed when the hold begins.
    return actionController.previewSkillArea(selected,effectiveSkill(selected,usable));
  }
  function dismissSkillInspection(){
    if(skillHold?.timer!==null&&skillHold?.timer!==undefined)clearTimeout(skillHold.timer);
    skillHold=null;skillInspector.hidden=true;skillInspector.replaceChildren();
    globalThis.CardTacticsRenderer?.clearSkillHoldPreview?.();
  }
  function showSkillInspection(button,skill,point){
    const canonicalInspection=skill._inspection||SkillDatabase.inspect(skill,{resourceRules:selected?.character?.resourceRules||{}});
    const detail=globalThis.CT2SkillPresentation?.inspectView(canonicalInspection)??canonicalInspection;if(!detail)return;
    const title=document.createElement("strong");title.textContent=detail.title;
    title.style.cssText="display:block;color:#f3dba5;font-size:15px;margin-bottom:7px;";
    const body=document.createElement("div");body.textContent=detail.description;
    body.style.cssText="font-size:13px;color:#f3dba5;white-space:pre-wrap;";
    const stats=document.createElement("small");stats.textContent=detail.mechanics.join(" ｜ ");
    stats.style.cssText="display:block;margin-bottom:7px;color:#e2e8ef;font-size:11px;";
    // Skill hover/hold never calls a gameplay command or consumes a resource.
    // Native/Gemini use the official action controller; PvP uses only the
    // server-published public range, and does not claim target legality.
    const online=document.body.dataset.battleMode==='PVP';
    let preview=null;
    try{preview=online?previewOnlineSkillRange(skill):previewOfflineSkillRange(skill);}
    catch(error){
      globalThis.CardTacticsDiagnostics?.push?.('SKILL_HOLD_PREVIEW_FAILED',{
        skillId:skill.id,mode:online?'PVP':'LOCAL',message:String(error?.message||error)});
    }
    if(preview){
      globalThis.CardTacticsRenderer?.showSkillHoldPreview?.(preview);
      const foot=preview.radius==null?`${preview.tiles?.length||0} 格`:`半徑 ${preview.radius} 格`;
      stats.textContent+=` ｜ 當下地圖預覽：${foot}`;
      if(preview.approximate)stats.textContent+=' ｜ PVP 射程示意（合法目標以伺服器為準）';
      else stats.textContent+=preview.kind==='ALLY'?' ｜ 綠色：友軍影響範圍':
        preview.kind==='ALLY_TARGET'?' ｜ 藍色：可及範圍／綠色：合法友軍':
        ' ｜ 藍色：可及範圍／紅色：合法目標';
    }
    skillInspector.replaceChildren(title,stats,body);skillInspector.hidden=false;
    const rect=button.getBoundingClientRect();
    const x=Number(point?.x??rect.left+rect.width/2),y=Number(point?.y??rect.top);
    const width=skillInspector.getBoundingClientRect().width;
    const available=Math.max(40,y-22);
    skillInspector.style.maxHeight=`${available}px`;
    skillInspector.style.overflowY="auto";
    const height=skillInspector.getBoundingClientRect().height;
    skillInspector.style.left=`${Math.min(Math.max(8,x-width/2),Math.max(8,window.innerWidth-width-8))}px`;
    skillInspector.style.top=`${Math.max(4,y-height-14)}px`;
  }
  skillBar.addEventListener("pointerdown",event=>{
    if(event.button!==0&&event.pointerType!=="touch")return;
    const button=event.target.closest?.("button");
    const skill=button&&skillBar.contains(button)?inspectableSkillButtons.get(button):null;
    dismissSkillInspection();skillHoldConsumedClick=null;
    if(!skill)return;
    const record={button,skill,pointerId:event.pointerId,x:event.clientX,y:event.clientY,timer:null};
    skillHold=record;
    record.timer=setTimeout(()=>{
      if(skillHold!==record||!button.isConnected)return;
      record.timer=null;skillHoldConsumedClick=button;showSkillInspection(button,skill,record);
    },SKILL_HOLD_MS);
  });
  window.addEventListener("pointermove",event=>{
    const h=skillHold;if(!h||h.pointerId!==event.pointerId)return;
    if(Math.hypot(event.clientX-h.x,event.clientY-h.y)>SKILL_HOLD_SLOP)dismissSkillInspection();
  });
  function finishSkillHold(event){if(skillHold&&skillHold.pointerId===event.pointerId)dismissSkillInspection();}
  window.addEventListener("pointerup",finishSkillHold);
  window.addEventListener("pointercancel",finishSkillHold);
  window.addEventListener("blur",dismissSkillInspection);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)dismissSkillInspection();});
  skillBar.addEventListener("click",event=>{
    const button=event.target.closest?.("button");
    if(button&&button===skillHoldConsumedClick){
      event.preventDefault();event.stopImmediatePropagation();skillHoldConsumedClick=null;
    }
  },true);
  skillBar.addEventListener("contextmenu",event=>{
    const button=event.target.closest?.("button");
    if(button&&inspectableSkillButtons.has(button))event.preventDefault();
  });
  skillBar.addEventListener("selectstart",event=>{
    const button=event.target.closest?.("button");
    if(button&&inspectableSkillButtons.has(button))event.preventDefault();
  });
  // The enchantment menu uses the authoritative roster for selection, and
  // the existing Babylon draw clock only for projecting small HTML markers.
  // No gameplay effects, separate renderer or independent animation loop.
  let focusedEnchantRecipientId=null,enchantMarkerObserver=null,enchantMarkerScene=null;
  const enchantMarkerRoot=document.createElement("div");
  enchantMarkerRoot.className="enchantment-recipient-markers";
  enchantMarkerRoot.style.cssText="position:fixed;inset:0;z-index:119;pointer-events:none;overflow:hidden;";
  document.body.appendChild(enchantMarkerRoot);
  const enchantMarkerButtons=new Map();
  let enchantMenuCandidates=[];
  function enchantRecipientGroups(pending){return groupEnchantRecipients(pending?.candidates||[]); }
  function focusEnchantmentRecipient(id){
    const pending=actionController?.enchantmentSelection?.();
    if(!pending||!pending.candidates.some(entry=>entry.target.id===id))return false;
    const changed=String(focusedEnchantRecipientId)!==String(id);
    focusedEnchantRecipientId=id;
    const focus=String(id);
    for(const [key,button]of enchantMarkerButtons){
      const active=key===focus;
      button.style.opacity=active?"1":".55";
      button.style.borderColor=active?"#fff0a0":"#6f9bb8";
      button.style.boxShadow=active?"0 0 0 3px #ffd565aa,0 0 20px #ffe785":"0 2px 10px #000e";
      button.setAttribute("aria-pressed",String(active));
    }
    for(const row of skillBar.querySelectorAll("[data-enchant-recipient]")){
      row.style.borderColor=row.dataset.enchantRecipient===focus?"#ffe197":"#42566a";
      row.style.background=row.dataset.enchantRecipient===focus?"#304157":"#132130";
    }
    if(changed){
      const header=[...skillBar.querySelectorAll("button[data-enchant-recipient]")]
        .find(row=>row.dataset.enchantRecipient===focus);
      header?.scrollIntoView?.({block:"nearest",inline:"nearest"});
    }
    return true;
  }
  function updateEnchantmentMarkerPositions(){
    if(mode!=="enchant-weapon-select"||!enchantMenuCandidates.length)return;
    const renderer=globalThis.CardTacticsRenderer;
    if(!renderer?.scene||!renderer?.camera?.camera||!renderer.engine)return;
    const camera=renderer.camera.camera,engine=renderer.engine;
    const viewport=camera.viewport.toGlobal(engine.getRenderWidth(),engine.getRenderHeight());
    const transform=renderer.scene.getTransformMatrix(),rect=renderer.canvas.getBoundingClientRect();
    const sx=rect.width/Math.max(1,engine.getRenderWidth()),sy=rect.height/Math.max(1,engine.getRenderHeight());
    for(const group of enchantMenuCandidates){
      const button=enchantMarkerButtons.get(String(group.target.id));if(!button)continue;
      const unit=group.target;
      if(!unit?.alive){button.hidden=true;continue;}
      const tile=TacticalEngine.tile(map,unit.x,unit.y),base=Number(unit.renderZ??unit.z??tile?.elevation??0);
      const world=new BABYLON.Vector3(Number(unit.x)*TILE_SIZE,base*ELEVATION_HEIGHT+UNIT_VISUAL_HEIGHT+.35,Number(unit.y)*TILE_SIZE);
      const point=BABYLON.Vector3.Project(world,BABYLON.Matrix.Identity(),transform,viewport);
      if(point.z<0||point.z>1){button.hidden=true;continue;}
      const x=rect.left+point.x*sx,y=rect.top+point.y*sy;
      button.hidden=x<rect.left-14||x>rect.right+14||y<rect.top-14||y>rect.bottom+14;
      if(!button.hidden){button.style.left=`${x}px`;button.style.top=`${y}px`;}
    }
  }
  function releaseEnchantmentMarkers(){
    if(enchantMarkerObserver&&enchantMarkerScene)
      enchantMarkerScene.onAfterRenderObservable.remove(enchantMarkerObserver);
    enchantMarkerObserver=null;enchantMarkerScene=null;
    enchantMarkerButtons.clear();enchantMarkerRoot.replaceChildren();enchantMenuCandidates=[];
    focusedEnchantRecipientId=null;
  }
  function syncEnchantmentMarkers(pending){
    if(!pending){releaseEnchantmentMarkers();return;}
    const groups=enchantRecipientGroups(pending);
    enchantMenuCandidates=groups;
    const desired=new Set(groups.map(group=>String(group.target.id)));
    for(const [key,button]of enchantMarkerButtons){if(!desired.has(key)){button.remove();enchantMarkerButtons.delete(key);}}
    for(const group of groups){
      const key=String(group.target.id);
      if(enchantMarkerButtons.has(key))continue;
      const identity=enchantIdentity(group.target),self=group.target.id===pending.attacker.id;
      const marker=createEnchantmentRecipientMarker({self,
        identity:{...identity,name:identity.name},
        onSelect:()=>focusEnchantmentRecipient(group.target.id)});
      enchantMarkerButtons.set(key,marker);enchantMarkerRoot.appendChild(marker);
    }
    const renderer=globalThis.CardTacticsRenderer;
    if(renderer?.scene&&enchantMarkerScene!==renderer.scene){
      if(enchantMarkerObserver&&enchantMarkerScene)enchantMarkerScene.onAfterRenderObservable.remove(enchantMarkerObserver);
      enchantMarkerScene=renderer.scene;
      enchantMarkerObserver=enchantMarkerScene.onAfterRenderObservable.add(updateEnchantmentMarkerPositions);
    }
    if(!desired.has(String(focusedEnchantRecipientId)))focusedEnchantRecipientId=String(pending.attacker.id);
    focusEnchantmentRecipient(focusedEnchantRecipientId);
    updateEnchantmentMarkerPositions();
  }
  function addActionButton(text,onClick,disabled=false,skill=null){
    const button=commandMenuUI.button(text,onClick,{disabled,inspectable:!!skill});
    // The same presenter is used in all three game modes.  Offline skills
    // additionally register their official hold-for-description handler.
    if(skill)inspectableSkillButtons.set(button,selected?UnitRuntimeEngine.skillForUnit(selected,skill):skill);
    return button;
  }
  function addCommandPanelClose(){commandMenuUI.close(()=>{commandPanelCollapsed=true;render();});}
  function renderCollapsedCommandButton(){skillBar.classList.add("command-panel-collapsed");}
  // Read-only attack forecast. The official TacticalEngine/BattleEngine remain
  // the sole owners of terrain, facing, hit, crit and damage formulas. Forced
  // outcomes are calculated on shallow unit copies, without RNG or mutation
  // of live facing/HP, and without dispatching engagement animations.
  function engagementForecast(attacker,defender,skill){
    if(!attacker?.alive||!defender?.alive||!attacker.character||!defender.character||!skill)return null;
    if(TacticalEngine.formationRule(attacker)||TacticalEngine.formationRule(defender)||SkillDatabase.passiveList(attacker.character.passives||[]).some(p=>p.packHunt))return officialEngagementForecast({map,attacker,defender,skill,units:units.filter(u=>u.team===TEAM.PLAYER||u.id===attacker.id||u.id===defender.id||TacticalEngine.teamCanIdentifyUnit(currentWorld(),TEAM.PLAYER,u,environmentState)),environmentState});
    const effective=effectiveSkill(attacker,skill);
    const estimate=(options)=>{const a={...attacker},d={...defender};TacticalEngine.faceToward(a,d);return TacticalEngine.resolve(map,a,d,effective,options).result;};
    const normal=estimate({forceHit:true,disableCrit:true});
    const critical=estimate({forceHit:true,forceCrit:true});
    const hp=Math.max(0,Number(defender.hp||0)),maxHp=Math.max(1,Number(defender.character.combat?.hp||hp||1));
    const pct=(n)=>Math.max(0,Math.min(100,Math.round(n)));
    const guaranteed=normal.guaranteedHit===true;
    const hit=guaranteed?100:pct(normal.hc),crit=pct(normal.cc);
    const type=normal.type;
    const extraNormal=BattleResolution.previewEnchantmentBonus(attacker,defender,effective)+BattleResolution.previewInherentBonus(attacker,defender,effective);
    const extraCrit=BattleResolution.previewEnchantmentBonus(attacker,defender,effective,{critical:true})+BattleResolution.previewInherentBonus(attacker,defender,effective,{critical:true});
    const baseDamage=Math.max(0,Number(normal.damage||0)+extraNormal);
    const physicalCriticalDamage=Math.max(0,Number(critical.damage||0)+extraNormal);
    const magicCriticalDamage=Math.max(0,Number(normal.damage||0)+extraCrit);
    const critDamage=Math.max(0,Number(critical.damage||0)+extraCrit);
    const methodOptions=BattleResolution.defenseMethods(defender).map(method=>{
      const rule=method.vs?.[type];
      if(!rule)return{id:method.id,label:method.name,valid:false};
      const blocked=method.method==='GUARD'&&effective?.weapon&&attackWeaponFor(attacker,effective)?.affixes?.includes('PHYSICAL_DEFENSE_IGNORE')&&method.artifact!==true;
      if(blocked)return{id:method.id,label:method.name,valid:false,bypassed:true};
      const successRate=Number.isFinite(Number(rule.chance))?pct(Number(rule.chance)):100;
      const reduction=method.method==='PARRY'?0:Number.isFinite(Number(rule.damageMultiplier))?Number(rule.damageMultiplier):1;
      const guardMultiplier=method.method==='GUARD'?Number(defender.character.modifiers?.guardMultiplier??1):1;
      const holyInherent=attackWeaponFor(attacker,effective)?.inherentMagic?.unblockable===true;
      const unblockedExtra=holyInherent?BattleResolution.previewInherentBonus(attacker,defender,effective):0;
      const reducedBase=baseDamage-unblockedExtra;
      const damageIfBlocked=Math.max(0,Math.round(reducedBase*(effective?.pureHoly?1:reduction*guardMultiplier)+unblockedExtra));
      return{id:method.id,label:method.name,valid:true,successRate,
        damageIfBlocked,damageIfFailed:baseDamage,
        hpAfterBlocked:Math.max(0,hp-damageIfBlocked)};
    });
    // ACTIVE_EVADE_PENALTY (=20) and graze are defined by BattleResolution.
    // Both outcomes must stay separate: full hits, half-damage grazes and misses.
    const evadeFull=pct(Math.max(0,normal.hc-20));
    const evadeGraze=evadeFull===100?0:pct(Math.max(0,normal.hc)-evadeFull);
    const evadeMiss=pct(100-evadeFull-evadeGraze);
    return{attackerId:attacker.id,defenderId:defender.id,hp,maxHp,hit,crit,
      normalDamage:baseDamage,physicalCriticalDamage,magicCriticalDamage,criticalDamage:critDamage,
      hpAfterNormal:Math.max(0,hp-baseDamage),hpAfterCritical:Math.max(0,hp-critDamage),
      attackType:type,guaranteed,evade:{full:evadeFull,graze:evadeGraze,miss:evadeMiss,
        grazeDamage:Math.round(Number(normal.damage||0)*.5)+BattleResolution.previewEnchantmentBonus(attacker,defender,effective,{grazeMultiplier:.5})+BattleResolution.previewInherentBonus(attacker,defender,effective,{grazeMultiplier:.5})},defenseMethods:methodOptions,
      note:'主攻一次命中；物理／附魔各自爆擊。正常／物理爆擊／附魔爆擊／雙爆預測由正式公式計算；護盾、後續連鎖依實際結算。'};
  }
  // The battlefield UI only supplies the chosen target. All action routing,
  // including engagement confirmation and pre-attack relocation, belongs to
  // TacticalActionController.prepareAttack. Do not classify skill mechanics here.
  function engagementOdds(attacker,defender,skill){if(!attacker?.character||!defender?.character||!skill)return null;const resolved=effectiveSkill(attacker,skill);const hit=Math.max(0,Math.min(100,Math.round(BattleEngine.hitChance(attacker.character,defender.character,resolved))));const actual=hit;return{hit:actual,evade:100-actual};}
  function engagementUnitPresentation(unit,attacker,defender,odds){const max=Math.max(1,Number(unit?.hallucination?unit.perceivedMaxHp??unit?.character?.combat?.hp??1:unit?.character?.combat?.hp||unit?.hp||1)),hp=Math.max(0,Number(unit?.hallucination?unit.perceivedHp??max:unit?.hp||0));return{id:unit.id,x:unit.x,y:unit.y,name:unit.character.name,shortName:shortName(unit.character.name),team:unit.team,hp,maxHp:max,hpPct:Math.max(0,Math.min(100,hp/max*100)),oddsLabel:!odds?"":unit===attacker?`命中率 ${odds.hit}%`:unit===defender?`迴避率 ${odds.evade}%`:""};}
  function engagementPresentation(){const attack=pendingEngagement||pendingEnemyAttack;if(!attack)return null;const {attacker,defender,skill}=attack;
    // Charge previews use the *planned* destination for hit/damage forecasts;
    // no live unit coordinate, moved flag, HP or MP is changed before confirm.
    const preview=attack.approachLanding?{...attacker,...attack.approachLanding}:attacker;
    const previewSkill=attack.approachLanding?{...skill,range:{min:1,max:1},approach:null,approachCommitted:true}:skill;
    const odds=engagementOdds(preview,defender,previewSkill),forecast=engagementForecast(preview,defender,previewSkill);const player=attacker.team===TEAM.PLAYER?attacker:defender.team===TEAM.PLAYER?defender:null;const enemy=player===attacker?defender:attacker;const model={mode,focusId:engagementFocusSerial,skillName:skill?.name||"交戰",
    attackerName:attacker?.character?.name||"敵方",defenderName:defender?.character?.name||"我方",
    attackType:skill?.attackType||null,element:skill?.element||null,forecast,
    attackerId:attacker?.id,defenderId:defender?.id,
    player:engagementUnitPresentation(player,attacker,defender,odds),
    enemy:engagementUnitPresentation(enemy,attacker,defender,odds),groups:[],actions:[]};const action=(id,label,disabled=false,payload=null)=>model.actions.push({id,label,disabled,payload});if(mode==="support-select"&&pendingEngagement){for(const {ally,skills} of pendingEngagement.candidates){model.groups.push({id:ally.id,title:`${ally.character.name}${ally.acted?"｜已完成主動行動":""}`,actions:[{id:"SUPPORT_NONE",label:"不支援",payload:{allyId:ally.id}},...skills.map(s=>({id:"SUPPORT_SKILL",label:`${supportSelection.get(ally.id)===s?"✓ ":""}${s.name}｜${resourceLabel(ally,s)}`,payload:{allyId:ally.id,skillId:s.id}}))]});}action("CONFIRM_ENGAGEMENT","開始交戰");action("BACK_SUPPORT","返回");return model;}if(!pendingEnemyAttack)return model;
    if(EffectEngine.linkedGuardian(defender,units)){
      action("GUARD_ACCEPT","生命連結自動援護｜確認承受");return model;
    }
    const prep=BattleResolution.prepareSingleTargetReaction({defender,attacker,attackSkill:skill,canUseSkill});prep.counterSkills=prep.counterSkills.filter(s=>TacticalEngine.canTarget(map,defender,attacker,s,environmentState));if(mode==="enemy-counter-select"){prep.counterSkills.forEach(s=>action("COUNTER_SKILL",`${s.name}｜射程 ${s.range.min}-${s.range.max}｜${resourceLabel(defender,s)}`,false,{skillId:s.id}));action("BACK_REACTION","返回");}else if(mode==="enemy-defense-select"){prep.defenseMethods.forEach(m=>action("DEFENSE_METHOD",`${m.name}｜${m.sourceName||m.method}`,false,{methodId:m.id}));action("BACK_REACTION","返回");}else if(mode==="enemy-guard-select"){guardCandidates().forEach(({guardian,profiles})=>action("GUARDIAN",`${guardian.character.name}｜${profiles.map(p=>p.name).join("／")}`,false,{guardianId:guardian.id}));action("BACK_GUARD","返回");}else if(mode==="enemy-guard-reaction"){const guardian=selectedGuardian;if(!guardian?.alive)return{...model,invalidGuardian:true};const guardianMethods=BattleResolution.guardProfiles(guardian);const counterSkills=BattleResolution.counterSkills({defender,attacker,attackSkill:pendingEnemyAttack?.skill,canUseSkill}).filter(s=>TacticalEngine.canTarget(map,defender,attacker,s,environmentState));if(!selectedGuardInterception){guardianMethods.forEach(m=>action("GUARD_METHOD",`${m.name}｜${m.sourceName||m.method}`,false,{methodId:m.id}));action("BACK_GUARD_METHOD","返回");}else{action("GUARD_ACCEPT","援護承受｜原目標不反擊");counterSkills.forEach(s=>action("GUARD_COUNTER",`原目標反擊｜${s.name}｜${resourceLabel(defender,s)}`,false,{skillId:s.id}));action("BACK_GUARD_INTERCEPTION","返回防禦方式");}}else{const guards=guardCandidates();action("REACTION_COUNTER","反擊",prep.counterSkills.length===0);action("REACTION_DEFENSE","防禦",prep.defenseMethods.length===0);if(prep.choices.includes("EVADE"))action("REACTION_EVADE","迴避");action("REACTION_GUARD","援護防禦",guards.length===0);}return model;}
  function handleEngagementUIAction(id,payload={}){if(engagementPlayback?.isActive())return;if(id==="SUPPORT_NONE"){supportSelection.delete(payload.allyId);render();return;}if(id==="SUPPORT_SKILL"){const entry=pendingEngagement?.candidates?.find(c=>c.ally.id===payload.allyId);const skill=entry?.skills?.find(s=>s.id===payload.skillId);if(skill)supportSelection.set(payload.allyId,skill);render();return;}if(id==="CONFIRM_ENGAGEMENT"){beginConfirmedEngagement();return;}if(id==="BACK_SUPPORT"){clearEngagement();mode="attack";render();return;}if(id==="REACTION_COUNTER"){chooseEnemyReaction("COUNTER");return;}if(id==="REACTION_DEFENSE"){chooseEnemyReaction("DEFENSE");return;}if(id==="REACTION_EVADE"){chooseEnemyReaction("EVADE");return;}if(id==="REACTION_GUARD"){mode="enemy-guard-select";render();return;}if(id==="BACK_REACTION"){pendingReactionType=null;mode="enemy-reaction";render();return;}if(id==="COUNTER_SKILL"){const skill=BattleResolution.counterSkills({defender:pendingEnemyAttack?.defender,attacker:pendingEnemyAttack?.attacker,attackSkill:pendingEnemyAttack?.skill,canUseSkill}).find(s=>s.id===payload.skillId);if(skill)executeEnemyAttack(BattleResolution.createReaction("COUNTER",{skill}));return;}if(id==="DEFENSE_METHOD"){executeEnemyAttack(BattleResolution.createReaction("DEFENSE",{methodId:payload.methodId}));return;}if(id==="GUARDIAN"){const guardian=units.find(u=>u.id===payload.guardianId&&u.alive);if(guardian)chooseGuardian(guardian);return;}if(id==="BACK_GUARD"){selectedGuardian=null;selectedGuardInterception=null;mode="enemy-reaction";render();return;}if(id==="GUARD_METHOD"){if(selectedGuardian){selectedGuardInterception=BattleResolution.createGuardInterception(selectedGuardian,payload.methodId);render();}return;}if(id==="BACK_GUARD_METHOD"){selectedGuardian=null;selectedGuardInterception=null;mode="enemy-guard-select";render();return;}if(id==="GUARD_ACCEPT"){executeEnemyAttack(null,selectedGuardInterception);return;}if(id==="GUARD_COUNTER"){const {attacker,defender}=pendingEnemyAttack||{};const skill=BattleResolution.counterSkills({defender,attacker,attackSkill:pendingEnemyAttack?.skill,canUseSkill}).find(s=>s.id===payload.skillId);if(skill)executeEnemyAttack(BattleResolution.createReaction("COUNTER",{skill}),selectedGuardInterception);return;}if(id==="BACK_GUARD_INTERCEPTION"){selectedGuardInterception=null;render();}}

  function itemEntries(unit){return globalThis.ItemRuntimeEngine?.list?.(unit)||[];}
  function groundItemEntries(unit){return globalThis.ItemInventoryEngine?.groundAt?.(unit.x,unit.y)||[];}
  function adjacentAllies(unit){return (units||[]).filter(other=>other?.alive&&other.id!==unit.id&&other.team===unit.team&&Math.abs(other.x-unit.x)+Math.abs(other.y-unit.y)<=1);}
  function useBattleItem(unit,payloadId){const result=ItemRuntimeEngine.use(unit,payloadId);if(!result?.ok){pushLog(`${unit.character.name}｜目前無法使用這個道具。`,"SYSTEM");render();return;}pushLog(`${unit.character.name} 使用「${result.item.name}」。`,"BATTLE");if(result.consumeAction){commitPendingMove(unit);finishUnit(unit,`使用「${result.item.name}」，行動結束。`);}else mode="item-menu";render();}
  function pickupBattleItem(unit,groundId){const item=ItemInventoryEngine.groundAt(unit.x,unit.y).find(entry=>entry.id===groundId),result=ItemRuntimeEngine.pickup(unit,groundId);pushLog(result?.ok?`${unit.character.name} 拾取「${ItemDatabase.get(item?.itemId)?.name||item?.itemId}」。`:`${unit.character.name} 無法拾取道具。`,result?.ok?"SYSTEM":"DETAIL");render();}
  function dropBattleItem(unit,payloadId){const entry=itemEntries(unit).find(x=>x.payload.id===payloadId),result=ItemRuntimeEngine.drop(unit,payloadId);pushLog(result?.ok?`${unit.character.name} 放下「${entry?.item?.name||"道具"}」。`:`${unit.character.name} 無法放下道具。`,result?.ok?"SYSTEM":"DETAIL");render();}
  function transferBattleItem(unit,payloadId,targetId){const entry=itemEntries(unit).find(x=>x.payload.id===payloadId),target=units.find(x=>x.id===targetId&&x.alive),result=ItemRuntimeEngine.transfer(unit,target,payloadId);pushLog(result?.ok?`${unit.character.name} 將「${entry?.item?.name||"道具"}」交給 ${target?.character?.name||"友軍"}。`:`${unit.character.name} 無法轉交道具。`,result?.ok?"SYSTEM":"DETAIL");render();}

  function requestCardReaction(incoming,center,options){
    if(pendingCardReaction||!options?.length)return Promise.resolve(null);
    return new Promise(resolve=>{
      const world={map,units,environmentState,fieldState:areaFields.state,round};
      const impact=CardPhaseController.reactionImpactTiles(world,incoming,center)
        .filter(t=>TacticalEngine.teamCanSee(map,units,TEAM.PLAYER,t,environmentState))
        .map(t=>({x:t.x,y:t.y,renderZ:Number(t.elevation||0)}));
      const pending={incoming,center:{x:center.x,y:center.y},options,impact,resolve,selectedCardId:null};
      pendingCardReaction=pending;
      pending.timer=setTimeout(()=>{if(pendingCardReaction===pending){finishCardReaction(null);pushLog("反應逾時，已放棄反應。","SYSTEM",{viewerTeam:TEAM.PLAYER});render();}},45000);
      render();
      // Focus once on the public declared area, never a private caster.
      if(impact.length)window.CardTacticsRenderer?.camera?.focusEngagement?.(impact,
        "card-reaction:"+(++engagementFocusSerial),{minZoom:1.0,maxZoom:1.5,screenLift:.13});
    });
  }
  function finishCardReaction(decision){
    const pending=pendingCardReaction;
    if(!pending)return false;
    pendingCardReaction=null;clearTimeout(pending.timer);
    pending.resolve(decision);return true;
  }
  function leaveCardReaction(){
    if(!pendingCardReaction)return false;
    enemyController?.reset?.();
    finishCardReaction(null);
    renderPanel();return true;
  }
  function renderPanel(){
    // PvP owns this SAME #skillBar while a server-authoritative match is
    // displayed; an offline render event may never replace online commands.
    if(document.body.dataset.battleMode==='PVP')return;
    if(engagementPlayback?.isActive()){
      dismissSkillInspection();
      skillBar.innerHTML="";
      skillBar.classList.remove("enemy-reaction-panel","command-panel-collapsed","engagement-overlay");
      skillBar.style.display="none";
      return;
    }
    skillBar.style.removeProperty("display");
    if(mode!=="enchant-weapon-select"&&enchantMenuCandidates.length)releaseEnchantmentMarkers();
    dismissSkillInspection();skillBar.innerHTML="";skillBar.classList.remove("enemy-reaction-panel","command-panel-collapsed","engagement-overlay");
    if(matchResult){finishCardReaction(null);return;}
    if(pendingCardReaction){
      skillBar.classList.add("enemy-reaction-panel");
      const pending=pendingCardReaction;
      commandMenuUI.heading("反應牌 | "+pending.incoming.name);
      commandMenuUI.heading("45 秒內選擇，逾時放棄反應");
      if(!pending.selectedCardId){
        for(const option of pending.options)addActionButton(CardDatabase.get(option.cardId).name+" | "+option.cost+" 水晶",()=>{pending.selectedCardId=option.cardId;render();});
      }else commandMenuUI.heading("點選防護罩中心");
      addActionButton("放棄反應",()=>{finishCardReaction(null);render();});
      return;
    }
    if(phase===PHASE.CARD){
      const pending=pendingPositiveDispel;
      if(pending?.card&&pending.card===pendingCard){
        const options=CardPhaseController.fieldSpellChoices({map,units,stage,round,environmentState,cardState},pending.card,TEAM.PLAYER,pending.tile);
        for(const buff of options)addActionButton("\u89e3\u9664\uff5c"+buff.name,()=>{
          pendingPositiveDispel=null;cardPhaseController.resolveAt(pending.card,pending.tile,{buffId:buff.id});render();
        });
        addActionButton("\u53d6\u6d88\u65bd\u653e",()=>{pendingPositiveDispel=null;cardPhaseController.cancel();render();});
      }
      return;
    }
    if(phase===PHASE.ENEMY){if(pendingEnemyAttack&&targetType(pendingEnemyAttack.skill)==="SINGLE"){commandPanelCollapsed=false;skillBar.classList.add("enemy-reaction-panel");const model=engagementPresentation();if(model?.invalidGuardian){selectedGuardian=null;selectedGuardInterception=null;mode="enemy-reaction";render();return;}window.TacticalUIController?.renderEngagement?.();}return;}
    if(phase!==PHASE.PLAYER||!selected)return;
    if(mode==="support-select"&&pendingEngagement){window.TacticalUIController?.renderEngagement?.();return;}
    if(selected.acted)return;
    if(mode==="positive-dispel-select"&&pendingPositiveDispel){
      addCommandPanelClose();
      const {actor,target,skill}=pendingPositiveDispel;
      for(const buff of EffectEngine.positiveBuffChoices(target))addActionButton(`解除｜${buff.name}`,()=>{
        if(!EffectEngine.positiveBuffChoices(target).some(entry=>entry.id===buff.id)){
          pushLog(`${skill.name}：原定解除的 Buff 已失效。`,"SYSTEM");render();return;
        }
        pendingPositiveDispel=null;
        if(!approachTargetForAttack(actor,target,skill)){
          pushLog(`${skill.name}：沒有合法施法位置。`,"SYSTEM");mode="attack";render();return;
        }
        actionController.executeEffectSkill(actor,target,skill,{buffId:buff.id});
      },false,skill);
      addActionButton("取消施放",()=>{pendingPositiveDispel=null;mode="attack";render();});return;
    }
    if(mode==="command"){
      if(commandPanelCollapsed){renderCollapsedCommandButton();return;}addCommandPanelClose();if(selected.moved&&actionController.pendingMove()?.unitId===selected.id)addActionButton("取消移動",cancelPendingMove);
      const capture=stage?.ruleset==="CORE_CAPTURE"&&canUnitCapture(selected)
        ?capturePointForUnit(selected):null;
      const commands={
        CAPTURE:()=>executeCapture(selected),
        ATTACK:()=>{selectedSkill=null;mode="attack-menu";render();},
        STATUS:()=>window.TacticalUIController?.openStatus?.(selected.id),
        ITEMS:()=>{mode="item-menu";render();},
        DIALOGUE:()=>{pushLog(`${selected.character.name}｜目前沒有可對話目標。`);render();},
        SPECIAL:()=>{selectedSkill=null;mode="special-menu";render();},
        WAIT:()=>{commitPendingMove(selected);finishUnit(selected,"待機，行動結束。",{waited:true});render();}
      };
      for(const entry of battleCommandEntries({capture,canAttack:selected.canAttack!==false}))
        addActionButton(entry.label,commands[entry.id]);
      const shield=globalThis.ColinShieldMobilityEngine;
      if(shield?.hasShield(selected)){
        if(selected.shieldPassengerId){
          const rider=units.find(u=>u.id===selected.shieldPassengerId);
          for(const tile of shield.dismountOptions(map,units,selected)){
            const direction=TacticalEngine.facingToward(selected,tile,selected.facing);
            addActionButton(`讓 ${rider?.character?.name||"友軍"} 下艇｜${({N:"北",E:"東",S:"南",W:"西"})[direction]}`,
              ()=>shieldBoardOrDismount(selected,{tile}));
          }
        }else{
          for(const ally of units.filter(u=>shield.canBoard(map,units,selected,u)))
            addActionButton(`搭載｜${ally.character.name}`,()=>shieldBoardOrDismount(selected,{passenger:ally}));
        }
      }
      return;
    }
    if(mode==="item-menu"||mode==="item-manage"){
      addCommandPanelClose();
      const items=itemEntries(selected).map(({payload,item})=>({
        payloadId:payload.id,name:item.name,usable:ItemRuntimeEngine.canUse(selected,payload.id)
      }));
      const ground=groundItemEntries(selected).map(entry=>({
        groundId:entry.id,name:ItemDatabase.get(entry.itemId)?.name||entry.itemId,
        usable:ItemRuntimeEngine.interactionAvailable(selected)
      }));
      const allies=mode==="item-manage"?adjacentAllies(selected).map(unit=>({
        unitId:unit.id,name:shortName(unit.character.name)
      })):[];
      for(const entry of battleItemMenuEntries({mode,items,ground,allies,
        interactionAvailable:ItemRuntimeEngine.interactionAvailable(selected)})){
        const handlers={
          USE:()=>useBattleItem(selected,entry.payloadId),
          PICKUP:()=>pickupBattleItem(selected,entry.groundId),
          OPEN_MANAGE:()=>{mode="item-manage";render();},
          DROP:()=>dropBattleItem(selected,entry.payloadId),
          TRANSFER:()=>transferBattleItem(selected,entry.payloadId,entry.targetUnitId),
          EMPTY:()=>{}
        };
        addActionButton(entry.label,handlers[entry.id],entry.disabled);
      }
      addActionButton("返回",()=>{mode=mode==="item-manage"?"item-menu":"command";render();});return;
    }
    if(mode==="enchant-weapon-select"){
      const pending=actionController.enchantmentSelection();
      if(!pending||pending.attacker.id!==selected.id)return;
      addActionButton("選擇友軍與武器（尚未扣 MP）",()=>{},true);
      syncEnchantmentMarkers(pending);
      for(const {target,weapons} of enchantRecipientGroups(pending)){
        const self=target.id===pending.attacker.id,identity=enchantIdentity(target);
        const label=self?"自己":`${identity.name} ${identity.mark}`;
        const header=addActionButton(label,()=>focusEnchantmentRecipient(target.id));
        header.dataset.enchantRecipient=String(target.id);
        header.style.cssText+=";text-align:left;border:1px solid #42566a;background:#132130;font-weight:bold;";
        const portrait=globalThis.VisualDatabase?.characterHudPortrait?.(target.character?.id||target.characterId);
        if(portrait){
          const img=document.createElement("img");img.src=new URL(portrait,document.baseURI).href;
          img.alt="";img.loading="lazy";
          img.style.cssText="width:26px;height:26px;object-fit:cover;object-position:50% 17%;border-radius:5px;float:left;margin-right:7px;";
          header.prepend(img);
        }
        for(const weapon of weapons){
          const btn=addActionButton(`　${enchantWeaponIcon(weapon.kind)} ${weapon.name}｜確認附魔`,()=>
            actionController.commitCandidateEnchantment(target.id,weapon.slot),false,pending.skill);
          btn.dataset.enchantRecipient=String(target.id);
          btn.addEventListener("pointerenter",()=>focusEnchantmentRecipient(target.id));
        }
      }
      focusEnchantmentRecipient(focusedEnchantRecipientId);
      addActionButton("取消附魔（未消耗 MP）",()=>actionController.cancelEnchantmentSelection());return;
    }
    if(mode==="enchant-followup"){
      const followup=actionController.enchantmentFollowup();
      if(!followup||followup.unitId!==selected.id)return;
      const skills=SkillDatabase.list(window.EffectEngine?EffectEngine.skillIds(selected):selected.character.skills)
        .map(s=>UnitRuntimeEngine.skillForUnit(selected,s)).filter(skill=>skill.weapon===followup.weaponSlot&&skill.target==="ENEMY"&&!skill.utilityAction&&(skill.targetType||"SINGLE")==="SINGLE");
      skills.forEach(skill=>{
        addActionButton(`攻擊｜${skill.name}`,()=>{
          if(!canUseSkill(selected,skill))return;
          selectedSkill=attackWithEnchantmentTargets(selected,skill);
          selectedSkillVariant=null;mode="attack";render();
        },!canUseSkill(selected,skill),skill);
      });
      addActionButton("取消攻擊並待機（保留附魔）",()=>actionController.cancelEnchantmentFollowup());return;
    }
    const memoryIds=new Set(EffectEngine.bloodMemorySkills(selected).map(skill=>skill.id));
    const allSkills=SkillDatabase.list(window.EffectEngine?EffectEngine.skillIds(selected):selected.character.skills).map(s=>UnitRuntimeEngine.skillForUnit(selected,s));
    // The current form is the authoritative SkillDatabase roster; form changes
    // live in a nested Magic > 變身 menu, never in a second custom battle UI.
    const flowAdd=(label,choose,{disabled=false,skill=null}={})=>addActionButton(label,choose,disabled,skill);
    if(mode==="form-menu"){
      if(commandPanelCollapsed){renderCollapsedCommandButton();return;}
      addCommandPanelClose();
      renderBattleSkillVariants({add:flowAdd,backLabel:"返回魔法",variants:allSkills.filter(skill=>skill.formChangeMenu).map(skill=>({
        id:skill.id,skill,name:`${skill.name}${skill.utilityAction?.form===UnitRuntimeEngine.currentForm(selected)?"（目前形態）":""}`,
        disabled:!canUseSkill(selected,skill),choose:()=>{selectedSkill=skill;selectedSkillVariant=null;prepareAttack(selected,selected,skill);}
      })),onBack:()=>{selectedSkill=null;mode="special-menu";render();}});return;
    }
    if(mode==="variant-menu"&&selectedSkill){
      if(commandPanelCollapsed){renderCollapsedCommandButton();return;}
      addCommandPanelClose();
      const parent=selectedSkill;
      renderBattleSkillVariants({add:flowAdd,variants:skillVariants(parent).map(variant=>({
        id:variant.id,name:variant.name,skill:resolvedSkill(parent,variant),choose:()=>{
          if(executeSelfUtilityVariant(selected,parent,variant))return;
          selectedSkillVariant=variant;pendingAreaAim=null;
          selectedSkill=attackWithEnchantmentTargets(selected,resolvedSkill(parent,variant));
          const step=battleSkillStep({fixedArea:TacticalEngine.isFixedAreaSkill(selectedSkill),
            enchantment:selectedSkill?.utilityAction?.type==="ENCHANT_WEAPON",tile:targetType(selectedSkill)!=="SINGLE"});
          if(step==="enchantment"){actionController.beginEnchantment(selected,selectedSkill);return;}
          mode=step==="fixed-area"?"self-area-confirm":step==="tile"?"map-target":"attack";render();
        }
      })),onBack:()=>{selectedSkill=null;selectedSkillVariant=null;mode=parent.category==="ATTACK"?"attack-menu":"special-menu";render();}});
      return;
    }
    if(mode==="copy-skill-select"&&pendingCopySkill){
      pendingCopySkill.options.forEach(skill=>addActionButton(`${skill.name}｜血能 ${UnitRuntimeEngine.bloodMemoryCost(skill)}`,()=>{
        EffectEngine.rememberBloodSkill(pendingCopySkill.attacker,skill.id,pendingCopySkill.target);
        pushLog(`${pendingCopySkill.attacker.character.name} 記下「${skill.name}」的血液記憶。`,"BATTLE");
        const actor=pendingCopySkill.attacker;pendingCopySkill=null;finishActiveSkill(actor);
      },false,skill));
      addActionButton("略過本次血液記憶",()=>{const actor=pendingCopySkill.attacker;pendingCopySkill=null;finishActiveSkill(actor);});return;
    }
    if(mode==="attack-menu"||mode==="special-menu"||mode==="blood-memory-menu"){
      if(commandPanelCollapsed){renderCollapsedCommandButton();return;}
      addCommandPanelClose();
      for(const folder of battleSkillFolders({mode,memoryCount:selected._bloodAwakened?memoryIds.size:0,
        hasForms:!!UnitRuntimeEngine.currentForm(selected)}))
        addActionButton(folder.label,()=>{mode=folder.id==="forms"?"form-menu":"blood-memory-menu";render();});
    renderBattleSkillFlow({skills:allSkills.filter(skill=>!skill.formChangeMenu),mode,memoryIds,add:flowAdd,
      optionFor:skill=>({range:TacticalEngine.range(skill),resourceLabel:resourceLabel(selected,skill),
        hasLegalTarget:skill.targeting?.treeProximity&&canUseSkill(selected,skill)
          ?actionController.targetableEntities(selected,skill).length>0:undefined,
        disabled:!canUseSkill(selected,skill),choose:()=>{
          selectedSkill=attackWithEnchantmentTargets(selected,skill);selectedSkillVariant=null;pendingAreaAim=null;
          const step=battleSkillStep({variants:skillVariants(skill).length>0,
            fixedArea:TacticalEngine.isFixedAreaSkill(selectedSkill),self:skill.target==="SELF"&&targetType(skill)==="SINGLE",
            enchantment:skill.utilityAction?.type==="ENCHANT_WEAPON",tile:targetType(skill)!=="SINGLE"});
          if(step==="self"){prepareAttack(selected,selected,skill);return;}
          if(step==="enchantment"){actionController.beginEnchantment(selected,skill);return;}
          mode=step==="variants"?"variant-menu":step==="fixed-area"?"self-area-confirm":step==="tile"?"map-target":"attack";render();
        }}),onBack:()=>{selectedSkill=null;mode=mode==="blood-memory-menu"?"special-menu":"command";render();}});
    return;}
    if(mode==="self-area-confirm"&&selectedSkill){
      const actor=selected,skill=selectedSkill,cells=actionController.previewSkillArea(actor,skill)?.tiles||[];
      renderBattleSkillAim({skill,count:cells.length,area:true,add:flowAdd,cancel:backFromTargeting,confirm:canUseSkill(actor,skill)?()=>{
        if(mode!=="self-area-confirm"||selected!==actor||selectedSkill!==skill||actor.acted||actor.waited||!canUseSkill(actor,skill))return;
        // Leave the read-only mode before invoking the official self action.
        mode="attack";prepareAttack(actor,actor,skill);
      }:null});return;
    }
    if((mode==="map-target"||mode==="attack")&&selectedSkill){
      if(mode==="map-target"&&TacticalEngine.isAreaAimSkill(selectedSkill)){
        const actor=selected,skill=selectedSkill,data=areaAimData(actor,skill),{legalTiles,footprint}=data;
        if(!pendingAreaAim||!legalTiles.some(t=>t.x===pendingAreaAim.x&&t.y===pendingAreaAim.y)||!footprint(pendingAreaAim).length)
          pendingAreaAim=TacticalEngine.defaultAreaAim(actor,legalTiles,t=>footprint(t).length>0);
        const aim=pendingAreaAim;
        const cells=aim?footprint(aim):[];
        areaAimConfirmButton=renderBattleSkillAim({skill,count:cells.length,area:true,drag:true,add:flowAdd,
          heading:text=>commandMenuUI.heading(text),cancel:()=>{pendingAreaAim=null;backFromTargeting();},confirm:()=>{
            const center=pendingAreaAim;
            if(mode!=="map-target"||selected!==actor||selectedSkill!==skill||areaAimCache!==data||!center)return;
            const liveLegal=mapTargetTiles(actor,skill);
            if(actor.acted||actor.waited||!canUseSkill(actor,skill)||!liveLegal.some(t=>t.x===center.x&&t.y===center.y)||!actionController.aimedAreaTiles(actor,skill,center,{legalTiles:liveLegal}).length){pendingAreaAim=null;render();return;}
            pendingAreaAim=null;executeMapSkill(actor,center,skill);
        }});return;
      }
      if(actionController.enchantmentFollowup()?.unitId===selected.id){
        addActionButton("返回攻擊選擇",backFromTargeting);
        addActionButton("取消攻擊並待機（保留附魔）",()=>actionController.cancelEnchantmentFollowup());
      }else renderBattleSkillAim({add:flowAdd,cancel:backFromTargeting});
      return;
    }
  }

  resetMap.onclick=()=>{if(geminiSession?.enabled)geminiPreparationScreen().then(()=>resetBattle());else resetBattle();};
  battleContext=createBattleContext();if(!window.TacticalActionController?.create)throw new Error("TacticalActionController is not loaded.");const actionController=window.TacticalActionController.create(battleContext);
  const {attackPlanForTarget,targetableEntities,targetRangeTiles,environmentTargetTiles,executeEnvironmentTargetSkill,approachTargetForAttack,resolveDirectTargetAttack,mapTargetTiles,executeMapSkill,beginPendingMove,commitPendingMove,cancelPendingMove,backFromTargeting,finishActiveSkill,executeEffectSkill,approachForSkill,prepareAttack,confirmEngagement,executeEngagement}=actionController;
  if(!window.BattlePresentationController?.create)throw new Error("BattlePresentationController is not loaded.");presentationController=window.BattlePresentationController.create({TEAM,PHASE,state:presentationState,targetType,targetableEntities,targetRangeTiles,mapTargetTiles:wingTargetTiles,environmentTargetTiles,unitAt:presentationUnitAt,coreAt:presentationCoreAt,effectiveSkill});
  if(!window.BattleObjectiveController?.create)throw new Error("BattleObjectiveController is not loaded.");objectiveController=window.BattleObjectiveController.create({state:()=>({stage,stageState,round,units,cores,cardState,enemyCardState,matchResult}),
    pendingMoveUnitId:()=>actionController.pendingMove()?.unitId??null,
    canCheckExhaustion:()=>!pendingCard&&!pendingEngagement&&!pendingEnemyAttack&&!engagementPlayback?.isActive(),
    hasPendingRecovery:owner=>[...(areaFields.state?.persistentAreas||[]),...(areaFields.state?.sanctuaries||[])]
      .some(field=>field.team===(owner==="PLAYER"?TEAM.PLAYER:TEAM.ENEMY)),
    setMatchResult:value=>{matchResult=value;phase=PHASE.ENDED;},onMatchEnd:(value,reason)=>{window.dispatchEvent(new CustomEvent("cardtactics:solo-finish"));clearSelection();clearEnemyReaction();if(reason==="BOSS_DEFEATED")pushLog("遠古紅龍已遭擊殺，屠龍方獲勝。","SYSTEM",{public:true});
    if(stage?.id==="campaign_palace_escape"&&value==="VICTORY"){
      pushLog("德蘭與西渠守備隊留在門內斷後，只有瑟坦逃出皇宮。","SYSTEM");
      window.dispatchEvent(new CustomEvent("cardtactics:campaign-cleared",{detail:{stageId:stage.id}}));
    }
    if(stage?.escort&&value==="VICTORY"){
      pushLog("水閘落下前，最後一人登上拖船。","SYSTEM");
      window.dispatchEvent(new CustomEvent("cardtactics:campaign-cleared",{detail:{stageId:stage.id}}));
    }
    if(reason==="BATTLE_EXHAUSTED")pushLog("可作戰兵力與增援已耗盡。","SYSTEM",{public:true});
    pushLog(`Round ${round}｜${value}｜${value==="DRAW"?"雙方平手":value==="VICTORY"?"關卡目標已達成":"關卡目標失敗"}。`,"SYSTEM");}});
  if(!window.EncounterRewardEngine?.create)throw new Error("EncounterRewardEngine is not loaded.");encounterRewards=window.EncounterRewardEngine.create({playerCardState:()=>cardState,pushLog});
  if(!window.DeathLifecycleEngine?.create)throw new Error("DeathLifecycleEngine is not loaded.");deathLifecycle=window.DeathLifecycleEngine.create({stageEvent,round:()=>round,units:()=>units,cardStateFor:unit=>unit.team===TEAM.PLAYER?(perceptionState.session?.defeatCards?.[0]||cardState):unit.team===TEAM.ENEMY?(perceptionState.session?.defeatCards?.[1]||enemyCardState):null,deathScope:()=>perceptionState.session,allowRewards:()=>!perceptionState.session?.active,pushLog,encounterRewardContext:()=>({playerCardState:()=>cardState,enemyCardState:()=>enemyCardState}),onDefeated:()=>{},onFinalized:()=>checkMatchEnd({allowExhaustion:false})});
  if(!window.BattleCoreCaptureController?.create)throw new Error("BattleCoreCaptureController is not loaded.");coreCaptureController=window.BattleCoreCaptureController.create({TEAM,state:()=>({stage,units,cores}),pushLog,checkMatchEnd,commitPendingMove:unit=>commitPendingMove(unit),stageEvent,onCaptureComplete:()=>{mode="inspect";if(!maybeAutoEndPlayerTurn()){window.dispatchEvent(new CustomEvent("cardtactics:state"));render();}}});
  if(!window.BattleEnvironmentController?.create)throw new Error("BattleEnvironmentController is not loaded.");environmentController=window.BattleEnvironmentController.create({TEAM,state:()=>({map,units,environmentState,round}),living,pushLog,handleDefeated,stageEvent,damageUnitFlat});
  if(!window.TacticalEnemyController?.create)throw new Error("TacticalEnemyController is not loaded.");enemyController=window.TacticalEnemyController.create(battleContext);
  if(!window.CardPhaseController?.create)throw new Error("CardPhaseController is not loaded.");cardPhaseController=window.CardPhaseController.create({TEAM,PHASE,state:()=>({map,units,stage,round,phase,matchResult,cardState,enemyCardState,pendingCard,environmentState,cores,fieldState:areaFields.state}),autoReactToCard:true,canEndPhase:()=>!tutorialCardLocked(),
  allowCard:card=>!tutorialCardLocked()||(tutorial.step==="deploy"&&campaignBeat(tutorial,stage).cards.includes(card?.id)),
  afterDeployment:onTutorialDeployment,setPhase:value=>{phase=value;},getPendingCard:()=>pendingCard,setPendingCard:value=>{pendingCard=value;if(pendingPositiveDispel?.card&&pendingPositiveDispel.card!==value)pendingPositiveDispel=null;},activateSmoke,clearSelection,pushLog,render,emitState:()=>window.dispatchEvent(new CustomEvent("cardtactics:state")),onUnitCreated:unit=>{
    onUnitCreated(unit);
    if(unit?.team===TEAM.PLAYER&&unit.cardId)
      window.dispatchEvent(new CustomEvent("cardtactics:solo-deploy",{detail:{character:unit.character?.id}}));
  },resetActions,maybeAutoEndPlayerTurn,unitAt,createUnit:(id,team,characterId,x,y)=>createUnit(id,team,characterId,x,y),nextUnitId:()=>`pc${unitSerial++}`,aoeTiles,applyForcedMovement,damageUnitFlat,applyEnvironmentHazardToUnit,resolveEnvironmentEvents,logEnvironmentEvent,checkMatchEnd,handleDefeated});

  function debugEmit(){render();window.dispatchEvent(new CustomEvent("cardtactics:state"));return true;}
  function debugSetWeather(weather,duration=5,{applyPulse=true}={}){
    if(!environmentState||!map||!EnvironmentEngine.WEATHER?.[weather])return false;
    const turns=Math.max(0,Math.min(99,Math.floor(Number(duration)||0)));
    // The battle test console still uses applyPulse=true; the hydrology lab may
    // opt into card-equivalent applyPulse=false (the first rain arrives on tick).
    const events=EnvironmentEngine.setWeather(environmentState,weather,map,{duration:turns,applyPulse:applyPulse!==false})||[];
    events.forEach(logEnvironmentEvent);
    resolveEnvironmentEvents(events,{reason:"Battle Test Console 氣候切換"});
    pushLog(`TEST｜氣候切換為 ${weather}｜${turns} 回合｜${applyPulse===false?"卡牌式：下次環境回合才降雨":"即時環境脈衝"}。`,"SYSTEM");
    return debugEmit();
  }
  function debugAdvanceEnvironmentTurns(count=1){
    if(!map||!environmentState||matchResult||perceptionState.session?.active)return false;
    const steps=Math.max(1,Math.min(10,Math.floor(Number(count)||1)));
    // Exactly the same environment path used by beginPlayerTurn(). Do not
    // fabricate Q/D, skip weatherPulse(), or run the enemy tactical phase.
    for(let i=0;i<steps;i++){
      applyEnvironmentHazards({reason:"TEST LAB 環境回合"});
      EnvironmentEngine.tick(environmentState);
      resolveWeatherEvents();
      debugEnvironmentSteps++;
      pushLog(`TEST LAB｜環境回合 +1｜累計 ${debugEnvironmentSteps}｜天氣 ${environmentState.weather||"CLEAR"}。`,"SYSTEM");
      if(matchResult)break;
    }
    return debugEmit();
  }
  function debugSetTimeOfDay(value){
    if(!environmentState||!globalThis.EnvironmentEngine?.setTimeOfDay)return false;
    EnvironmentEngine.setTimeOfDay(environmentState,value);
    EffectEngine.syncConditionalPassives(units,environmentState,{map});
    pushLog(`TEST｜日夜切換為 ${environmentState.timeOfDay}。`,"SYSTEM");
    return debugEmit();
  }
  function debugSetMoonlight(moonlight){
    if(!environmentState||!globalThis.EnvironmentEngine?.setMoonlight)return false;
    if(!EnvironmentEngine.setMoonlight(environmentState,moonlight))return false;
    pushLog(`TEST｜世界月相改為 ${environmentState.moonPhase}（月光 ${environmentState.moonlight}）。`,"SYSTEM");
    return debugEmit();
  }
  function debugSetWind(direction="CALM",strength=0){if(!environmentState||!globalThis.EnvironmentEngine?.setWind)return false;const vector=EnvironmentEngine.windVector?.(direction)||{x:0,y:0};const requested=String(direction||"CALM").toUpperCase(),value=requested==="CALM"?{x:0,y:0,strength:0}:{...vector,strength:Math.max(0,Math.min(Number(EnvironmentEngine.WIND_SCALE?.MAX||8),Number(strength||0)))};const wind=EnvironmentEngine.setWind(environmentState,value);if(!wind)return false;pushLog(`TEST｜風況切換為 ${EnvironmentEngine.windLabel?.(wind)||requested}。`,"SYSTEM");return debugEmit();}
  function debugApplyEnvironmentForce(x,y,force){x=Number(x);y=Number(y);force=String(force||"").toUpperCase();const tile=TacticalEngine.tile(map,x,y);if(!tile||!EnvironmentEngine.FORCE?.[force])return false;const events=EnvironmentEngine.apply({map,state:environmentState,x,y,forces:[force]})||[];events.forEach(logEnvironmentEvent);resolveEnvironmentEvents(events,{reason:`Battle Test Console ${force}`});pushLog(`TEST｜(${x},${y}) 套用環境力 ${force}。`,"SYSTEM");return debugEmit();}
  function debugClearTileEffects(x,y){x=Number(x);y=Number(y);const tile=TacticalEngine.tile(map,x,y);if(!tile||!environmentState)return false;environmentState.effects?.delete?.(`${x},${y}`);pushLog(`TEST｜清除 (${x},${y}) 的暫時環境效果。`,"SYSTEM");return debugEmit();}
  function debugGiveCard(cardId,owner="PLAYER"){const card=CardDatabase.get(cardId);if(!card)return false;const target=String(owner).toUpperCase()==="ENEMY"?enemyCardState:cardState;if(!target?.zones?.hand)return false;target.zones.hand.push(card.id);const required=Math.max(0,Number(card.cost||0));target.maxCrystals=Math.max(Number(target.maxCrystals||0),required,10);target.crystalCapacity=Math.max(Number(target.crystalCapacity||0),required,10);target.crystals=Math.max(Number(target.crystals||0),required,10);pushLog(`TEST｜${String(owner).toUpperCase()==="ENEMY"?"敵方":"我方"}手牌加入「${card.name}」。`,"SYSTEM");return debugEmit();}
  function debugSpawnCharacterCard(cardId,owner="ENEMY",x=0,y=0){const card=CardDatabase.get(cardId);if(!CardDatabase.isCharacter(card))return false;x=Number(x);y=Number(y);const tile=TacticalEngine.tile(map,x,y);if(!tile||unitAt(x,y))return false;const requested=String(owner).toUpperCase(),team=requested==="PLAYER"?TEAM.PLAYER:requested==="NEUTRAL"?TEAM.NEUTRAL:TEAM.ENEMY;const prefix=team===TEAM.PLAYER?"tp":team===TEAM.NEUTRAL?"tn":"te";let id;do{id=`${prefix}${unitSerial++}`;}while(units.some(unit=>unit.id===id));const unit=UnitRuntimeEngine.createFromCard({id,team,card,x,y,map});if(!unit)return false;unit.cardId=card.id;unit.deployedRound=round;unit.moved=false;unit.acted=false;unit.waited=false;units.push(unit);onUnitCreated(unit);applyEnvironmentHazardToUnit(unit,{reason:"Battle Test Console 生成",waterTrigger:"ENTER"});pushLog(`TEST｜${team===TEAM.PLAYER?"我方":team===TEAM.NEUTRAL?"中立":"敵方"}生成「${card.name}」於 (${x},${y})。`,"SYSTEM");return debugEmit();}
  function debugMoveUnit(unitId,x,y){const unit=units.find(candidate=>candidate.id===unitId&&candidate.alive);x=Number(x);y=Number(y);const tile=TacticalEngine.tile(map,x,y),occupant=unitAt(x,y);if(!unit||!tile||(occupant&&occupant.id!==unit.id)||!TacticalEngine.canOccupyFootprint(map,units,unit,x,y,{ignoreElevation:true}))return false;unit.x=x;unit.y=y;if(globalThis.VerticalMobilityEngine?.syncUnit)VerticalMobilityEngine.syncUnit(unit,tile);else unit.z=Number(TacticalEngine.elevation(tile)||0);pushLog(`TEST｜${unit.character.name} 移動至 (${x},${y})。`,"SYSTEM");return debugEmit();}
  function debugState(){return{moonPhase:environmentState?.moonPhase||"FIRST_QUARTER",moonlight:environmentState?.moonlight||"PARTIAL",timeOfDay:environmentState?.timeOfDay||"DAY",weather:environmentState?.weather||"CLEAR",weatherTurnsRemaining:environmentState?.weatherTurnsRemaining??null,climate:globalThis.EnvironmentEngine?.climateSnapshot?.(environmentState)??null,environmentSteps:debugEnvironmentSteps,round,wind:globalThis.EnvironmentEngine?.climateSnapshot?.(environmentState)?.wind||null,map:{width:map?.width||0,height:map?.height||0},units:(units||[]).filter(unit=>unit.alive).map(unit=>({id:unit.id,name:unit.character?.name||unit.id,team:unit.team,x:unit.x,y:unit.y,z:unit.z,stealthed:!!globalThis.EffectEngine?.isStealthed?.(unit),items:globalThis.ItemRuntimeEngine?.list?.(unit).map(entry=>entry.item.id)||[]}))};}
  window.CardTacticsRuntime={getEnvironmentState:()=>environmentState,sanctuaryProtects,magicBarrierProtects:(unit,source,targetCell)=>magicBarrierProtectsUnit(areaFields.state,round,unit,source,targetCell),getSanctuaries:()=>sanctuaries.map(f=>({id:f.id,center:{...f.center},mode:f.mode,team:f.team,ticksRemaining:f.ticksRemaining})),getCardState:()=>cardState,getEnchantmentSelection:()=>{
    const pending=actionController?.enchantmentSelection?.();
    return pending?{casterId:pending.attacker.id,focusedRecipientId:focusedEnchantRecipientId,
      candidates:enchantRecipientGroups(pending).map(({target,weapons})=>({unitId:target.id,...enchantIdentity(target),
        weaponSlots:weapons.map(weapon=>weapon.slot),waited:!!target.waited}))}:null;
  },getEnemyCardState:()=>enemyCardState,getEnemyPresentation:()=>({...enemyView}),getBattleMap:()=>presentationWorld().map,getBattleSnapshot:()=>presentationController.battleSnapshot(),clickBattleTile,aimBattleTile,getStage:()=>presentationWorld().stage,getCores:()=>presentationWorld().cores.map(core=>({...core})),getPhase:()=>phase,getCampaignEscort:()=>{const e=stageState?.escort;return e?{count:e.rescued.size,required:e.required,deadline:e.deadline}:null;},getCampaignGuide:tutorialGuide,tutorialNextLine,tutorialSkipDeployment,getPendingCard:()=>pendingCard,getBattleLog:(type=null)=>({active:logState.active,entries:BattleLog.list(logState,type||logState.active).map(entry=>({...entry}))}),getEngagementPresentation:engagementPresentation,handleEngagementUIAction,setBattleLogTab:type=>{BattleLog.setActive(logState,type);window.dispatchEvent(new CustomEvent("cardtactics:log"));},getActionMenuAnchor:()=>phase===PHASE.PLAYER&&selected&&!commandPanelCollapsed&&mode!=="support-select"?{x:selected.x,y:selected.y}:null,getInspectedUnitPresentation:()=>{const s=presentationWorld(),unit=inspectedTile?s.units.find(candidate=>candidate.alive&&(candidate.x===inspectedTile.x&&candidate.y===inspectedTile.y||candidate.boss&&TacticalEngine.occupiesCell(candidate,inspectedTile.x,inspectedTile.y))):selected;return presentationController.unitPresentation(unit||selected);},getInspectedTilePresentation:()=>{const w=presentationWorld(),tile=inspectedTile?TacticalEngine.tile(w.map,inspectedTile.x,inspectedTile.y):null;return tile?TileInspectionPresentation.create({map:w.map,environmentState:w.environmentState,tile}):null;},playCard:(cardId,graveyardCardId)=>cardPhaseController.select(cardId,graveyardCardId),canPlayCard:cardId=>cardPhaseController.canResolve(CardDatabase.get(cardId)),hasPlayableCard:()=>cardPhaseController.hasPlayableCard(),maybeAutoEndCardPhase:()=>cardPhaseController.maybeAutoEnd(),endCardPhase:()=>cardPhaseController.end(),cancelCard:()=>cardPhaseController.cancel(),endPlayerTurn,selectNextAvailableUnit,refresh:render,resetBattle,leaveCardReaction,prepareGeminiMatch:geminiPreparationScreen,clearGeminiMatch:()=>{geminiSession=null;
    if(window.CardTacticsBattleSetup)delete window.CardTacticsBattleSetup.enemyDeck;},isHallucinated:()=>!!perceptionState.session?.active,debug:Object.freeze({state:debugState,setWeather:debugSetWeather,setTimeOfDay:debugSetTimeOfDay,setMoonlight:debugSetMoonlight,advanceEnvironmentTurns:debugAdvanceEnvironmentTurns,setWind:debugSetWind,applyEnvironmentForce:debugApplyEnvironmentForce,clearTileEffects:debugClearTileEffects,giveCard:debugGiveCard,spawnCharacterCard:debugSpawnCharacterCard,moveUnit:debugMoveUnit,hallucination:()=>perceptionState.session?{active:true,team:perceptionState.session.team,pending:Object.keys(perceptionState.pending)}:{active:false,pending:Object.keys(perceptionState.pending)}})};
  resetBattle();
})();
