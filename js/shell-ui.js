import {scheduleOfflineOpeningWarm} from "./offline-opening-native-warm.js";
import {VOLCANO} from "./map-database.js";
import {UnitHudOverlay} from "./unit-hud-overlay.js?v=20261205-crystal-pendant";
const $=id=>document.getElementById(id);
import {observeSkillIcons,releaseSkillIcons,itemIconMarkup} from "./battle-command-menu-ui.js";

export class ShellUI{
  constructor(runtime,renderer){
    this.runtime=runtime;this.renderer=renderer;this.screens=[...document.querySelectorAll(".game-screen")];
    this.deck=[...globalThis.DeckEngine.getActive()];this.activeGroup=globalThis.PackDatabase.list()[0]?.id||null;
    this.deckReturn="menuScreen";this.deckCanDeploy=false;this.activeShopPack=globalThis.PackDatabase.products?.({season:"TEST_SEASON"})?.[0]?.id||null;
    this.shopMode="PACK";this.geminiWanted=false;this.startingBattle=false;this.pvp=null;this.coopAvailability="unknown";this.prepSelectedKey=null;this.cardInspector=null;this.cardInspectorOrigin=null;
  }
  attachPvp(controller){this.pvp=controller;}
  show(id){this.pvp?.closeChat?.({restoreFocus:false});this.closeBattleSettings();if(this.battleOptions)this.battleOptions.open=false;if(id!=="deckScreen"&&id!=="shopScreen")this.closeCardPreview({restoreFocus:false});if(id!=="battleScreen"&&$("battleScreen")?.classList.contains("active")&&document.body.dataset.battleMode!=="PVP")this.runtime?.leaveCardReaction?.();this.screens.forEach(s=>s.classList.toggle("active",s.id===id));if(id==="battleScreen")requestAnimationFrame(()=>{
      if(!$("battleScreen")?.classList.contains("active"))return;
      // Scene startup is lazy; the registered event creates it on first entry.
      if(this.renderer){this.renderer.resize();this.renderer.resetView();}
      window.dispatchEvent(new CustomEvent("cardtactics:battle-screen-enter"));
    });}
  validDeck(){const result=globalThis.DeckEngine.validate(this.deck);if(!result.valid){alert(result.errors.join("\n"));return false;}return true;}
  bind(){
    globalThis.CardTacticsHeroCard?.ensureStyles?.();
    $("pressStart").onclick=()=>this.show("menuScreen");$("menuCampaign").onclick=()=>this.show("campaignScreen");$("menuVersus").onclick=()=>{
      this.updateVersusMeta();this.show("versusScreen");
      if($("versusMode")?.value==="PVE")void this.refreshCoopAvailability();
    };$("menuCards").onclick=()=>this.openDeck({from:"menuScreen",deploy:false});$("menuShop").onclick=()=>{this.renderShop();this.show("shopScreen")};$("menuSave").onclick=()=>this.show("saveScreen");$("menuSettings").onclick=()=>this.show("settingsScreen");
    document.querySelectorAll("[data-back]").forEach(b=>b.onclick=()=>this.show(b.dataset.back));
    $("campaignPrototype").onclick=()=>{this.geminiWanted=false;this.openDeck({from:"campaignScreen",deploy:true})};
    $("campaignPalaceEscape").onclick=()=>this.startCampaignStage("campaign_palace_escape");
    $("versusAi").onclick=()=>{this.geminiWanted=false;this.openDeck({from:"versusScreen",deploy:true})};
    const geminiButton=document.createElement("button");geminiButton.id="versusGemini";geminiButton.type="button";geminiButton.className="primary-button";
    geminiButton.textContent="VS Gemini｜AI 指揮官";geminiButton.onclick=()=>{this.geminiWanted=true;this.openDeck({from:"versusScreen",deploy:true})};
    $("versusAi").insertAdjacentElement("afterend",geminiButton);
    $("versusPvp").onclick=()=>this.pvp?.openLobby(this.versusScenario());
    for(const id of ["versusMode","versusPartner","versusMapTheme","versusMapSize","versusPartySize","versusHumanSeats"]){
      if($(id))$(id).onchange=()=>{
        this.updateVersusMeta();
        if(id==="versusMode"&&$(id).value==="PVE")void this.refreshCoopAvailability();
      };
    }
    $("deckBack").onclick=()=>this.show(this.deckReturn);
    $("autoDeck").onclick=()=>this.replaceDeck(globalThis.DeckEngine.autoBuild(this.activeGroup));
    $("applyDeck").onclick=()=>{if(!this.validDeck())return;globalThis.DeckEngine.setActive(this.deck);this.renderDeck()};
    $("saveDeck").onclick=()=>{if(!this.validDeck())return;const n=prompt("牌組名稱",globalThis.PackDatabase.get(this.activeGroup)?.name||"我的牌組");if(n)globalThis.DeckEngine.save(n,this.deck)};
    $("loadDeck").onclick=()=>{const names=Object.keys(globalThis.DeckEngine.saved());if(!names.length){alert("目前沒有已儲存牌組。");return}const n=prompt(`輸入牌組名稱：\n${names.join("\n")}`,names[0]);if(n)this.replaceDeck(globalThis.DeckEngine.load(n))};
    $("deployDeck").onclick=()=>this.openPreparation();$("prepBack").onclick=()=>this.show("deckScreen");$("startPreparedBattle").onclick=()=>this.startBattle();$("battleBack").onclick=()=>this.pvp?.isBattleActive()?this.pvp.backToLobby():this.show(globalThis.StageDatabase?.get(globalThis.CardTacticsBattleSetup?.stageId)?.mode==="CAMPAIGN"?"campaignScreen":"menuScreen");
    this.bindHealthBarSetting();
    this.bindBattleOptions();
    document.querySelectorAll("[data-shop-mode]").forEach(b=>b.onclick=()=>{this.shopMode=b.dataset.shopMode;this.renderShop()});
    document.addEventListener("keydown",event=>{if(event.key!=="Escape"||!this.cardInspector)return;const info=this.cardInspector.querySelector(".hero-info-overlay");if(info){releaseSkillIcons(info);info.remove();}else this.closeCardPreview();});
    if(new URLSearchParams(globalThis.location?.search||"").get("mode")==="cooptest")$("versusMode").value="PVE";
    this.updateVersusMeta();this.show("titleScreen");
  }
  bindHealthBarSetting(){
    const panel=$("settingsScreen")?.querySelector(".settings-panel");
    if(!panel||$("unitHealthBarsToggle"))return;
    const label=document.createElement("label"),title=document.createElement("span"),input=document.createElement("input");
    title.textContent="角色地面血量環（點選時）";input.id="unitHealthBarsToggle";input.type="checkbox";
    input.checked=UnitHudOverlay.healthBarsEnabled();
    input.addEventListener("change",()=>UnitHudOverlay.setHealthBarsEnabled(input.checked));
    label.append(title,input);panel.insertBefore(label,panel.querySelector(".audio-diagnostics"));
  }
  bindBattleOptions(){
    const back=$("battleBack"),screen=$("settingsScreen"),panel=screen?.querySelector(".settings-panel"),returnButton=panel?.querySelector("header button[data-back]");
    if(!back||!panel||!returnButton||this.battleOptions)return;
    const options=document.createElement("details");options.className="battle-options";
    const toggle=document.createElement("summary");toggle.textContent="⚙";toggle.title="戰場選單";toggle.setAttribute("aria-label","戰場選單");
    const menu=document.createElement("div");menu.className="battle-options-menu";
    const settings=document.createElement("button");settings.type="button";settings.textContent="設定";
    const rail=$("endTurn")?.parentElement;
    if(rail){
      const chat=document.createElement("button");chat.type="button";chat.id="pvpBattleChat";chat.hidden=true;
      const label=document.createElement("span");label.textContent="聊天";
      const badge=document.createElement("span");badge.className="chat-unread-badge";badge.textContent="新";badge.hidden=true;badge.setAttribute("aria-hidden","true");
      chat.append(label,badge);chat.setAttribute("aria-label","房間聊天");
      chat.setAttribute("aria-haspopup","dialog");chat.setAttribute("aria-controls","pvpRoomChat");
      chat.setAttribute("aria-expanded","false");
      // Keep one dynamically mounted entry if HTML and JS update at different times.
      chat.onclick=()=>{options.open=false;this.pvp?.openChat?.(chat);};
      rail.append(chat);
    }
    const surrender=document.createElement("button");surrender.type="button";surrender.id="pvpSurrender";
    surrender.hidden=true;surrender.textContent="投降";
    surrender.onclick=()=>{options.open=false;this.pvp?.requestSurrender?.();};
    back.before(options);menu.append(settings,surrender,back);options.append(toggle,menu);
    const dialog=document.createElement("dialog");dialog.className="battle-settings-dialog";dialog.setAttribute("aria-label","戰場設定");document.body.append(dialog);
    this.battleOptions=options;this.battleSettings={dialog,screen,panel,returnButton};
    settings.onclick=()=>{options.open=false;if(dialog.open)return;dialog.append(panel);returnButton.textContent="返回戰場";try{dialog.showModal();}catch{this.restoreBattleSettings();}};
    returnButton.onclick=()=>dialog.open?this.closeBattleSettings():this.show("menuScreen");
    dialog.addEventListener("close",()=>{if(!dialog.open)this.restoreBattleSettings();});
    document.addEventListener("pointerdown",event=>{if(options.open&&!options.contains(event.target))options.open=false;});
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&options.open)options.open=false;});
    back.addEventListener("click",()=>{options.open=false;});
  }
  restoreBattleSettings(){const s=this.battleSettings;if(!s)return;if(s.panel.parentElement!==s.screen)s.screen.append(s.panel);s.returnButton.textContent="返回";}
  closeBattleSettings(){const s=this.battleSettings;if(!s)return;if(s.dialog.open)s.dialog.close();this.restoreBattleSettings();}
  cardLabel(c){const type=c.type==="CHARACTER"?(c.unitType==="HERO"?"HERO":"UNIT"):(c.spellType||"SPELL");return`<strong>${c.name}</strong><span>${type}　💎 ${c.cost}</span>`}
  collectionFace(c,variant="collection"){
    const artFace=globalThis.CardTacticsHeroCard?.face?.(c,{variant});
    return`<span class="collection-entry__face ${artFace?"":"collection-entry__face--text"}">${artFace||this.cardLabel(c)}</span>`;
  }
  openDeck({from,deploy}){this.deckReturn=from;this.deckCanDeploy=deploy;$("deckScreenTitle").textContent=deploy?"出擊牌組設定":"卡牌整理";this.renderTabs();this.renderGroup();this.renderDeck();this.show("deckScreen")}
  renderTabs(){const packs=globalThis.PackDatabase.list();if(!this.activeGroup)this.activeGroup=packs[0]?.id;$("packTabs").innerHTML=packs.map(p=>`<button class="pack-tab ${p.id===this.activeGroup?"active":""}" data-group="${p.id}">${p.name}</button>`).join("");document.querySelectorAll("[data-group]").forEach(b=>b.onclick=()=>{this.activeGroup=b.dataset.group;this.renderTabs();this.renderGroup()})}
  renderGroup(){
    const cards=globalThis.PackDatabase.cards(this.activeGroup);
    $("packCards").innerHTML=cards.map(c=>{
      const count=this.deck.filter(id=>id===c.id).length,chosen=count>0;
      return`<button type="button" class="collection-entry ${chosen?"chosen":""}" data-card="${c.id}" aria-label="查看 ${c.name} 的卡牌介紹">${this.collectionFace(c)}<em class="collection-entry__action">${c.unitType==="HERO"?(chosen?"HERO 已加入":"點擊查看"):(chosen?`牌組 ×${count}｜查看`:"點擊查看")}</em></button>`;
    }).join("");
    $("packCards").querySelectorAll("[data-card]").forEach(button=>button.addEventListener("click",()=>this.openCardPreview(button.dataset.card,{allowAdd:true})));
  }
  cardIntroduction(card){
    if(card.type==="CHARACTER"){
      return globalThis.CardTacticsHeroCard?.introduction?.(card)||"角色簡介尚未設定。";
    }
    if(card.description)return card.description;
    const effect=card.effect||{},parts=[];
    const effectType={WEATHER:"改變戰場天氣",AREA_DAMAGE:"範圍傷害",AREA_HEAL:"範圍治療",AREA_PUSH:"範圍位移",AREA_FIRE:"範圍火焰",AREA_BUFF:"範圍增益",DISPEL:"狀態驅散",TRAP:"陷阱",BUFF:"增益",REVIVE:"復甦",HYDROLOGY_FLOOD:"水文洪水",WHIRLPOOL:"漩渦",RACE_NIGHT_BUFF:"夜間族群增益",AREA_RELATION:"範圍陣營效果"};
    parts.push(effectType[effect.type]||card.spellType||"法術卡");
    if(effect.weather)parts.push(`天氣：${effect.weather}`);
    if(effect.durationTurns!=null)parts.push(`持續 ${effect.durationTurns} 回合`);
    if(effect.radius!=null)parts.push(`範圍半徑 ${effect.radius}`);
    if(effect.damage!=null)parts.push(`傷害 ${effect.damage}`);
    if(effect.heal!=null)parts.push(`治療 ${effect.heal}`);
    if(effect.distance!=null)parts.push(`位移 ${effect.distance} 格`);
    return parts.join("｜");
  }
  openCardPreview(id,{allowAdd=false}={}){
    const card=globalThis.CardDatabase.get(id);if(!card)return;
    this.closeCardPreview({restoreFocus:false});this.cardInspectorOrigin=document.activeElement;
    const escapeText=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const introduction=this.cardIntroduction(card),isCharacter=card.type==="CHARACTER";
    const root=document.createElement("div");root.className="collection-inspector";
    const canAdd=allowAdd&&globalThis.DeckEngine.canAdd(this.deck,card.id);
    const status=this.deck.length>=globalThis.DeckEngine.BATTLE_DECK_SIZE?"牌組已滿":card.unitType==="HERO"&&this.deck.includes(card.id)?"HERO 已加入牌組":`目前牌組 ${this.deck.filter(cardId=>cardId===card.id).length} 張`;
    root.innerHTML=`<section class="collection-inspector__dialog" role="dialog" aria-modal="true" aria-label="${escapeText(card.name)} 卡牌預覽">
      <header class="collection-inspector__header"><strong>${escapeText(card.name)}</strong><button type="button" data-inspector-close aria-label="關閉卡牌預覽">✕</button></header>
      <div class="collection-inspector__body">
        <div class="collection-inspector__card">${this.collectionFace(card,"preview")}</div>
        <div class="collection-inspector__description">
          <p class="collection-inspector__meta">${escapeText(card.unitType||card.spellType||card.type)}　💎 ${escapeText(card.cost)}</p>
          <h3>${isCharacter?"角色介紹":"卡牌效果"}</h3>
          <div class="collection-inspector__introduction" role="region" tabindex="0" aria-label="${isCharacter?"角色介紹":"卡牌效果"}，可上下捲動"><p>${escapeText(introduction)}</p></div>
          ${isCharacter?'<button type="button" data-inspector-details>詳細資訊（能力／技能／被動）</button>':""}
        </div>
      </div>
      <footer class="collection-inspector__footer"><span data-inspector-status>${escapeText(status)}</span>${allowAdd?`<button type="button" data-inspector-add ${canAdd?"":"disabled"}>${canAdd?"加入牌組":status}</button>`:""}<button type="button" data-inspector-close>關閉</button></footer>
    </section>`;
    root.addEventListener("click",event=>{
      if(event.target===root||event.target.closest("[data-inspector-close]")){this.closeCardPreview();return;}
      const closeInfo=event.target.closest("[data-close-hero-info]");
      if(closeInfo){if(closeInfo.dataset.closeHeroInfo!=="backdrop"||event.target===closeInfo){const info=root.querySelector(".hero-info-overlay");releaseSkillIcons(info);info?.remove();}return;}
      if(event.target.closest("[data-inspector-details]")){
        const info=globalThis.CardTacticsHeroCard?.detail?.(card);
        if(info&&!root.querySelector(".hero-info-overlay")){root.insertAdjacentHTML("beforeend",info);observeSkillIcons(root.querySelector(".hero-info-overlay"));root.querySelector(".hero-info-header button")?.focus();}
        return;
      }
      if(event.target.closest("[data-inspector-add]")&&allowAdd){
        if(!globalThis.DeckEngine.canAdd(this.deck,card.id))return;
        this.deck.push(card.id);this.renderDeck();this.renderGroup();
        const statusLabel=root.querySelector("[data-inspector-status]");
        if(statusLabel)statusLabel.textContent=this.deck.length>=globalThis.DeckEngine.BATTLE_DECK_SIZE?"牌組已滿":`目前牌組 ${this.deck.filter(cardId=>cardId===card.id).length} 張`;
        const addButton=root.querySelector("[data-inspector-add]");
        if(addButton){const canContinue=globalThis.DeckEngine.canAdd(this.deck,card.id);addButton.disabled=!canContinue;addButton.textContent=canContinue?"再加入一張":(this.deck.length>=globalThis.DeckEngine.BATTLE_DECK_SIZE?"牌組已滿":"HERO 已加入");}
      }
    });
    document.body.appendChild(root);this.cardInspector=root;root.querySelector("[data-inspector-close]")?.focus();
  }
  closeCardPreview({restoreFocus=true}={}){
    if(!this.cardInspector)return;releaseSkillIcons(this.cardInspector);this.cardInspector.remove();this.cardInspector=null;
    const origin=this.cardInspectorOrigin;this.cardInspectorOrigin=null;
    if(restoreFocus&&origin?.isConnected)origin.focus();
  }
  renderDeck(){
    const result=globalThis.DeckEngine.validate(this.deck);
    const factions=new Set(this.deck.map(id=>globalThis.CardDatabase.get(id)).filter(c=>globalThis.CardDatabase.isCharacter(c)&&c.faction&&c.faction!=="NEUTRAL").map(c=>c.faction));
    const language=document.documentElement?.lang||"zh-Hant";
    const mixed=factions.size>1,count=`${this.deck.length}/${result.required}`;
    $("deckCount").textContent=language.startsWith("en")?`Current Deck ${count} cards｜${result.valid?"Ready":"Incomplete"}${mixed?"｜Mixed factions":""}`:
      language.startsWith("ja")?`現在のデッキ ${count}枚｜${result.valid?"準備完了":"未完成"}${mixed?"｜混成デッキ":""}`:
        `目前牌組 ${count} 張${result.valid?"｜整備完成":"｜尚未完成"}${mixed?"｜混編牌組":""}`;
    $("deckList").innerHTML=this.deck.length?this.deck.map((id,i)=>`<div class="deck-row deck-row--preview"><button type="button" data-deck-preview="${id}" aria-label="查看 ${globalThis.CardDatabase.get(id)?.name||id} 的卡牌介紹">${globalThis.CardDatabase.get(id)?.name||id}</button><button type="button" data-remove="${i}">移除</button></div>`).join(""):`<div class="deck-empty">尚未加入卡牌</div>`;
    $("deckList").querySelectorAll("[data-deck-preview]").forEach(b=>b.addEventListener("click",()=>this.openCardPreview(b.dataset.deckPreview,{allowAdd:false})));
    $("deckList").querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{this.deck.splice(Number(b.dataset.remove),1);this.renderDeck();this.renderGroup()}));
    $("deployDeck").hidden=!this.deckCanDeploy;$("deployDeck").disabled=!result.valid;
    $("applyDeck").disabled=!result.valid;$("saveDeck").disabled=!result.valid;
  }
  replaceDeck(ids){this.deck.splice(0,this.deck.length,...globalThis.DeckEngine.normalize(ids).slice(0,globalThis.DeckEngine.BATTLE_DECK_SIZE));this.renderDeck();this.renderGroup()}
  openPreparation(){if(!this.validDeck())return;globalThis.DeckEngine.setActive(this.deck);ItemInventoryEngine.syncPreparationsForDeck(this.deck);const entries=ItemInventoryEngine.deckEntries(this.deck);this.prepSelectedKey=entries[0]?.key||null;this.renderPreparation();$("startPreparedBattle").textContent=this.deckReturn==="pvpRoomScreen"?"確認牌組並返回連線房間":"開始戰鬥";this.show("preparationScreen")}
  renderPreparation(){
    releaseSkillIcons($("prepCharacters"));releaseSkillIcons($("prepStash"));
    const entries=ItemInventoryEngine.deckEntries(this.deck),selected=entries.find(e=>e.key===this.prepSelectedKey)||entries[0]||null;if(selected)this.prepSelectedKey=selected.key;
    $("prepGold").textContent=`Gold ${ItemInventoryEngine.gold()} G｜龍晶 ${ItemInventoryEngine.expeditionCurrency()}`;$("prepSummary").textContent=`出擊牌組 ${this.deck.length}/${globalThis.DeckEngine.BATTLE_DECK_SIZE} 張｜角色卡 ${entries.length} 張｜道具倉庫 ${Object.values(ItemInventoryEngine.stash()).reduce((a,b)=>a+Number(b||0),0)} 件`;
    $("prepCharacters").innerHTML=entries.length?entries.map(entry=>{const slots=ItemInventoryEngine.slotCountForCard(entry.card),prep=ItemInventoryEngine.preparation(entry.key,slots);return`<article class="prep-character ${entry.key===this.prepSelectedKey?"active":""}" data-prep-character="${entry.key}"><button class="prep-character-select" type="button"><strong>${entry.card.name}${entry.occurrence>1?` #${entry.occurrence}`:""}</strong><span>${entry.card.unitType==="HERO"?"HERO":"UNIT"}</span></button><div class="prep-slots">${prep.slots.map((id,i)=>`<button type="button" data-prep-slot="${entry.key}|${i}" class="prep-slot">${id?itemIconMarkup(id)+" "+(ItemDatabase.get(id)?.name||id):`空欄 ${i+1}`}</button>`).join("")}</div></article>`}).join(""):`<div class="deck-empty">牌組內沒有角色卡。</div>`;
    document.querySelectorAll("[data-prep-character]").forEach(node=>node.querySelector(".prep-character-select").onclick=()=>{this.prepSelectedKey=node.dataset.prepCharacter;this.renderPreparation()});
    document.querySelectorAll("[data-prep-slot]").forEach(b=>b.onclick=()=>{const[key,slot]=b.dataset.prepSlot.split("|");const entry=entries.find(e=>e.key===key);if(entry&&ItemInventoryEngine.unequip(key,Number(slot),ItemInventoryEngine.slotCountForCard(entry.card)))this.renderPreparation()});
    const stash=ItemInventoryEngine.stash();$("prepStash").innerHTML=ItemDatabase.list().map(item=>{const have=Number(stash[item.id]||0),available=ItemInventoryEngine.availableCount(item.id),disabled=!selected||available<=0;return`<button class="prep-stash-row" type="button" data-prep-item="${item.id}" ${disabled?"disabled":""}><strong>${itemIconMarkup(item.id)} ${item.name}</strong><span>持有 ${have}｜可配置 ${available}</span><small>${item.description}</small></button>`}).join("");
    document.querySelectorAll("[data-prep-item]").forEach(b=>b.onclick=()=>{if(!selected)return;const slots=ItemInventoryEngine.slotCountForCard(selected.card),prep=ItemInventoryEngine.preparation(selected.key,slots),slot=prep.slots.findIndex(id=>!id);if(slot<0){alert("這個角色的道具欄已滿。");return}if(ItemInventoryEngine.equip(selected.key,slot,b.dataset.prepItem,slots))this.renderPreparation()});
    observeSkillIcons($("prepCharacters"));observeSkillIcons($("prepStash"));
  }
  startCampaignStage(stageId){
    if(this.startingBattle||globalThis.StageDatabase?.get(stageId)?.mode!=="CAMPAIGN")return;
    this.startingBattle=true;
    try{
      this.pvp?.suspendForLocalBattle();
      document.body.dataset.battleMode="LOCAL";
      globalThis.CardTacticsBattleSetup={stageId};
      this.runtime.clearGeminiMatch();
      this.runtime.resetBattle();
      this.show("battleScreen");
    }catch(error){
      alert(`無法開始戰役：${String(error?.message||error).slice(0,180)}`);
    }finally{this.startingBattle=false;}
  }
  async startBattle(){
    if(this.startingBattle||!this.validDeck())return;
    this.startingBattle=true;
    if(this.deckReturn==="pvpRoomScreen"){
      try{
        if(!this.pvp)throw Error('PVP_ROOM_CONTROLLER_UNAVAILABLE');
        await this.pvp.submitPreparedDeck([...this.deck]);
        this.pvp.openLobby();
      }catch(error){alert(`PVP 出擊整備無法完成：${String(error?.message||error).slice(0,180)}`);}
      finally{this.startingBattle=false;}
      return;
    }
    this.pvp?.suspendForLocalBattle();
    document.body.dataset.battleMode='LOCAL';
    const versus=this.deckReturn==="versusScreen",itemLoadouts=ItemInventoryEngine.loadoutsForDeck(this.deck);
    globalThis.CardTacticsBattleSetup={stageId:versus?"versus_core_battle":"prototype_battle",deck:[...this.deck],itemLoadouts,...(versus?{mapSize:this.versusMapPreset().id,scenario:this.versusScenario(),mapTheme:$("versusMapTheme")?.value||null,...($("versusMapTheme")?.value===VOLCANO.id&&$("bossTrial")?.value?
      {bossTrial:$("bossTrial").value==="TREANT"?true:$("bossTrial").value}:{}),seed:globalThis.MapGenerator.randomSeed()}: {})};
    try{
      if(this.geminiWanted&&versus){
        // Gemini deck selection must finish BEFORE BattleSetupEngine builds Game State.
        // The modal owns retry and offline cancellation; this caller never guesses a deck.
        const preparation=await this.runtime.prepareGeminiMatch();
        if(preparation!=="gemini"&&preparation!=="offline")return;
      }else this.runtime.clearGeminiMatch();
      ItemInventoryEngine.beginBattle(itemLoadouts);
      this.runtime.resetBattle();
      this.show("battleScreen");
      // The local AI opening hands have been drawn. Never warm a remote hand,
      // a campaign, a Gemini match, or a multiplayer preparation screen.
      if(versus&&!this.geminiWanted&&$("versusMode")?.value==="PVP"&&$("versusPartner")?.value==="AI"){
        const opening=this.runtime.getCardState(),setup=globalThis.CardTacticsBattleSetup;
        scheduleOfflineOpeningWarm({
          playerHand:[...(opening?.zones?.hand||[])],
          enemyHand:[...(this.runtime.getEnemyCardState()?.zones?.hand||[])],
          // Keeping the opening hand is harmless. Once a card starts
          // targeting or tactics begin, the interaction owns the bandwidth.
          eligible:()=>this.runtime.getCardState()===opening&&globalThis.CardTacticsBattleSetup===setup&&
            this.runtime.getPhase()==="CARD_PHASE"&&!this.runtime.getPendingCard()&&
            document.body.dataset.battleMode==="LOCAL"&&!this.pvp?.isBattleActive?.()&&
            $("battleScreen")?.classList.contains("active")
        });
      }
    }catch(error){
      // An unexpected initialization failure must never become a silent click.
      alert(`無法開始對戰：${String(error?.message||error).slice(0,180)}`);
    }finally{this.startingBattle=false;}
  }
  async refreshCoopAvailability(){
    if(this.coopAvailability==="checking"||!this.pvp)return;
    this.coopAvailability="checking";this.updateVersusMeta();
    try{
      const health=await this.pvp.api("/health");
      this.coopAvailability=health.coopBattleTest===true?"ready":"closed";
      this.coopMixedAvailable=health.coopMixedParty===true;
    }catch{this.coopAvailability="offline";}
    this.updateVersusMeta();
  }
  versusScenario(){
    if($("versusMode")?.value==="PVE"){
      const partySize=Number($("versusPartySize").value),humanSeats=Number($("versusHumanSeats").value);
      const mix=humanSeats===partySize?{}:humanSeats===1?{partner:"AI"}:{humanSeats};
      return globalThis.MapGenerator.normalizeRoomScenario({mode:"PVE_COOP",mapSize:$("versusMapSize").value,partySize,...mix});
    }
    if($("versusMode")?.value!=="PVPVE")return null;
    return globalThis.MapGenerator.normalizeVolcanoMatch({mode:"PVPVE",mapSize:$("versusMapSize").value});
  }
  versusMapPreset(){
    const scenario=this.versusScenario();
    if(scenario)return globalThis.MapGenerator.roomMapPreset(scenario);
    const size=($("versusMapTheme")?.value===VOLCANO.id?VOLCANO.size:$("versusMapSize").value);
    return globalThis.MapGenerator.preset(size);
  }
  updateVersusMeta(){
    const mode=$("versusMode")?.value,pve=mode==="PVE",dragon=mode==="PVPVE",player=$("versusPartner")?.value==="PLAYER";
    const largeOnly=dragon||pve;
    $("versusPartnerRow").style.display=pve?"none":"";
    $("versusPartySizeRow").hidden=!pve;
    $("versusHumanSeatsRow").hidden=!pve;
    const partySize=Number($("versusPartySize").value),humans=$("versusHumanSeats");
    for(const option of humans.options)option.disabled=Number(option.value)>partySize;
    if(Number(humans.value)>partySize)humans.value=String(partySize);
    const humanSeats=Number(humans.value),aiSeats=partySize-humanSeats;
    const mixed=humanSeats>1&&aiSeats>0;
    const local=!pve&&!player,localClassic=local&&!dragon,volcano=$("versusMapTheme")?.value===VOLCANO.id;
    const generator=globalThis.MapGenerator, size=$("versusMapSize");
    for(const option of size.options)option.disabled=largeOnly&&!generator.supportsLargeScenario(generator.SIZE_PRESETS[option.value]);
    if(largeOnly&&size.selectedOptions?.[0]?.disabled)size.value=VOLCANO.size;
    const p=this.versusMapPreset();
    const coopStatus={ready:"合作內測已開放",closed:"伺服器尚未開放合作內測",offline:"無法確認合作伺服器狀態，返回再進入對戰可重試"};
    const availability=this.coopAvailability==="ready"&&mixed&&!this.coopMixedAvailable
      ?"伺服器尚未支援混編隊伍":coopStatus[this.coopAvailability]||"正在確認合作伺服器狀態…";
    const online=generator.preset(globalThis.StageDatabase.get("versus_core_battle").battlefield.defaultSize);
    if($("versusMapThemeRow")){
      $("versusMapThemeRow").style.display=localClassic?"":"none";
      $("versusMapSizeRow").style.display=dragon||pve||localClassic&&!volcano?"":"none";
      $("versusFixedMapRow").style.display=localClassic?"none":"";
      $("versusFixedMap").options[0].textContent=pve?"四段火山迷宮":dragon?"火山熔岩｜遠古紅龍":`自然地形｜${online.label} ${online.width} × ${online.height}`;
      for(const id of ["versusAi","versusGemini","versusPvp"]){
        if($(id))$(id).style.display=(id==="versusPvp"?(pve||player):local)?"":"none";
      }
      $("versusPvp").hidden=!(pve||player);
      $("versusPvp").disabled=pve&&(this.coopAvailability!=="ready"||mixed&&!this.coopMixedAvailable);
      $("versusPvp").textContent=pve?"前往合作測試房間":"前往雙人連線房間";
    }
    if($("bossTrialRow"))$("bossTrialRow").style.display=localClassic&&volcano?"":"none";
    size.disabled=!largeOnly&&(!local||volcano);
    $("versusMapMeta").textContent=pve?`${availability}｜每段迷宮 ${p.width} × ${p.height}｜${humanSeats} 位真人${aiSeats?`＋${aiSeats} 位內建 AI`:""}`:dragon?
      `${p.label}｜${p.width} × ${p.height}｜擊殺遠古紅龍，或讓敵方無兵可戰`:player?"現行連線房間使用伺服器的標準戰場。":
      `${p.label}｜${p.width} × ${p.height}｜${volcano?"火山環境試玩，沿用 Core 勝負規則":"對戰專用程序生成地圖"}`;
  }
  renderShop(){document.querySelectorAll("[data-shop-mode]").forEach(b=>b.classList.toggle("active",b.dataset.shopMode===this.shopMode));if(this.shopMode==="ITEM"){this.renderItemShop();return}this.renderPackShop();}
  renderPackShop(){releaseSkillIcons($("shopPackInfo"));releaseSkillIcons($("shopResults"));const products=globalThis.PackDatabase.products?.({season:"TEST_SEASON"})||globalThis.PackDatabase.list?.()||[];$("shopSubtitle").textContent="卡包測試介面";$("shopResultTitle").textContent="開包結果";$("shopTabs").hidden=false;$("shopTabs").innerHTML=products.map(p=>`<button class="pack-tab ${p.id===this.activeShopPack?"active":""}" data-shop="${p.id}">${p.name}</button>`).join("");document.querySelectorAll("[data-shop]").forEach(b=>b.onclick=()=>{this.activeShopPack=b.dataset.shop;this.renderShop()});const pack=globalThis.PackDatabase.product?.(this.activeShopPack)||products[0];if(!pack){$("shopPackInfo").innerHTML="<p>目前沒有卡包資料。</p>";return}this.activeShopPack=pack.id;$("shopPackInfo").innerHTML=`<h3>${pack.name}</h3><p>${pack.description||""}</p><button id="testOpenPack" class="deploy-button">測試開包</button>`;$("shopResults").classList.add("collection-grid");$("shopResults").innerHTML="";$("testOpenPack").onclick=()=>{const opened=globalThis.PackEngine.open(pack.id);$("shopResults").innerHTML=opened.ok?opened.cards.map(id=>{const card=globalThis.CardDatabase.get(id);return`<button type="button" data-card-preview="${card.id}" class="collection-entry collection-entry--result">${this.collectionFace(card,"pack")}</button>` }).join(""):`<div class="deck-empty">${opened.reason}</div>`;$("shopResults").querySelectorAll("[data-card-preview]").forEach(b=>b.addEventListener("click",()=>this.openCardPreview(b.dataset.cardPreview,{allowAdd:false})))}}
  renderItemShop(){releaseSkillIcons($("shopPackInfo"));releaseSkillIcons($("shopResults"));$("shopResults").classList.remove("collection-grid");$("shopSubtitle").textContent=`道具商店｜Gold ${ItemInventoryEngine.gold()} G`;$("shopResultTitle").textContent="道具倉庫";$("shopTabs").hidden=true;$("shopPackInfo").innerHTML=`<h3>道具商店</h3><div class="item-shop-grid">${ItemDatabase.shopList().map(item=>`<button type="button" class="item-shop-card" data-buy-item="${item.id}"><strong>${itemIconMarkup(item.id)} ${item.name}</strong><span>${item.shop.buyPrice} G</span><small>${item.description}</small></button>`).join("")}</div>`;$("shopResults").innerHTML=ItemDatabase.list().map(item=>`<div class="shop-stash-row"><span>${itemIconMarkup(item.id)} ${item.name}</span><strong>×${ItemInventoryEngine.stashCount(item.id)}</strong></div>`).join("");observeSkillIcons($("shopPackInfo"));observeSkillIcons($("shopResults"));document.querySelectorAll("[data-buy-item]").forEach(b=>b.onclick=()=>{const result=ItemInventoryEngine.buy(b.dataset.buyItem,1);if(!result.ok){alert(result.reason==="NOT_ENOUGH_GOLD"?"Gold 不足。":"購買失敗。");return}this.renderItemShop()})}
}
