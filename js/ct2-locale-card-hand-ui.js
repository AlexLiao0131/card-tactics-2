const ct2InspectionView = detail => globalThis.CT2SkillPresentation?.inspectView(detail) ?? detail;
const ct2SkillName = name => globalThis.CT2SkillPresentation?.name(name) ?? name;
import {resourceAppearance,resourceDisplayLabel} from "./resource-profile-database.js";
import {skillIconMarkup,observeSkillIcons,releaseSkillIcons,fitCardTitle,refreshCardTitles} from "./battle-command-menu-ui.js";
import {isMobileGraphicsDevice} from "./graphics-profile.js";
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function disabledCardReason(card,{phase,opening,pending,remote,state}){
  const labels={"en": ["Waiting for your card phase", "Finish or cancel the current selection", "Cannot replace this card", "Not enough crystals", "No legal casting or deployment target"], "ja": ["\u81ea\u5206\u306e\u30ab\u30fc\u30c9\u30d5\u30a7\u30fc\u30ba\u3092\u304a\u5f85\u3061\u304f\u3060\u3055\u3044", "\u73fe\u5728\u306e\u9078\u629e\u3092\u78ba\u5b9a\u307e\u305f\u306f\u53d6\u308a\u6d88\u3057", "\u3053\u306e\u30ab\u30fc\u30c9\u306f\u4ea4\u63db\u3067\u304d\u307e\u305b\u3093", "\u30af\u30ea\u30b9\u30bf\u30eb\u304c\u8db3\u308a\u307e\u305b\u3093", "\u5408\u6cd5\u306a\u767a\u52d5\u30fb\u914d\u7f6e\u5bfe\u8c61\u304c\u3042\u308a\u307e\u305b\u3093"], "zh": ["\u5c1a\u672a\u8f2a\u5230\u4f60\u7684\u5361\u724c\u968e\u6bb5", "\u5148\u5b8c\u6210\u6216\u53d6\u6d88\u76ee\u524d\u9078\u64c7", "\u6b64\u724c\u4e0d\u80fd\u66ff\u63db", "\u6c34\u6676\u4e0d\u8db3", "\u76ee\u524d\u6c92\u6709\u5408\u6cd5\u65bd\u653e\u6216\u90e8\u7f72\u76ee\u6a19"]};
  const text=labels[document.documentElement?.lang?.split("-")[0]]||labels.zh;
  if(phase!=="CARD_PHASE"||remote&&!remote.canAct)return text[0];
  if(pending)return text[1];
  if(opening)return text[2];
  if(Number.isFinite(state?.crystals)&&Number(card.cost)>state.crystals)return text[3];
  return text[4];
}
function visual(obj,keys){if(!obj)return null;for(const key of keys){let cur=obj;for(const p of key.split(".")){cur=cur?.[p];if(cur==null)break}if(typeof cur==="string"&&cur)return cur}return null}
function cardArt(card){return visual(globalThis.VisualDatabase?.card?.(card?.id),["art","card","image","portrait"])||visual(card,["card","art.card","visual.card","assets.card","image","portrait"])||visual(globalThis.CHARACTERS?.[card?.characterId],["card","art.card","visual.card","assets.card","portrait","image"])||globalThis.VisualDatabase?.characterCardArt?.(card?.characterId)||null}
function describe(card){
  if(!card)return"";
  if(card.type==="CHARACTER"){const c=globalThis.CHARACTERS?.[card.characterId],s=c?.combat||{};return`部署 ${c?.name||card.name}。HP ${s.hp??"-"}｜ATK ${s.atk??"-"}｜DEF ${s.def??"-"}｜MOVE ${s.move??"-"}。`}
  if(card.description)return card.description;
  const e=card.effect||{};if(e.type==="WEATHER")return`改變天候為 ${e.weather||"WEATHER"}${e.durationTurns?`，持續 ${e.durationTurns} 回合`:""}。`;
  if(e.type==="AREA_DAMAGE")return`範圍 ${e.radius??0}｜傷害 ${e.damage??0}`;if(e.type==="AREA_HEAL")return`範圍治療 ${e.heal??0}`;
  if(e.type==="AREA_PUSH")return`範圍位移 ${e.distance??0} 格`;return"施放卡牌效果。";
}

// One presentation contract shared by battle hand, expanded preview, collection and pack results.
// No card numbers or combat authority are stored in the PNG or duplicated here.
export function isHeroCard(card){return card?.type==="CHARACTER"&&card.unitType==="HERO"}

// Player-facing lore never falls back to internal notes or genetic metadata.
function publicCharacterIntroduction(character){
  const lore=character?.lore;
  return [lore?.introduction,lore?.summary,lore?.role,character?.title]
    .find(value=>typeof value==="string"&&value.trim())?.trim()||"";
}
function resolveCardCharacter(card){
  const character=globalThis.CharacterDatabase?.get?.(card.characterId)||globalThis.CHARACTERS?.[card.characterId]||null;
  try{return globalThis.LoadoutDatabase?.resolveCharacter?.(card.characterId,card.loadoutId)||character;}
  catch(_error){return character;}
}

// All card faces read the official character/loadout/skill databases; no duplicate stats.
function heroDisplay(card){
  const c=resolveCardCharacter(card);
  const maxMP=c?.resourceRules?.mana===false?0:(c?.attributes?globalThis.UnitRuntimeEngine?.maxManaFromAttributes?.(c.attributes):null);
  const artwork=cardArt(card);
  return{artwork,mp:maxMP??"—",character:c,stats:c?.combat||{}};
}

// Extra resources use each character's official resourceRules; these values
// are display-only and never become a parallel combat resource authority.
function heroExtraResources(character){
  return Object.entries(character?.resourceRules||{}).filter(([key,rule])=>key!=="mana"&&rule&&typeof rule==="object")
    .map(([key,rule])=>ct2InspectionView(globalThis.SkillDatabase.inspectResource(key,rule)));
}

// Both card details and battle hold use the same official inspection contract.
function skillExplanation(skill,{resourceRules={},actor=null}={}){
  const db=globalThis.SkillDatabase,context={resourceRules,actor},detail=ct2InspectionView(db.inspect(skill,context));
  if(!detail)return `<p>${document.documentElement.lang==='en'?'No skill description available.':'スキルの説明はありません。'}</p>`;
  const content=d=>`<p class="hero-info-help">${esc(d.mechanics.join(' ｜ '))}</p><p style="white-space:pre-wrap">${esc(d.description)}</p>`;
  const children=db.inspectVariants(skill,context).map(ct2InspectionView).map(v=>`<li><strong class="hero-skill-variant-label">${skillIconMarkup(v.semanticIconId)}${esc(v.title)}</strong>${content(v)}</li>`).join('');
  return `${content(detail)}${children?`<strong class="hero-skill-variants-title">${document.documentElement.lang==='en'?'Skill variants':'スキル変化'}</strong><ul class="hero-skill-variants">${children}</ul>`:''}`;
}

function heroDetailedInformation(card,{unit=null,inline=false}={}){
  if(!card)return"";
  const m=heroDisplay(card),c=unit?.character||m.character||{},combat=c.combat||m.stats||{},attr=c.attributes||{};
  const combatKeys=[["hp","HP"],["atk","ATK"],["matk","MATK"],["def","DEF"],["mdef","MDEF"],["move","MOVE"]];
  const attributeKeys=[["str","STR"],["agi","AGI"],["int","INT"],["wil","WIL"],["vit","VIT"],["luk","LUK"]];
  const values=(entries,obj)=>entries.map(([key,label])=>`<div class="hero-info-value"><span>${label}</span><strong>${esc(obj[key]??"—")}</strong></div>`).join("");
  const forms=unit?[]:(c.forms?.available||[]).map(id=>c.forms[id]).filter(Boolean);
  const passives=[...new Set([...(c.passives||[]),...forms.flatMap(f=>f.passives||[])])].map(id=>{let p=null;try{p=globalThis.SkillDatabase?.getPassive?.(id)}catch(_error){}return`<li><strong class="hero-skill-passive-label">${skillIconMarkup(p||id)}${esc(ct2SkillName(p?.name||id))}</strong><small>${esc(ct2InspectionView(globalThis.SkillDatabase.inspect(p,{resourceRules:c.resourceRules||{}}))?.description||"此被動尚無文字說明。")}</small></li>`}).join("");
  const ids=unit?(globalThis.EffectEngine?.skillIds?.(unit)||c.skills||[]):([...new Set([...(c.skills||[]),...forms.flatMap(f=>f.skillIds||[])])]);
  const skills=ids.map(id=>{try{return globalThis.SkillDatabase?.get?.(id)||{id,name:id}}catch(_error){return{id,name:id}}});
  const skillList=skills.map(s=>`<li class="hero-info-skill"><details><summary><span class="hero-skill-label">${skillIconMarkup(s)}${esc(ct2SkillName(s.name||s.id))}</span><span class="hero-skill-category">${esc(ct2InspectionView(globalThis.SkillDatabase.inspect(s))?.category||"技能")}</span></summary>${skillExplanation(s,{resourceRules:c.resourceRules||{},actor:unit||c})}</details></li>`).join("");
  const resourceRules=heroExtraResources(c);
  const resourceBasics=resourceRules.map(rule=>`<div class="hero-info-value hero-info-resource" data-resource="${esc(rule.id)}" style="--resource-card-color:${resourceAppearance(rule.id).cardColor}"><span>${esc(rule.label)}</span><strong>${esc(rule.initial)}/${esc(rule.max)}</strong></div>`).join("");
  const resourceGuides=resourceRules.map(rule=>`<li><strong>${esc(rule.label)}</strong><small>${esc(rule.description)}</small></li>`).join("");
  const resources=unit?Object.entries(unit.resources||{}).map(([key,resource])=>`<div class="hero-info-value hero-info-resource" data-resource="${esc(key)}" style="--resource-card-color:${resourceAppearance(key).cardColor}"><span>${esc(resourceDisplayLabel(key,resource.label))}</span><strong>${esc(resource.value??0)}/${esc(resource.max??0)}</strong></div>`).join(""):"";
  const liveInfo=unit?`<h4>戰場即時狀態</h4><div class="hero-info-value-list"><div class="hero-info-value"><span>目前 HP</span><strong>${esc(unit.hp)}/${esc(combat.hp??unit.hp)}</strong></div><div class="hero-info-value"><span>目前 MP</span><strong>${esc(unit.mana??0)}/${esc(unit.maxMana??0)}</strong></div>${resources}</div><p class="hero-info-action">${esc(unit.acted?(unit.waited?"已待機":"已完成主動行動"):unit.moved?"已移動／尚可行動":"尚未行動")}｜位置（${esc(unit.x)}, ${esc(unit.y)}）</p>`:"";
  const cost=card.cost==null?"":`<div class="hero-info-value"><span>水晶</span><strong>${esc(card.cost)}</strong></div>`;
  const introduction=publicCharacterIntroduction(c)||publicCharacterIntroduction(m.character)||"角色簡介尚未設定。";
  const content=`
        <p class="hero-info-intro">${esc(introduction)}</p>
        ${inline?"":liveInfo}
        ${inline?"":`<h4>角色能力（${unit?"目前角色配置":"卡牌基礎配置"}）</h4><div class="hero-info-value-list">${cost}<div class="hero-info-value"><span>最大 MP</span><strong>${esc(unit?.maxMana??m.mp)}</strong></div>${values(combatKeys,combat)}</div>`}
        ${resourceRules.length?`<h4>特殊資源（${unit?"基礎設定":"初始值"}）</h4><div class="hero-info-value-list">${resourceBasics}</div><ul class="hero-info-resources">${resourceGuides}</ul>`:""}
        <h4>角色屬性</h4><div class="hero-info-value-list">${values(attributeKeys,attr)}</div>
        <h4>技能說明</h4><p class="hero-info-help">點擊技能名稱，展開消耗、射程、效果與施放條件。</p><ul class="hero-info-skills">${skillList||"<li>尚無技能資料</li>"}</ul>
        <h4>被動能力</h4><ul class="hero-info-skills">${passives||"<li>尚無被動資料</li>"}</ul>
  `;
  if(inline)return `<div class="context-status-inline">${content}</div>`;
  return `<div class="hero-info-overlay" data-close-hero-info="backdrop">
    <section class="hero-info-dialog" role="dialog" aria-modal="true" aria-label="${esc(c.name||card.name)} 詳細資訊">
      <header class="hero-info-header"><strong>${esc(c.name||card.name)} · 詳細資訊</strong><button type="button" data-close-hero-info="button" aria-label="關閉詳細資訊">✕</button></header>
      <div class="hero-info-content">
        ${content}
      </div>
    </section>
  </div>`;
}

function spellDetailedInformation(card){
  const name=esc(card.name);
  return `<div class="hero-info-overlay" data-close-hero-info="backdrop">
    <section class="hero-info-dialog" role="dialog" aria-modal="true" aria-label="${name} \u8a73\u7d30\u8cc7\u8a0a">
      <header class="hero-info-header"><strong>${name}</strong><button type="button" data-close-hero-info="button" aria-label="\u95dc\u9589\u8a73\u7d30\u8cc7\u8a0a">\u00d7</button></header>
      <div class="hero-info-content"><p class="hero-info-intro">${esc(describe(card))}</p></div>
    </section>
  </div>`;
}

// Card decorations have no image URL until visible and the portrait is ready.
function installCardScenes(scheduleRetry){
  const root=document.documentElement;
  if(root.dataset.cardTacticsScenes||!document.body||
     typeof IntersectionObserver!=="function"||typeof MutationObserver!=="function")return;
  root.dataset.cardTacticsScenes="1";
  const selector="img[data-card-scene]",visible=new WeakSet();
  const faceSelector=".hero-card,.fan-art,.preview-art";
  const portraitSelector="img.hero-card__figure,img.battle-card-art-image";
  const start=scene=>{
    if(!visible.has(scene)||!scene.isConnected||!scene.getClientRects().length)return;
    const src=scene.dataset.cardScene, portrait=scene.closest(faceSelector)?.querySelector(portraitSelector);
    if(!src||!portrait?.complete||!portrait.naturalWidth||portrait.hidden)return;
    observer.unobserve(scene);visible.delete(scene);delete scene.dataset.cardScene;
    scene.addEventListener("load",()=>{scene.dataset.sceneReady="1";},{once:true});
    scene.addEventListener("error",()=>{
      if(!scene.isConnected||scene.dataset.sceneRetry)return;
      scene.dataset.sceneRetry="1";
      const failed=scene.src;
      scheduleRetry(()=>{
        if(!scene.isConnected||scene.src!==failed||scene.naturalWidth>0)return;
        const retry=new URL(failed,document.baseURI);
        retry.searchParams.set("ct2ArtRetry",String(Date.now()));
        scene.src=retry.href;
      });
    });
    scene.src=src;
  };
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting,intersectionRatio} of entries){
      if(isIntersecting&&intersectionRatio>0){visible.add(target);start(target);}
      else visible.delete(target);
    }
  });
  const visit=(node,fn,query=selector)=>{
    if(node.nodeType!==1)return;
    if(node.matches(query))fn(node);
    node.querySelectorAll(query).forEach(fn);
  };
  const changes=new MutationObserver(records=>{
    for(const {addedNodes,removedNodes} of records){
      // Preview cleanup may remove data-card-scene before this microtask runs.
      // Unobserve every detached image; unobserving a non-target is a no-op.
      for(const node of removedNodes)visit(node,scene=>{if(!scene.isConnected){observer.unobserve(scene);visible.delete(scene);}},"img");
      for(const node of addedNodes){visit(node,scene=>{if(scene.isConnected)observer.observe(scene);});visit(node,fitCardTitle,".hero-card__name");}
    }
  });
  changes.observe(document.body,{childList:true}); // The shell appends the inspector here.
  for(const root of document.querySelectorAll("#cardPhasePanel,#packCards,#shopResults")){
    changes.observe(root,{childList:true,subtree:true});
  }
  visit(document.body,scene=>observer.observe(scene));
  visit(document.body,fitCardTitle,".hero-card__name");
  document.fonts?.addEventListener?.("loadingdone",refreshCardTitles);
  document.addEventListener("load",event=>{
    if(!event.target?.matches?.(portraitSelector))return;
    const scene=event.target.closest(faceSelector)?.querySelector(selector);
    if(scene)start(scene);
  },true);
}

export function ensureHeroCardStyles(){
  if(!document.querySelector('link[data-card-tactics-hero-style]')){
    const css=document.createElement("link");css.rel="stylesheet";css.dataset.cardTacticsHeroStyle="";
    const boot=new URL(import.meta.url).searchParams.get("boot");
    const path=new URL("../css/hero-card.css",import.meta.url);
    if(boot)path.searchParams.set("boot",boot);
    css.href=path.href;document.head.appendChild(css);
  }
  // Recovery requests are staggered across the hand. No timer is started
  // while the tab is in the background; recover on its next visible resume.
  let retryAfter=0;
  const scheduleRetry=retry=>{
    const enqueue=()=>{
      if(document.hidden){
        const resume=()=>{
          if(document.hidden)return;
          document.removeEventListener("visibilitychange",resume);
          enqueue();
        };
        document.addEventListener("visibilitychange",resume);
        return;
      }
      const now=Date.now(),wait=Math.max(400,retryAfter-now);
      retryAfter=now+wait+180;
      setTimeout(()=>{if(document.hidden)enqueue();else retry();},wait);
    };
    enqueue();
  };
  if(!document.documentElement.dataset.cardTacticsHeroErrors){
    document.documentElement.dataset.cardTacticsHeroErrors="1";
    const figures=target=>target instanceof HTMLImageElement&&(target.classList.contains("hero-card__figure")||target.classList.contains("battle-card-art-image"));
    const attempted=new WeakSet();
    document.addEventListener("load",event=>{
      const img=event.target;if(!figures(img))return;
      img.hidden=false;img.closest(".hero-card")?.classList.remove("hero-card--missing-art");
    },true);
    document.addEventListener("error",event=>{
      const img=event.target;if(!figures(img))return;
      const failed=img.src;
      // Let the shared generated-art/original-PNG and case retries finish even
      // when their capture listener was registered later than this module.
      queueMicrotask(()=>{
        if(img.src!==failed||!img.isConnected||img.naturalWidth>0)return;
        const face=img.closest(".hero-card");
        face?.classList.add("hero-card--missing-art");img.hidden=true;
        const placeholder=face?.querySelector?.(".hero-card__missing");
        if(placeholder)placeholder.textContent="\u5716\u7247\u8f09\u5165\u5931\u6557";
        const generated=globalThis.VisualDatabase?.originalArtworkFor?.(failed);
        const optimizedRetry=!!generated&&img.dataset?.ct2OptimizedRetry!=="1";
        if(!optimizedRetry&&attempted.has(img))return;
        const url=new URL(optimizedRetry?failed:img.dataset?.ct2ArtPreferredSrc||failed,document.baseURI);
        const base=new URL(document.baseURI);
        if(url.origin!==base.origin||!url.pathname.split("/").includes("assets"))return;
        if(optimizedRetry)img.dataset.ct2OptimizedRetry="1";else attempted.add(img);
        // Bypass a cached failed response once. A successful load revives this
        // exact image node, including hand nodes preserved across turns.
        scheduleRetry(()=>{
          if(img.src!==failed||!img.isConnected||img.naturalWidth>0)return;
          url.searchParams.set("ct2ArtRetry",String(Date.now()));
          img.loading="eager"; // Hidden lazy images do not start a recovery request.
          img.src=url.href;
        });
      });
    },true);
  }
  if(document.body)installCardScenes(scheduleRetry);
}

function illustratedCardFace(card,variant,artwork,{spell=false,readyArt=null,scene=null,compactPreview=false,handStatus=null}={}){
  // Live mobile battles already hold the hand and WebGL scene in memory.
  const tier=variant==="preview"&&!compactPreview?"preview":"card";
  const finalArt=compactPreview&&readyArt?readyArt:globalThis.VisualDatabase?.artworkUrl?.(artwork,tier)||artwork;
  // The pressed card's decoded image is already on screen; keep it until the
  // larger preview is ready. Without a decoded hand face, use the final art directly.
  const canUpgrade=variant==="preview"&&!compactPreview&&readyArt&&finalArt&&new URL(finalArt,document.baseURI).href!==readyArt;
  const src=esc(canUpgrade?readyArt:finalArt),name=esc(card.name);
  const upgrade=canUpgrade?' data-preview-upgrade="'+esc(finalArt)+'"':"";
  // Only the active hand and explicitly opened preview are eager. Large
  // collections and pack-result grids retain browser-native lazy loading.
  const loading=variant==="hand"||variant==="preview"?"eager":"lazy";
  // The existing retro frame owns every illustrated card. Preserve the old
  // troop type or opening-hand label inside the art window, never over gold.
  const troopLabel=!spell&&!isHeroCard(card)&&variant!=="collection"?(handStatus||card.unitType||"UNIT"):null;
  return `<span class="hero-card hero-card--${esc(variant)}${spell?" hero-card--spell":""}${src?"":" hero-card--missing-art"}" data-${spell?"spell":"hero"}-card="${esc(card.id)}" data-card-faction="${esc(card.faction||"")}" aria-label="${name}，消耗 ${esc(card.cost)} 水晶">
    <span class="hero-card__background" aria-hidden="true">${sceneImage(scene)}</span>
    <span class="hero-card__art"><span class="hero-card__missing">${spell?"插圖暫未載入":"立繪待上傳"}</span>${src?`<img class="hero-card__figure" src="${src}" alt="" draggable="false" decoding="async" loading="${loading}"${upgrade}>`:""}</span>
    <span class="hero-card__frame" aria-hidden="true"></span>
    <span class="hero-card__cost" title="消耗水晶數">${esc(card.cost)}</span>
    <span class="hero-card__name">${name}</span>
    ${troopLabel?`<small class="hero-card__kind">${esc(troopLabel)}</small>`:""}
  </span>`;
}

function cardScenery(card,artwork){
  // The old campaign SVG portraits include their own opaque illustrations.
  // Do not download a scenery layer that cannot show behind those thumbnails.
  if(!artwork||/\.svg(?:[?#]|$)/i.test(artwork))return null;
  return globalThis.VisualDatabase?.characterCardScenery?.(card)||null;
}
function sceneImage(scene){
  return scene?`<img class="hero-card__scene" data-card-scene="${esc(scene)}" alt="" aria-hidden="true" decoding="async" fetchpriority="low" draggable="false">`:"";
}
function legacyBattleArt(wrapper,art,scene){
  if(!art)return"";
  return `<span class="${wrapper}"><img class="battle-card-art-image" src="${esc(art)}" alt="" decoding="async" loading="eager" draggable="false">${sceneImage(scene)}</span>`;
}
export function heroCardFace(card,{variant="hand",readyArt=null,compactPreview=false,readyScene=null,handStatus=null}={}){
  if(card?.type!=="CHARACTER")return"";
  const artwork=cardArt(card);
  return artwork||isHeroCard(card)?illustratedCardFace(card,variant,artwork,{readyArt,compactPreview,handStatus,scene:compactPreview?readyScene:cardScenery(card,artwork)}):"";
}
export function spellCardFace(card,{variant="collection",readyArt=null,compactPreview=false}={}){
  if(card?.type!=="SPELL")return"";
  const artwork=cardArt(card);
  return artwork?illustratedCardFace(card,variant,artwork,{spell:true,readyArt,compactPreview}):"";
}

globalThis.CardTacticsHeroCard=Object.freeze({
  face:(card,options)=>heroCardFace(card,options)||spellCardFace(card,options),
  isHero:isHeroCard,ensureStyles:ensureHeroCardStyles,fitName:fitCardTitle,
  introduction:card=>publicCharacterIntroduction(resolveCardCharacter(card))||"角色簡介尚未設定。",
  detail:heroDetailedInformation,describe
});

export class CardHandUI{
  constructor(){
    this.host=document.getElementById("cardPhasePanel");
    this.runtime=null;this.previewId=null;this.detailsOpen=false;this.mulligan=new Set();this.openingHandRef=null;
    this.regions=null;this.regionMarkup=new Map();
    this.remoteCards=null;
    this.previewUpgrade=null;
    this.previewReadyArt=null;this.mountedPreviewId=null;
    this.compactBattlePreview=isMobileGraphicsDevice();
    // Battle only: collection, shop and desktop retain the authored effects.
    this.host.classList.toggle("ct2-mobile-composition",this.compactBattlePreview);
    this.contextRecoveryAt=null;
    ensureHeroCardStyles();
  }
  bind(runtime){
    this.runtime=runtime;
    window.addEventListener("cardtactics:presentation-published",()=>this.render());
    // Delegate interactions once: card image DOM survives unrelated battlefield updates.
    this.host.addEventListener("click",event=>this.handleClick(event));
    // Block new preview/deployment work until the first recovered scene draw.
    document.addEventListener("webglcontextlost",event=>{if(event.target?.id==="battleCanvas")this.contextRecoveryAt=Infinity;},true);
    document.addEventListener("webglcontextrestored",event=>{if(event.target?.id==="battleCanvas")this.contextRecoveryAt=performance.now();},true);
    window.addEventListener("keydown",event=>{
      if(event.key==="Escape"&&this.detailsOpen){this.detailsOpen=false;this.renderPreviewOnly();}
    });
    this.render();
  }
  /** The SAME official hand component reads offline state or a private,
   * read-only remote card view. No client-side gameplay rule or card zone is
   * copied. Remote callbacks issue WebSocket commands to the authority.
   */
  setRemoteCards({phase,matchId,seat,hand,deckCount,opponentHandCount,
    crystals=null,playableCardIds=null,graveyardCardIds=[],canAct,onDecision,onPlayCard,onEndCard,onCancel,hideHand=false,coopDeploy=false}={}){
    if(!['OPENING_HAND','CARD_PHASE','TACTICAL_PHASE'].includes(phase)||
       typeof matchId!=="string"||!matchId||!(hideHand||coopDeploy?[0,1,2,3]:[0,1]).includes(seat)||
       !Array.isArray(hand)||hand.some(card=>typeof card?.id!=="string"||!globalThis.CardDatabase?.get(card.id))||
       !Number.isSafeInteger(deckCount)||deckCount<0||
       !Number.isSafeInteger(opponentHandCount)||opponentHandCount<0||
       (crystals!==null&&(!Number.isSafeInteger(crystals)||crystals<0))||
       typeof onDecision!=="function"||typeof onPlayCard!=="function"||
       typeof onEndCard!=="function"||typeof onCancel!=="function")throw Error("PVP_PRIVATE_CARD_VIEW_INVALID");
    const handIds=hand.map(card=>card.id);
    const handKey=JSON.stringify([matchId,seat,phase==='OPENING_HAND'?'OPENING_HAND':'BATTLE',handIds]);
    const previous=this.remoteCards;
    if(previous?.handKey!==handKey||previous?.phase!==phase||previous?.canAct!==canAct){
      this.mulligan.clear();this.openingHandRef=null;
      this.previewId=null;this.detailsOpen=false;
    }
    this.remoteCards={phase,handIds,handKey,deckCount,opponentHandCount,
      hideHand:hideHand===true,coopDeploy:coopDeploy===true,crystals,graveyardCardIds,playableCardIds:Array.isArray(playableCardIds)?new Set(playableCardIds):null,canAct:canAct===true,onDecision,onPlayCard,onEndCard,onCancel,
      pendingCardId:previous?.handKey===handKey&&previous.phase===phase&&canAct?previous.pendingCardId:null};
    this.render();
  }
  /** Only committed card actions clear the remote target, not socket sends. */
  acceptRemoteCardTarget(){
    if(!this.remoteCards?.pendingCardId)return false;
    this.remoteCards.pendingCardId=null;
    this.previewId=null;this.detailsOpen=false;
    this.render();return true;
  }
  clearRemoteCards(){
    if(!this.remoteCards)return;
    this.remoteCards=null;this.mulligan.clear();this.openingHandRef=null;
    this.previewId=null;this.detailsOpen=false;
    this.render();
  }
  ensureRegions(){
    if(this.regions)return;
    this.regions=new Map();this.regionMarkup.clear();
    const fragment=document.createDocumentFragment();
    for(const name of ["enemy","status","hand","mulligan","preview","details","targeting","actions"]){
      const region=document.createElement("div");
      region.dataset.cardRegion=name;
      fragment.appendChild(region);
      this.regions.set(name,region);
      if(name==="preview"){
        for(const type of ["load","error"])region.addEventListener(type,event=>{
          const img=event.target;
          if(this.mountedPreviewId&&img?.matches?.("img.hero-card__figure,img.battle-card-art-image"))
            this.tracePreview(type==="load"?"CARD_PREVIEW_ART_READY":"CARD_PREVIEW_ART_ERROR",this.mountedPreviewId,img);
        },true);
      }
    }
    this.host.replaceChildren(fragment);
  }
  syncRegion(name,markup){
    const region=this.regions.get(name);
    if(this.regionMarkup.get(name)===markup)return;
    const previousImages=name==="preview"?[...region.querySelectorAll("img")]:[];
    if(name==="preview"){
      this.cancelPreviewUpgrade();
      if(this.mountedPreviewId)this.tracePreview("CARD_PREVIEW_CLOSE",this.mountedPreviewId);
      this.mountedPreviewId=markup?this.previewId:null;
    }
    if(name==="details")releaseSkillIcons(region);
    region.innerHTML=markup;
    if(name==="details")observeSkillIcons(region);
    this.regionMarkup.set(name,markup);
    if(name==="preview"){
      // Detach before clearing source so the hand's own image nodes are untouched.
      for(const img of previousImages){img.removeAttribute("src");img.removeAttribute("data-card-scene");}
      if(this.mountedPreviewId){
        const img=region.querySelector("img.hero-card__figure,img.battle-card-art-image");
        this.tracePreview("CARD_PREVIEW_MOUNTED",this.mountedPreviewId,img);
        if(img?.complete&&img.naturalWidth)this.tracePreview("CARD_PREVIEW_ART_READY",this.mountedPreviewId,img);
      }else this.previewReadyArt=null;
    }
  }
  closePreviewRegions(){
    if(!this.regions)return;
    this.syncRegion("preview","");
    this.syncRegion("details","");
    this.previewReadyArt=null;
    this.host.classList.remove("hero-preview-open","hero-info-open");
  }
  cancelPreviewUpgrade(){
    if(!this.previewUpgrade)return;
    this.previewUpgrade.removeAttribute("src");
    this.previewUpgrade=null;
  }
  upgradePreviewArt(){
    if(this.compactBattlePreview)return;
    const current=this.regions.get("preview")?.querySelector("img[data-preview-upgrade]");
    const target=current?.dataset.previewUpgrade;
    if(!target)return;
    current.removeAttribute("data-preview-upgrade");
    const high=new Image();
    high.className=current.className;high.alt=current.alt;high.draggable=false;high.decoding="async";
    this.previewUpgrade=high;
    high.src=target;
    high.decode().then(()=>{
      // Reuse this exact decoded element. Never overwrite a newer/closed preview.
      if(this.previewUpgrade===high&&current.isConnected)current.replaceWith(high);
    }).catch(()=>{}).finally(()=>{if(this.previewUpgrade===high)this.previewUpgrade=null;});
  }
  readyHandImage(cardId,selector){
    if(!cardId)return null;
    const hand=this.regions?.get("hand");
    for(const button of hand?.querySelectorAll(".fan-card")||[]){
      if(button.dataset.card!==cardId)continue;
      const img=button.querySelector(selector);
      if(img?.complete&&img.naturalWidth>0&&!img.hidden)return img.currentSrc||img.src;
    }
    return null;
  }
  readyPreviewArt(cardId){
    return this.readyHandImage(cardId,"img.hero-card__figure,img.battle-card-art-image");
  }
  cardRecoveryPending(){
    const renderer=globalThis.CardTacticsRenderer;
    if(!renderer)return false;
    if(renderer.engine?._gl?.isContextLost?.())return true;
    // The first returned scene frame is not proof that the asynchronous URL
    // texture recovery queue drained. Reuse the renderer's existing model-load
    // barrier, which releases only after that work and a later rendered frame.
    if(renderer.units?.rosterPilot?.holdingNewModelLoads===true)return true;
    if(this.contextRecoveryAt===null)return false;
    if(this.contextRecoveryAt===Infinity||!(renderer.lastCompletedDrawAt>this.contextRecoveryAt))return true;
    this.contextRecoveryAt=null;
    return false;
  }
  tracePreview(stage,cardId,img=null){
    const diag=globalThis.CardTacticsDiagnostics;
    if(!diag?.isEnabled?.())return;
    const snapshot=globalThis.CardTacticsRenderer?.lastState;
    const phase=snapshot?.phase??this.runtime?.getPhase?.(),round=snapshot?.round,revision=snapshot?.revision;
    const width=img?.naturalWidth||0,height=img?.naturalHeight||0;
    diag.crashStep?.(stage,{phase,round,revision,counts:{width,height}});
    diag.push?.(stage,{cardId,phase,round,revision,artTier:this.compactBattlePreview?"card":"preview",width,height,decodedRgbaBytesEstimate:width*height*4});
  }
  syncHand(markup){
    if(this.regionMarkup.get("hand")===markup)return;
    const region=this.regions.get("hand");
    const parsed=document.createElement("template");
    parsed.innerHTML=markup;
    const nextHand=parsed.content.querySelector(".fan-hand");
    const currentHand=region.querySelector(".fan-hand");
    const visualSignature=button=>button.innerHTML.replace(/<small>[^<]*<\/small>/g,"<small></small>");
    if(!currentHand||!nextHand||!nextHand.querySelector(".fan-card")||!currentHand.querySelector(".fan-card")){
      region.replaceChildren(parsed.content);
      region.querySelectorAll(".fan-card").forEach(button=>button._visualSignature=visualSignature(button));
      this.regionMarkup.set("hand",markup);
      return;
    }
    // Reuse card buttons by card ID (including duplicate occurrences) across draws,
    // order changes, resource changes and selection state. Their image elements survive.
    const reusable=new Map();
    for(const button of currentHand.querySelectorAll(":scope > .fan-card")){
      const id=button.dataset.card;
      if(!reusable.has(id))reusable.set(id,[]);
      reusable.get(id).push(button);
    }
    const updated=[];
    for(const next of [...nextHand.children]){
      if(!next.matches(".fan-card")){
        updated.push(next);
        continue;
      }
      const existing=reusable.get(next.dataset.card)?.shift();
      const nextSignature=visualSignature(next);
      if(!existing){next._visualSignature=nextSignature;updated.push(next);continue;}
      // Compare the authored card face rather than live IMG attributes. An image
      // load/error may add `hidden`, but this must not trigger replacement.
      if(existing._visualSignature!==nextSignature){existing.innerHTML=next.innerHTML;}
      else{
        const oldLabel=existing.querySelector(":scope > small");
        const newLabel=next.querySelector(":scope > small");
        if(oldLabel&&newLabel&&oldLabel.textContent!==newLabel.textContent)oldLabel.textContent=newLabel.textContent;
      }
      existing._visualSignature=nextSignature;
      if(existing.dataset.handIndex!==next.dataset.handIndex)existing.dataset.handIndex=next.dataset.handIndex;
      if(existing.className!==next.className)existing.className=next.className;
      if(existing.disabled!==next.disabled)existing.disabled=next.disabled;
      for(const attr of ["title","aria-label"])if(existing.getAttribute(attr)!==next.getAttribute(attr)){if(next.hasAttribute(attr))existing.setAttribute(attr,next.getAttribute(attr));else existing.removeAttribute(attr);}
      if(existing.style.cssText!==next.style.cssText)existing.style.cssText=next.style.cssText;
      updated.push(existing);
    }
    // Remove spent cards before arranging the survivors. Otherwise a single
    // deployment makes insertBefore detach every unchanged card after that slot,
    // even though those cards are already in the right relative order.
    const retained=new Set(updated);
    for(const node of [...currentHand.children])if(!retained.has(node))node.remove();
    for(let i=0;i<updated.length;i++){
      if(currentHand.children[i]!==updated[i]){
        const node=updated[i],before=currentHand.children[i]||null;
        if(node.parentNode===currentHand&&typeof currentHand.moveBefore==="function")currentHand.moveBefore(node,before);
        else currentHand.insertBefore(node,before);
      }
    }
    this.regionMarkup.set("hand",markup);
  }
  handleClick(event){
    const origin=event.target instanceof Element?event.target:event.target?.parentElement;
    if(!origin)return;
    const close=origin.closest("[data-close-hero-info]");
    if(close&&this.host.contains(close)){
      if(close.dataset.closeHeroInfo==="backdrop"&&event.target!==close)return;
      this.detailsOpen=false;this.renderPreviewOnly();return;
    }
    const button=origin.closest("button");
    if(!button||!this.host.contains(button)||button.disabled)return;
    const remote=this.remoteCards,r=this.runtime;
    const state=remote?{zones:{hand:remote.handIds}}:r?.getCardState();
    const phase=remote?(remote.phase==='TACTICAL_PHASE'?'PLAYER_TURN':'CARD_PHASE'):r?.getPhase();
    if(!r||!state)return;
    const opening=remote?remote.phase==='OPENING_HAND':
      (phase==="CARD_PHASE"&&state.mulliganAvailable&&!state.mulliganDone);
    const reviveTarget=button.dataset.reviveCard;
    if(reviveTarget){
      const cardId=remote?remote.pendingCardId:r.getPendingCard()?.id;
      if(!cardId||globalThis.CardPhaseController.commandKind(globalThis.CardDatabase.get(cardId))!=="GRAVEYARD")return;
      if(remote){
        if(!remote.canAct||!remote.graveyardCardIds.includes(reviveTarget))return;
        if(remote.onPlayCard(cardId,reviveTarget)){remote.pendingCardId=null;remote.canAct=false;}
      }else r.playCard(cardId,reviveTarget);
      this.render();return;
    }
    const id=button.dataset.card;
    if(id){
      if(opening){
        if(remote&&!remote.canAct)return;
        const index=Number(button.dataset.handIndex);
        if(!Number.isInteger(index)||index<0||state.zones.hand[index]!==id||
           globalThis.CardDatabase.get(id)?.mulliganEligible===false)return;
        this.mulligan.has(index)?this.mulligan.delete(index):this.mulligan.add(index);
      }else{
        if(this.cardRecoveryPending()){this.tracePreview("CARD_PREVIEW_RECOVERY_BLOCKED",id);return;}
        this.tracePreview("CARD_PREVIEW_OPEN_BEGIN",id);
        this.previewId=id;this.previewReadyArt={id,src:this.readyPreviewArt(id),scene:this.readyHandImage(id,"img.hero-card__scene")};this.detailsOpen=false;
        this.renderPreviewOnly();return;
      }
      this.render();return;
    }
    switch(button.id){
      case "confirmMulligan":
        if(remote){
          if(!remote.canAct||!this.mulligan.size)return;
          if(remote.onDecision({type:"MULLIGAN",indices:[...this.mulligan].sort((a,b)=>a-b)})){
            remote.canAct=false;this.render();
          }
        }else{
          globalThis.CardPhaseEngine.mulligan(state,[...this.mulligan]);this.mulligan.clear();
          if(!r.maybeAutoEndCardPhase?.())window.dispatchEvent(new CustomEvent("cardtactics:state"));
        }
        break;
      case "keepOpeningHand":
        if(remote){
          if(!remote.canAct)return;
          if(remote.onDecision({type:"KEEP_OPENING_HAND"})){
            remote.canAct=false;this.render();
          }
        }else{
          globalThis.CardPhaseEngine.keepOpeningHand(state);this.mulligan.clear();
          if(!r.maybeAutoEndCardPhase?.())window.dispatchEvent(new CustomEvent("cardtactics:state"));
        }
        break;
      case "confirmCardUse":{
        if(this.cardRecoveryPending()){this.tracePreview("CARD_CONFIRM_RECOVERY_BLOCKED",this.previewId);return;}
        this.tracePreview("CARD_CONFIRM_BEGIN",this.previewId);
        if(remote){
          if(!remote.canAct)return;
          const chosen=this.previewId;
          if(!chosen||(remote.playableCardIds&&!remote.playableCardIds.has(chosen)))return;
          const result=remote.onPlayCard(chosen);
          if(!result)return; // Keep preview when server action was rejected.
          this.previewId=null;this.detailsOpen=false;
          // Keep rejected remote previews, but release accepted previews before
          // warming the confirmed 3D model.
          this.closePreviewRegions();
          if(result==='TARGET'){
            remote.pendingCardId=chosen;
            globalThis.CardTacticsRenderer?.units?.rosterPilot?.warmConfirmedCard?.(globalThis.CardDatabase.get(chosen));
          }
          else remote.canAct=false;
        }else{
          const chosen=this.previewId;this.previewId=null;this.detailsOpen=false;
          // Release the preview DOM before the local deployment action or model warm-up.
          this.closePreviewRegions();
          if(chosen){
            r.playCard(chosen);
            const pending=r.getPendingCard();
            if(pending?.id===chosen)globalThis.CardTacticsRenderer?.units?.rosterPilot?.warmConfirmedCard?.(pending);
          }
        }
        this.render();break;
      }
      case "cancelCardPreview":this.previewId=null;this.detailsOpen=false;this.renderPreviewOnly();break;
      case "openSpellCardInfo":
      case "openHeroCardInfo":this.detailsOpen=true;this.renderPreviewOnly();break;
      case "cancelCardTarget":
        this.previewId=null;
        if(remote){remote.pendingCardId=null;remote.onCancel();}
        else r.cancelCard();
        globalThis.CardTacticsRenderer?.units?.rosterPilot?.cancelConfirmedCard?.();
        this.render();break;
      case "endCardPhase":
        if(remote){
          if(!remote.canAct||remote.pendingCardId)return;
          if(remote.onEndCard()){remote.canAct=false;this.render();}
        }else r.endCardPhase();
        break;
    }
  }
  // UI-only preview changes must not recalculate every hand face or action row.
  // A published game/remote snapshot still goes through the complete render().
  renderPreviewOnly(){
    if(!this.compactBattlePreview||!this.regions||!this.runtime||this.host.hidden)return this.render();
    const r=this.runtime,remote=this.remoteCards;
    const state=remote?{zones:{hand:remote.handIds}}:r.getCardState();
    const phase=remote?(remote.phase==="CARD_PHASE"?"CARD_PHASE":remote.phase):r.getPhase();
    const opening=remote?remote.phase==="OPENING_HAND":state?.mulliganAvailable&&!state.mulliganDone;
    const pending=remote?remote.pendingCardId:r.getPendingCard();
    if(!state||phase!=="CARD_PHASE"||opening||pending||remote?.hideHand||
      (this.previewId&&!state.zones?.hand?.includes(this.previewId)))return this.render();
    const preview=this.previewId?globalThis.CardDatabase.get(this.previewId):null;
    const start=performance.now();
    this.syncPreviewRegions(preview,remote);
    const diag=globalThis.CardTacticsDiagnostics;
    if(diag?.isEnabled?.()){
      const ms=Math.round((performance.now()-start)*100)/100;
      diag.recordPerf?.("cardPreview.uiSync",ms);
      diag.push?.("CARD_PREVIEW_UI_SYNC",{cardId:preview?.id??null,mode:"preview-only",ms,
        round:globalThis.CardTacticsRenderer?.lastState?.round??null,phase});
    }
  }
  syncPreviewRegions(preview,remote){
    if(!preview){
      this.closePreviewRegions();return;
    }
    const previousInfoScroll=this.regions?.get("details")?.querySelector(".hero-info-content")?.scrollTop||0;
    const ready=this.previewReadyArt?.id===preview?.id?this.previewReadyArt:null;
    const previewOptions={variant:"preview",readyArt:ready?.src??null,readyScene:ready?.scene??null,compactPreview:this.compactBattlePreview};
    const characterPreviewFace=heroCardFace(preview,previewOptions),spellPreviewFace=spellCardFace(preview,previewOptions);
    const framedFace=characterPreviewFace||spellPreviewFace,framedPreview=!!framedFace;
    this.host.classList.toggle("hero-preview-open",framedPreview);
    this.host.classList.toggle("hero-info-open",this.detailsOpen&&framedPreview);
    const rawPreviewArt=preview?cardArt(preview):null,art=(this.compactBattlePreview&&ready?.src)||globalThis.VisualDatabase?.artworkUrl?.(rawPreviewArt,this.compactBattlePreview?"card":"preview")||rawPreviewArt;
    const previewHtml=preview?`<div class="card-preview ${framedPreview?"hero-preview":""}">${framedFace||`<div class="preview-card-face">${legacyBattleArt("preview-art",art,this.compactBattlePreview?ready?.scene:cardScenery(preview,rawPreviewArt))}<span class="preview-cost">${preview.cost}</span><strong>${esc(preview.name)}</strong><small>${esc(preview.type)}</small><p>${esc(describe(preview))}</p></div>`}<div class="preview-actions"><button id="confirmCardUse" ${remote&&!remote.canAct?"disabled":""}>使用</button>${framedPreview?`<button id="${characterPreviewFace?"openHeroCardInfo":"openSpellCardInfo"}" type="button">詳細資訊</button>`:""}<button id="cancelCardPreview">取消</button></div></div>`:"";
    this.syncRegion("preview",previewHtml);
    this.upgradePreviewArt();
    this.syncRegion("details",this.detailsOpen&&framedPreview?(characterPreviewFace?heroDetailedInformation(preview):spellDetailedInformation(preview)):"");
    const scroller=this.regions.get("details").querySelector(".hero-info-content");
    if(scroller)scroller.scrollTop=previousInfoScroll;
  }
  render(){
    const r=this.runtime;if(!r)return;
    const remote=this.remoteCards;
    this.host.hidden=remote?.hideHand===true;
    if(this.host.hidden){
      this.previewId=null;this.detailsOpen=false;this.previewReadyArt=null;
      this.closePreviewRegions();
      return;
    }
    const state=remote?{
      zones:{hand:remote.handIds,deck:{length:remote.deckCount}},
      mulliganAvailable:remote.phase==='OPENING_HAND',
      mulliganDone:remote.phase!=='OPENING_HAND',
      active:remote.phase==='CARD_PHASE',crystals:remote.crystals
    }:r.getCardState();
    const phase=remote?(remote.phase==='TACTICAL_PHASE'?'PLAYER_TURN':'CARD_PHASE'):r.getPhase();
    const pending=remote?.pendingCardId?globalThis.CardDatabase.get(remote.pendingCardId):
      remote?null:r.getPendingCard();
    const enemy=remote?null:r.getEnemyCardState?.();
    const view=remote?null:r.getEnemyPresentation?.();
    if(!state){
      this.previewId=null;this.detailsOpen=false;this.mulligan.clear();this.openingHandRef=null;
      this.cancelPreviewUpgrade();
      if(this.regions){this.closePreviewRegions();this.host.replaceChildren();this.regions=null;this.regionMarkup.clear();}
      return;
    }
    this.host.classList.toggle("battle-pass-through",phase!=="CARD_PHASE");
    if(phase!=="CARD_PHASE"){this.previewId=null;this.detailsOpen=false;}
    const cards=globalThis.CardDatabase.list(state.zones.hand),opening=phase==="CARD_PHASE"&&state.mulliganAvailable&&!state.mulliganDone;
    // A new match gets a new hand array: do not carry slot choices across
    // games. The game engine and UI both identify a duplicate by hand index.
    if(opening){
      const sourceKey=remote?remote.handKey:state.zones.hand;
      if(this.openingHandRef!==sourceKey){this.openingHandRef=sourceKey;this.mulligan.clear();}
    }else{this.openingHandRef=null;this.mulligan.clear();}
    if(pending){this.previewId=null;this.detailsOpen=false;}
    if(this.previewId&&!cards.some(c=>c.id===this.previewId)){this.previewId=null;this.detailsOpen=false;}
    const preview=this.previewId?globalThis.CardDatabase.get(this.previewId):null,targeting=!!pending;
    const enemyMotion=phase==="ENEMY_TURN"?(view?.kind==="DRAW"?"enemy-draw":view?.kind==="CARD_SELECT"?"enemy-select":"enemy-thinking"):"";
    const enemyHtml=remote?.coopDeploy||(!remote&&r.getStage?.()?.mode==="CAMPAIGN")?"":remote?`<div class="opponent-hand">${Array.from({length:remote.opponentHandCount},(_,i)=>`<i class="opponent-card-back" style="--fan:${i-(remote.opponentHandCount-1)/2};--i:${i}"></i>`).join("")}</div><div class="opponent-meta">對手手牌 ${remote.opponentHandCount} 張｜${remote.canAct?"輪到你操作":"等待對手"}</div>`
      :enemy?`<div class="opponent-hand ${enemyMotion}">${Array.from({length:enemy.zones?.hand?.length||0},(_,i)=>`<i class="opponent-card-back" style="--fan:${i-((enemy.zones?.hand?.length||1)-1)/2};--i:${i}"></i>`).join("")}</div><div class="opponent-meta">敵方　💎 ${enemy.crystals||0}/${enemy.crystalCapacity||0}　牌庫 ${enemy.zones?.deck?.length||0}</div>${phase==="ENEMY_TURN"?`<div class="opponent-message">${esc(view?.message||"敵方思考中…")}</div>`:""}`:"";
    const hand=cards.map((c,i)=>{const rawArt=cardArt(c),art=globalThis.VisualDatabase?.artworkUrl?.(rawArt,"card")||rawArt,off=i-(cards.length-1)/2,selected=this.mulligan.has(i),disabled=remote?(remote.phase==='TACTICAL_PHASE'||!remote.canAct||!!pending||(opening?c.mulliganEligible===false:
      !(remote.playableCardIds?remote.playableCardIds.has(c.id):globalThis.CardPhaseEngine.canPlay(state,c)))):
      (opening?c.mulliganEligible===false:!(phase==="CARD_PHASE"&&(r.canPlayCard?.(c.id)??globalThis.CardPhaseEngine.canPlay(state,c)))),framedFace=heroCardFace(c,{variant:"hand",handStatus:opening?(selected?"將換掉":"保留"):null})||spellCardFace(c,{variant:"hand"}),reason=disabled?disabledCardReason(c,{phase,opening,pending,remote,state}):"";return`<button class="fan-card ${framedFace?"hero-fan-card":""} ${selected?"mulligan-selected":""} ${pending?.id===c.id?"pending":""}" data-card="${esc(c.id)}" data-hand-index="${i}" style="--fan:${off};--i:${i}" ${disabled?`disabled title="${esc(reason)}" aria-label="${esc(c.name+": "+reason)}"`:""}>${framedFace||`${legacyBattleArt("fan-art",art,cardScenery(c,rawArt))}<span class="fan-sheen"></span><span class="fan-cost">${c.cost}</span><span class="fan-name">${esc(c.name)}</span><small>${opening?(selected?"將換掉":"保留"):(c.type==="CHARACTER"?(c.unitType==="HERO"?"HERO":"UNIT"):(c.spellType||"SPELL"))}</small>`}</button>`}).join("");
    const mulliganHtml=opening?`<div class="mulligan-guide"><strong>起手換牌</strong><span>選擇不要的牌；整場僅一次。</span></div><div class="mulligan-actions"><button id="confirmMulligan" ${this.mulligan.size&&(!remote||remote.canAct)?"":"disabled"}>換掉 ${this.mulligan.size} 張</button><button id="keepOpeningHand" ${remote&&!remote.canAct?"disabled":""}>全部保留</button></div>`:"";
    const reviveChoices=pending&&globalThis.CardPhaseController.commandKind(pending)==="GRAVEYARD"?
      (remote?remote.graveyardCardIds:globalThis.CardPhaseEngine.reviveChoices(state)):null;
    const reviveLabel=({en:"Choose a fallen character to return to your hand",ja:"\u5893\u5730\u304b\u3089\u624b\u672d\u306b\u623b\u3059\u30ad\u30e3\u30e9\u30af\u30bf\u30fc\u3092\u9078\u629e"})[globalThis.document?.documentElement?.lang?.split("-")[0]]||"\u9078\u64c7\u5893\u5730\u89d2\u8272\u5361\uff0c\u8fd4\u56de\u624b\u724c";
    const reviveHtml=reviveChoices? `<div class="card-targeting-bar"><button id="cancelCardTarget">×</button><strong>${esc(reviveLabel)}</strong>${reviveChoices.map(id=>`<button data-revive-card="${esc(id)}">${esc(globalThis.CardDatabase.get(id)?.name||id)}</button>`).join("")}</div>` : null;
    const targetingHtml=reviveHtml??(targeting?`<div class="card-targeting-bar"><button id="cancelCardTarget">← 取消</button><strong>${esc(pending.name)}</strong><span>${pending.type==="CHARACTER"?"請選擇出生區中的部署格":"請在戰場選擇目標"}</span></div>`:"");
    const actionsHtml=!opening&&!targeting&&phase==="CARD_PHASE"?`<div class="card-phase-actions"><button id="endCardPhase" ${remote&&!remote.canAct?"disabled":""}>${remote?.coopDeploy?"返回戰場":"結束卡牌階段"}</button></div>`:"";
    this.ensureRegions();
    // Render by independent regions. Unchanged hand/preview image elements keep their identity.
    this.syncRegion("enemy",enemyHtml);
    this.syncRegion("status",remote
      ?`<div class="battle-resource">${remote.phase==='OPENING_HAND'?"雙人 PVP｜起手牌":`💎 ${remote.crystals??"?"}`}</div>${remote.coopDeploy?"":`<div class="battle-deck-count">牌庫 ${remote.deckCount} 張</div>`}`
      :`<div class="battle-resource">💎 ${state.crystals}/${state.crystalCapacity||state.startingCrystals||4}</div><div class="battle-deck-count">牌庫 ${state.zones.deck.length}</div>`);
    this.syncHand(`<div class="fan-hand">${hand||`<div class="deck-empty">目前沒有手牌</div>`}</div>`);
    this.syncRegion("mulligan",mulliganHtml);
    this.syncPreviewRegions(opening||targeting?null:preview,remote);
    this.syncRegion("targeting",targetingHtml);
    this.syncRegion("actions",actionsHtml);
  }
}
