/**
 * The ONE tactical command menu presenter for local, Gemini, and online PvP.
 * It owns DOM nodes/classes only. The source of action choices and their
 * execution is injected by the game runtime (offline) or canonical server
 * projection (online); it never infers legality, range, or combat outcomes.
 */
/**
 * Canonical menu structure shared by the original local tactical runtime and
 * the online input adapter. This module contains UI structure, never rules.
 * Actions already have legality/availability determined by the caller's
 * official engine or server projection; never invent options on the client.
 */
export function battleCommandEntries({capture=null,portal=null,canAttack=true,
  hasItems=true,hasDialogue=false,hasSpecial=true,chests=[]}={}) {
  const entries=[];
  if(portal?.reachable)entries.push({id:'EXPEDITION_PORTAL',label:portal.ready?portal.label:'傳送門尚未開啟',disabled:!portal.ready});
  if(capture)entries.push({id:'CAPTURE',label:`佔領｜${capture.name}`});
  if(canAttack)entries.push({id:'ATTACK',label:'攻擊'});
  entries.push({id:'STATUS',label:'狀態'});
  if(hasItems)entries.push({id:'ITEMS',label:'道具'});
  for(const chest of chests)entries.push({id:'OPEN_CHEST',chestId:chest.chestId,label:`開箱｜${chest.name}`});
  if(hasDialogue===true)entries.push({id:'DIALOGUE',label:'對話'});
  if(hasSpecial)entries.push({id:'SPECIAL',label:'魔法／特殊技能'});
  entries.push({id:'WAIT',label:'待機'});
  return entries;
}

/** One original item-menu hierarchy for offline, Gemini, and PvP.
 * All availability booleans are certified by the caller's official rule engine;
 * this function never checks resources, adjacency or inventory itself.
 */
export function battleItemMenuEntries({mode='item-menu',items=[],ground=[],chests=[],allies=[],interactionAvailable=false,separateLogistics=false}={}){
  const result=[];
  if(mode==='item-menu'){
    if(!items.length&&!ground.length&&!chests.length)result.push({id:'EMPTY',label:'沒有可用道具',disabled:true});
    for(const item of items){
      if(Array.isArray(item.choices)){
        for(const choice of item.choices)result.push({id:'USE',payloadId:item.payloadId,effectId:choice.id,...(item.itemId?{itemId:item.itemId}:{}),
          label:`${item.name}｜${choice.label}`,disabled:choice.usable!==true});
      }else result.push({id:'USE',payloadId:item.payloadId,...(item.itemId?{itemId:item.itemId}:{}),label:`使用｜${item.name}`,disabled:item.usable!==true});
    }
    for(const entry of ground)result.push({id:'PICKUP',groundId:entry.groundId,...(entry.itemId?{itemId:entry.itemId}:{}),
      label:`${separateLogistics?'撿拾':'拾取'}｜${entry.name}`,disabled:entry.usable!==true});
    for(const chest of chests)result.push({id:'OPEN_CHEST',chestId:chest.chestId,
      label:`開啟｜${chest.name}`,disabled:!interactionAvailable});
    if(items.length&&separateLogistics){
      result.push({id:'OPEN_DROP',label:'放到地上',disabled:!interactionAvailable});
      result.push({id:'OPEN_TRANSFER',label:'交付隊友',disabled:!interactionAvailable||!allies.some(ally=>ally.canReceive!==false)});
    }else if(items.length)result.push({id:'OPEN_MANAGE',label:'放下／轉交',disabled:!interactionAvailable});
  }else if(['item-manage','item-drop','item-transfer'].includes(mode)){
    for(const item of items){
      if(mode!=='item-transfer')result.push({id:'DROP',payloadId:item.payloadId,...(item.itemId?{itemId:item.itemId}:{}),
        label:`${mode==='item-drop'?'放到地上':'放下'}｜${item.name}`,disabled:!interactionAvailable});
      if(mode!=='item-drop')for(const ally of allies)result.push({id:'TRANSFER',payloadId:item.payloadId,targetUnitId:ally.unitId,...(item.itemId?{itemId:item.itemId}:{}),
        label:`交給 ${ally.name}｜${item.name}`,disabled:!interactionAvailable||ally.canReceive===false});
    }
  }
  return result;
}

/** The SkillDatabase category is the only classification source. */
export function battleSkillCategory(skill) {
  if(!skill || !['ATTACK','MAGIC','SPECIAL'].includes(skill.category))return null;
  return skill.category==='ATTACK'?'attack':'special';
}

export function battleSkillsForMenu(skills,{mode='attack-menu',memoryIds=new Set()}={}) {
  if(!Array.isArray(skills))return [];
  if(mode==='blood-memory-menu')return skills.filter(s=>memoryIds.has(s.id));
  const category=mode==='attack-menu'?'attack':mode==='special-menu'?'special':null;
  if(!category)return [];
  return skills.filter(s=>!memoryIds.has(s.id) && battleSkillCategory(s)===category);
}

/** Format exactly the same skill label in local and online menus.
 * PvP obtains range/resource text from the canonical server projection.
 */
export function battleSkillButtonLabel(skill,range=null,resourceLabel=null){
  if(!skill?.name)return '';
  if(!range||!Number.isFinite(range.min)||!Number.isFinite(range.max)||
     typeof resourceLabel!=='string'||!resourceLabel)return skill.name;
  return `${skill.name}｜射程 ${range.min}-${range.max}｜${resourceLabel}`;
}


/** Shared skill flow. A host provides the official roster and actions it can
 * actually take. A missing action stays visible but inert, never invented. */
export function renderBattleSkillFlow({skills,mode,memoryIds,optionFor,add,onBack,extraRows=[]}){
  const section=battleSkillsForMenu(skills,{mode,memoryIds});
  for(const skill of section){
    const option=optionFor(skill);
    const label=option?.label||battleSkillButtonLabel(skill,option?.range??skill.range,
      option?.resourceLabel??skill.resourceLabel);
    // The host supplies only current legal targets, never hidden plant data.
    const missingTreeTarget=option?.hasLegalTarget===false&&
      skill.targeting?.requiresObservationNetwork==="PLANT"&&skill.targeting?.treeProximity;
    add(missingTreeTarget?`${label}｜無可選目標（須活樹與森語）`:label,
      option?.choose||(()=>{}),{skill,disabled:!option?.choose||option.disabled===true||!!missingTreeTarget});
  }
  for(const row of extraRows)add(row.label,row.choose,{skill:row.skill,disabled:row.disabled});
  add('返回',onBack);
}

export function battleSkillFolders({mode,memoryCount=0,hasForms=false}={}){
  if(mode!=='special-menu')return [];
  const folders=[];
  if(memoryCount>0)folders.push({id:'memory',label:`血液記憶（${memoryCount}）`});
  if(hasForms)folders.push({id:'forms',label:'變身'});
  return folders;
}

export function renderBattleSkillVariants({variants,add,onBack,backLabel='返回'}){
  for(const entry of variants)add(entry.name||entry.id,entry.choose||(()=>{}),
    {skill:entry.skill,disabled:!entry.choose||entry.disabled===true});
  add(backLabel,onBack);
}

export const battleAreaAimLabel=(skill,count)=>`確認${skill.name}｜影響 ${count} 格`;
export function renderBattleSkillAim({skill,count=0,area=false,drag=false,unavailable,confirm,cancel,add,heading}){
  let button=null;
  if(area){
    if(count||!drag)button=add(count||!unavailable?battleAreaAimLabel(skill,count):unavailable,confirm||(()=>{}),{disabled:!count||!confirm});
    else add(unavailable||'目前沒有合法瞄準地格',()=>{},{disabled:true});
    if(drag&&count)heading?.('拖曳橘色範圍｜點藍格重新定位');
  }
  if(cancel)add('取消施放',cancel);
  return button;
}

/** UI steps only. Rule classification and legal inputs come from the host. */
export function battleSkillStep({variants=false,fixedArea=false,self=false,enchantment=false,tile=false}={}){
  if(variants)return 'variants';
  if(fixedArea)return 'fixed-area';
  if(self)return 'self';
  if(enchantment)return 'enchantment';
  return tile?'tile':'unit';
}

// One roster-order identity/recipient grouping model for local and PvP weapon enchanting.
// Presentation only: the server or TacticalActionController certifies all choices.
export const ENCHANT_RECIPIENT_DIGITS=Object.freeze(["①","②","③","④","⑤","⑥","⑦","⑧","⑨","⑩","⑪","⑫","⑬","⑭","⑮","⑯","⑰","⑱","⑲","⑳"]);
export function enchantmentRecipientGroups(candidates=[],toTarget=entry=>entry.target,toWeapon=entry=>entry.weapon){
  const groups=new Map();
  for(const entry of candidates){
    const target=toTarget(entry),weapon=toWeapon(entry);
    if(!target?.id||!weapon)continue;
    if(!groups.has(target.id))groups.set(target.id,{target,weapons:[]});
    groups.get(target.id).weapons.push(weapon);
  }
  return [...groups.values()];
}
export function enchantRecipientMark(ordinal){return ENCHANT_RECIPIENT_DIGITS[ordinal-1]||`#${ordinal}`;}
export const enchantWeaponIcon=kind=>({BOW:"🏹",POLEARM:"🔱",TRIDENT:"🔱",HAMMER:"🔨",KNIFE:"🗡",RAPIER:"🗡",GREATSWORD:"⚔",SWORD:"⚔"}[String(kind||'').toUpperCase()]||"⚔");

/** Same native numbered map marker used by local TacticalGame and PvP.
 * Pure DOM presentation. No new scene, renderer, calculation or game state. */
export function createCompactCharacterPortrait(characterId){
  const src=globalThis.VisualDatabase?.characterHudPortrait?.(characterId);
  if(!src)return null;
  const frame=document.createElement('span');frame.className='compact-character-portrait';
  const image=document.createElement('img');image.alt='';image.loading='eager';image.decoding='async';
  image.hidden=true;image.width=26;image.height=26;
  image.onload=()=>{globalThis.VisualDatabase?.applyHudPortraitCrop?.(image,characterId);image.hidden=false;};
  image.onerror=()=>{frame.hidden=true;};
  frame.appendChild(image);image.src=new URL(src,document.baseURI).href;
  return frame;
}

export function createEnchantmentRecipientMarker({self=false,identity=null,onSelect=()=>{}}={}){
  const marker=document.createElement('button');marker.type='button';
  marker.className='enchant-recipient-marker';
  marker.textContent=self?'自己':identity?.mark||'?';
  marker.title=`${self?'自己':`${identity?.name||'角色'} ${identity?.mark||''}`}｜點選查看附魔武器`;
  marker.setAttribute('aria-label',marker.title);
  marker.style.cssText='position:fixed;transform:translate(-50%,-100%);min-width:30px;height:30px;z-index:120;border:2px solid #6f9bb8;border-radius:50%;color:#fff3ca;background:#10283ce8;font:bold 14px system-ui;pointer-events:auto;touch-action:manipulation;padding:2px 5px;white-space:nowrap;';
  marker.addEventListener('pointerdown',event=>event.stopPropagation());
  marker.addEventListener('click',event=>{event.stopPropagation();onSelect();});
  return marker;
}

/** One input lifecycle for the existing read-only skill inspector; no new tooltip or game command. */
export function bindSkillInspectionInput(root,{registry,show,hide,tooltipId,win=window,doc=document}){
  const HOLD_MS=420,HOVER_MS=300,SLOP=12;
  const screen=root.closest?.('.game-screen');
  const screenActive=()=>!screen||screen.classList.contains('active');
  let active=null,consumed=null,pointerModality=false;
  const buttonFor=target=>{const b=target?.closest?.('button');return b&&root.contains(b)&&registry.has(b)?b:null;};
  const usable=b=>screenActive()&&b?.isConnected&&root.contains(b)&&registry.has(b);
  const clear=()=>{
    if(active?.timer!=null)win.clearTimeout(active.timer);
    if(active?.shown){const b=active.button,parts=(b.getAttribute('aria-describedby')||'').split(/\s+/).filter(x=>x&&x!==tooltipId);if(parts.length)b.setAttribute('aria-describedby',parts.join(' '));else b.removeAttribute('aria-describedby');}
    active=null;hide();
  };
  const schedule=(button,kind,point,pointerId=null)=>{
    clear();if(!usable(button))return;
    const record={button,kind,pointerId,x:point?.x,y:point?.y,timer:null,shown:false};active=record;
    record.timer=win.setTimeout(()=>{
      if(active!==record||!usable(button)){if(active===record)clear();return;}
      record.timer=null;record.shown=true;
      if(kind==='hold')consumed=button;
      button.setAttribute('aria-describedby',[...new Set((button.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).concat(tooltipId))].join(' '));
      show(button,registry.get(button),point);
    },kind==='hold'?HOLD_MS:kind==='focus'?0:HOVER_MS);
  };
  const canHover=e=>e.pointerType==='mouse'&&win.matchMedia?.('(any-hover: hover) and (any-pointer: fine)').matches===true;
  root.addEventListener('pointerover',e=>{
    if(!canHover(e)||e.buttons!==0)return;
    const b=buttonFor(e.target);if(!b||b===buttonFor(e.relatedTarget)||active?.button===b)return;
    schedule(b,'hover',{x:e.clientX,y:e.clientY},e.pointerId);
  });
  root.addEventListener('pointerout',e=>{
    if(active?.kind==='hover'&&e.pointerType==='mouse'&&buttonFor(e.target)===active.button&&buttonFor(e.relatedTarget)!==active.button)clear();
  });
  root.addEventListener('pointerdown',e=>{
    pointerModality=true;consumed=null;clear();const b=buttonFor(e.target);
    // Mouse uses hover; touch/pen retain the existing press-and-hold contract.
    if(!b||e.pointerType==='mouse'||(e.button!==0&&e.pointerType!=='touch'))return;
    schedule(b,'hold',{x:e.clientX,y:e.clientY},e.pointerId);
  });
  win.addEventListener('pointermove',e=>{
    const h=active;if(h?.kind==='hold'&&h.pointerId===e.pointerId&&Math.hypot(e.clientX-h.x,e.clientY-h.y)>SLOP)clear();
  });
  const finish=e=>{if(active?.kind==='hold'&&active.pointerId===e.pointerId)clear();};
  win.addEventListener('pointerup',finish);win.addEventListener('pointercancel',finish);
  root.addEventListener('focusin',e=>{const b=buttonFor(e.target);if(!pointerModality&&b?.matches?.(':focus-visible')&&active?.kind!=='hold')schedule(b,'focus',null);});
  root.addEventListener('focusout',e=>{if(active?.kind==='focus'&&buttonFor(e.target)===active.button&&buttonFor(e.relatedTarget)!==active.button)clear();});
  doc.addEventListener('keydown',e=>{pointerModality=false;if(!active||active.kind!=='hold')consumed=null;if(e.key==='Escape'&&active)clear();});
  win.addEventListener('blur',clear);doc.addEventListener('visibilitychange',()=>{if(doc.hidden)clear();});
  root.addEventListener('click',e=>{
    const b=buttonFor(e.target);if(b&&b===consumed){e.preventDefault();e.stopImmediatePropagation();consumed=null;return;}
    if(active)clear();
  },true);
  for(const kind of ['contextmenu','selectstart'])root.addEventListener(kind,e=>{if(buttonFor(e.target))e.preventDefault();});
  // PvP may replace the same root without calling TacticalGame.renderPanel.
  // Watch only command DOM removals; no animation loop or global subtree scan.
  const observer=win.MutationObserver?new win.MutationObserver(()=>{if(active&&!usable(active.button))clear();if(consumed&&!usable(consumed))consumed=null;}):null;
  observer?.observe(root,{childList:true,subtree:true});
  // ShellUI.show toggles the battle screen class without replacing its buttons.
  // The tooltip is body-owned, so hiding that screen must also clear it.
  if(screen)observer?.observe(screen,{attributes:true,attributeFilter:['class']});
  return {dismiss:clear};
}

// Shared native DOM skill art, used by battle commands and existing card/status details.
// This observer owns only still-unseen icon spans; a loaded atlas URL is shared by browser cache.
const ICON_SELECTOR='[data-skill-icon]';
let skillIconObserver=null;
function iconData(key){
  return typeof key==='string'&&key.startsWith('item:')?globalThis.VisualDatabase?.itemIcon?.(key.slice(5)):globalThis.VisualDatabase?.skillIcon?.(key);
}
export function itemIconMarkup(itemId){return typeof itemId==='string'?skillIconMarkup('item:'+itemId):'';}
function iconKey(skill){
  const key=typeof skill==='string'?skill:globalThis.SkillDatabase?.semanticIconId?.(skill);
  return iconData(key)?key:null;
}
export function skillIconMarkup(skill){
  const key=iconKey(skill);
  return key&&/^[A-Za-z0-9_:-]+$/.test(key)?`<span class="skill-icon" data-skill-icon="${key}" aria-hidden="true"></span>`:'';
}
function revealSkillIcon(node){
  if(!node?.isConnected||!node.getClientRects?.().length)return;
  const data=iconData(node.dataset.skillIcon);
  if(!data)return;
  node.style.backgroundImage=`url("${new URL(data.url,document.baseURI).href}")`;
  const columns=data.columns??4,rows=data.rows??3;
  node.style.backgroundSize=`${columns*100}% ${rows*100}%`;
  node.style.backgroundPosition=`${data.column*100/(columns-1)}% ${data.row*100/(rows-1)}%`;
  node.dataset.skillIconReady='1';skillIconObserver?.unobserve(node);
}
function visitSkillIcons(root,fn){
  if(root?.matches?.(ICON_SELECTOR))fn(root);
  for(const node of root?.querySelectorAll?.(ICON_SELECTOR)||[])fn(node);
}
export function observeSkillIcons(root){
  if(typeof document==='undefined')return;
  if(!skillIconObserver&&typeof IntersectionObserver==='function'){
    skillIconObserver=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting,intersectionRatio} of entries)
        if(isIntersecting&&intersectionRatio>0)revealSkillIcon(target);
    });
  }
  visitSkillIcons(root,node=>{
    if(node.dataset.skillIconReady)return;
    if(skillIconObserver)skillIconObserver.observe(node);
    // Obsolete engines without IntersectionObserver retain text and a neutral icon placeholder.
    // Never load all hidden detail rows as a fallback.
  });
}
export function releaseSkillIcons(root){
  if(skillIconObserver)visitSkillIcons(root,node=>skillIconObserver.unobserve(node));
}
function attachSkillIcon(host,skill){
  const key=iconKey(skill);if(!key||!host?.prepend||typeof document==='undefined')return;
  if(host.querySelector?.(':scope > .skill-icon'))return;
  const node=document.createElement('span');node.className='skill-icon';
  node.dataset.skillIcon=key;node.setAttribute('aria-hidden','true');
  host.classList?.add('has-skill-icon');host.prepend(node);observeSkillIcons(node);
}

export class BattleCommandMenuUI {
  // The original TacticalGame long-press inspector watches this one registry.
  // Both its local buttons and PvP buttons register official SkillDatabase
  // descriptions here. There is no parallel online tooltip implementation.
  static skillRegistry=new WeakMap();
  registerSkill(button,skill){
    if(button&&skill){BattleCommandMenuUI.skillRegistry.set(button,skill);attachSkillIcon(button,skill);}
    return button;
  }
  registerItemIcon(button,itemId){if(itemId)attachSkillIcon(button,'item:'+itemId);return button;}
  constructor(root) {
    if (!root || typeof root.appendChild !== 'function')
      throw Error('BATTLE_COMMAND_MENU_ROOT_REQUIRED');
    this.root=root;
  }
  clear({reaction=false}={}){
    releaseSkillIcons(this.root);this.root.replaceChildren();
    this.root.classList.remove('enemy-reaction-panel','command-panel-collapsed','engagement-overlay');
    if(reaction)this.root.classList.add('enemy-reaction-panel');
  }
  button(label,onClick,{disabled=false,inspectable=false}={}){
    const button=document.createElement('button');
    button.type='button';button.textContent=String(label);
    button.className='action-button';
    if(inspectable){
      button.style.webkitTouchCallout='none';
      button.style.webkitUserSelect='none';button.style.userSelect='none';
      if(disabled){button.setAttribute('aria-disabled','true');button.style.opacity='.55';}
      button.onclick=()=>{if(!disabled)onClick();};
    }else{
      button.disabled=!!disabled;
      button.onclick=()=>{if(!disabled)onClick();};
    }
    this.root.appendChild(button);
    return button;
  }
  heading(text){
    const heading=document.createElement('strong');
    heading.textContent=String(text);this.root.appendChild(heading);
    return heading;
  }
  // The SAME engagement panel used by solo/Gemini and the remote authority.
  // The caller supplies official actions and, when available, official preview.
  // Only pass units from the viewer's current projection. Never resolve a
  // missing id through the roster, previous snapshot or pending attack.
  static engagementSides(attacker,defender,viewerTeam){
    const side=unit=>{
      if(!unit||unit.hidden||unit.redacted||unit.visible===false||unit.revealed===false)return null;
      const neutral=['N','NEUTRAL'].includes(unit.team);
      const characterId=unit.characterId||unit.character?.id;
      const name=unit.name||unit.character?.name||
        (characterId&&globalThis.CharacterDatabase?.get?.(characterId)?.name)||characterId;
      return {name,characterId,
        relation:neutral?'neutral':unit.team===viewerTeam?'friend':
          ['P','E','PLAYER','ENEMY'].includes(unit.team)?'enemy':'unknown'};
    };
    return {attackerSide:side(attacker),defenderSide:side(defender)};
  }
  engagementPortrait(side){
    const ring=document.createElement('div');
    ring.className='engagement-portrait '+(side?.relation||'unknown');
    ring.setAttribute('aria-hidden','true');
    const fallback=document.createElement('span');
    fallback.textContent=Array.from(side?.name||'?')[0];
    ring.appendChild(fallback);
    const src=side?.characterId&&globalThis.VisualDatabase?.characterHudPortrait?.(side.characterId);
    if(src){
      const image=document.createElement('img');
      image.alt='';image.decoding='async';image.width=30;image.height=30;image.hidden=true;
      image.onload=()=>{globalThis.VisualDatabase?.applyHudPortraitCrop?.(image,side?.characterId);image.hidden=false;fallback.hidden=true;};
      image.onerror=()=>{image.hidden=true;fallback.hidden=false;};
      ring.appendChild(image);image.src=src;
    }
    return ring;
  }
  renderEngagementModel(model,{forecast=null,onAction=()=>{}}={}){
    this.clear({reaction:model?.mode!=='support-select'});
    this.root.classList.add('engagement-overlay');
    this.heading(model?.mode==='support-select'?'我方交戰準備':'敵方攻擊・選擇應對');
    const incoming=document.createElement('div');incoming.className='engagement-threat';
    const actor=document.createElement('strong');
    actor.textContent=`${model?.attackerName||'未知'} → ${model?.defenderName||'未知'}`;
    const skill=document.createElement('span');
    skill.textContent=`使用技能：${model?.skillName||'未知技能'}${model?.attackType?`｜${model.attackType}`:''}`;
    const copy=document.createElement('div');copy.className='engagement-copy';
    copy.appendChild(actor);copy.appendChild(skill);
    incoming.appendChild(this.engagementPortrait(model?.attackerSide));
    incoming.appendChild(copy);
    incoming.appendChild(this.engagementPortrait(model?.defenderSide));
    this.root.appendChild(incoming);attachSkillIcon(skill,model?.semanticIconId);
    if(forecast)this.root.appendChild(forecast);
    const actionButton=action=>{
      const button=document.createElement('button');
      button.type='button';button.textContent=action.label;button.disabled=!!action.disabled;
      button.onclick=()=>{if(!button.disabled)onAction(action.id,action.payload||{});};
      // Action payloads remain untouched; icon identity is presentation metadata only.
      attachSkillIcon(button,action.semanticIconId);
      return button;
    };
    for(const group of model?.groups||[]){
      const wrap=document.createElement('div');wrap.className='support-choice';
      const label=document.createElement('div');label.textContent=group.title;wrap.appendChild(label);
      for(const action of group.actions||[])wrap.appendChild(actionButton(action));
      this.root.appendChild(wrap);observeSkillIcons(wrap);
    }
    for(const action of model?.actions||[])this.root.appendChild(actionButton(action));
    observeSkillIcons(this.root);
  }
  close(onClick){
    const button=document.createElement('button');
    button.type='button';button.className='battle-command-close';
    button.textContent='×';button.setAttribute('aria-label','關閉作戰選單');
    button.onclick=onClick;this.root.appendChild(button);return button;
  }
}

// Fit localized names to the same normalized 59.2% width everywhere. Cache by language/text;
// no resize polling or forced geometry reads. The frame is proportional at every zoom.
const cardTitleMetricCache=new Map();
let cardTitleMetricContext;
const cardTitleFamily=lang=>lang==="en"?'"CT2 Carved Letter","Palatino Linotype",serif':
  lang==="ja"?'"Yu Mincho","Hiragino Mincho ProN","MS Mincho",serif':
  '"CT2 Chinese Quill","Noto Serif TC",serif';
export function fitCardTitle(node){
  if(!node?.classList?.contains("hero-card__name")||!node.style)return;
  const lang=(document.documentElement.lang||"zh").split("-")[0],name=node.textContent||"";
  const key=lang+"\0"+name;
  let result=cardTitleMetricCache.get(key);
  if(!result){
    if(!cardTitleMetricContext)cardTitleMetricContext=document.createElement("canvas").getContext("2d");
    const ctx=cardTitleMetricContext;
    if(!ctx)return;
    ctx.font="400 100px "+cardTitleFamily(lang);
    const unit=Math.max(1,ctx.measureText(name).width/100);
    const ideal=Math.min(6.15,58.0/unit);
    result=ideal>=4.5?{size:ideal,lines:1}:{size:Math.min(4.0,112.0/unit),lines:2};
    if(cardTitleMetricCache.size>=768)cardTitleMetricCache.clear();
    cardTitleMetricCache.set(key,result);
  }
  const size=result.size.toFixed(3)+"cqw",lines=String(result.lines);
  if(node.style.getPropertyValue("--ct2-title-size")!==size)node.style.setProperty("--ct2-title-size",size);
  if(node.dataset.titleLines!==lines)node.dataset.titleLines=lines;
}
export function refreshCardTitles(){
  cardTitleMetricCache.clear();
  document.querySelectorAll(".hero-card__name").forEach(fitCardTitle);
}

