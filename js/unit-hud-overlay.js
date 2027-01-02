import {resourceAppearance,resourceDisplayLabel} from "./resource-profile-database.js";
import { TILE_SIZE,ELEVATION_HEIGHT,UNIT_VISUAL_HEIGHT } from "./coordinate-system.js";
import {isMobileGraphicsDevice} from "./graphics-profile.js";

const clamp01=value=>Math.max(0,Math.min(1,Number(value||0)));
// Temporary semantic pictograms. The status owner remains EffectEngine /
// WaterInteractionEngine; future PNGs replace only this presentation map.
const STATUS_PICTOGRAMS=Object.freeze({
  WATER_DROWNING:{symbol:"💧",kind:"water"},
  POISON:{symbol:"☠",kind:"poison"}, POISONED:{symbol:"☠",kind:"poison"},
  BURN:{symbol:"♨",kind:"fire"}, BURNING:{symbol:"♨",kind:"fire"},
  FREEZE:{symbol:"❄",kind:"ice"}, FROZEN:{symbol:"❄",kind:"ice"},
  STUN:{symbol:"✴",kind:"stun"}, STUNNED:{symbol:"✴",kind:"stun"},
  PARALYSIS:{symbol:"ϟ",kind:"stun"},
  SILENCE:{symbol:"⊘",kind:"silence"},
  SLOW:{symbol:"◷",kind:"slow"},
  BLIND:{symbol:"◌",kind:"blind"},
  BLEED:{symbol:"❢",kind:"bleed"}, BLEEDING:{symbol:"❢",kind:"bleed"},
  CURSE:{symbol:"☾",kind:"curse"}, FEAR:{symbol:"!",kind:"fear"},
  DEF_DOWN:{symbol:"↓",kind:"debuff"},
  DAMAGE_OVER_TIME:{symbol:"◆",kind:"debuff"},
  SHIELD:{symbol:"⬡",kind:"shield"},
  VENGEANCE_SEAL:{symbol:"✥",kind:"debuff"},
  TEMPLAR_HP_LINK:{symbol:"⬡",kind:"shield"},
  STEALTH:{symbol:"◈",kind:"stealth"},
  HEAL_OVER_TIME:{symbol:"✚",kind:"regen"},
  ATK_UP:{symbol:"↑",kind:"attack"},
  DEF_UP:{symbol:"▣",kind:"defense"},
  SPD_UP:{symbol:"»",kind:"speed"}
});
// HUD is a presentation consumer of the existing EquipmentDatabase and
// VisualDatabase. The paths are stable PNG entry points, not generated assets.
// Missing PNGs keep a simple typographic fallback without broken-image boxes.
const EQUIPMENT_FALLBACK=Object.freeze({
  "weapon-bow":"弓","weapon-sword":"劍","weapon-polearm":"槍",
  "weapon-hammer":"錘","weapon-staff":"杖","weapon-knife":"刀",
  "weapon-trident":"戟","weapon-greatsword":"巨","weapon-rapier":"刺",
  "weapon-claw":"爪","weapon-club":"棍","weapon-weapon":"武",
  "armor-light":"輕","armor-medium":"中","armor-heavy":"重",
  "armor-none":"無","shield":"盾","accessory":"飾"
});
function weaponIconKind(weapon){
  const declared=String(weapon?.weaponKind||"").toUpperCase();
  if(declared)return declared;
  // These two legacy equipment definitions have no weaponKind field.
  if(weapon?.id==="forest_claw")return"CLAW";
  if(weapon?.id==="training_club")return"CLUB";
  return"WEAPON";
}
function equipmentIcons(unit){
  const live=typeof document!=='undefined'&&document.body?.dataset?.battleMode==='PVP'
    ?null:globalThis.UnitRuntimeEngine?.getLiveUnit?.(unit.id);
  const character=live?.character||unit.character||
    globalThis.CharacterDatabase?.get?.(unit.characterId);
  if(!character)return[];
  const icons=[],seen=new Set();
  const append=(item,group,key,label,typeLabel="")=>{
    if(!item||seen.has(item.id||item))return;
    seen.add(item.id||item);
    icons.push({group,key,name:item.name||label,label,typeLabel});
  };
  for(const weapon of Object.values(character.weapons||{}).filter(Boolean)){
    const key=`weapon-${weaponIconKind(weapon).toLowerCase()}`;
    append(weapon,"weapon",key,EQUIPMENT_FALLBACK[key]||"武");
  }
  const armor=character.armor;
  if(armor){
    const kind=String(armor.type||armor.types?.[0]||"NONE").toLowerCase();
    const normalized=["light","medium","heavy"].includes(kind)?kind:"none";
    const label={light:"輕甲",medium:"中甲",heavy:"重甲",none:"無甲"}[normalized];
    append(armor,"armor",`armor-${normalized}`,EQUIPMENT_FALLBACK[`armor-${normalized}`],label);
  }
  for(const item of [...(character.equipment||[]),character.guard].filter(Boolean)){
    const isShield=item.defenseProfiles?.some(profile=>profile.method==="GUARD")||item.id?.includes("shield")||item.id==="buckler";
    const key=isShield?"shield":"accessory";
    append(item,"other",key,isShield?"盾":"飾");
  }
  return icons;
}
function iconAsset(group,key){
  const override=globalThis.VisualDatabase?.asset?.(group,key,"hudIcon");
  if(override)return override;
  const category=group==="equipment"?"equipment":"status";
  return`assets/images/ui/icons/${category}/${key}.png`;
}

const STATUS_ICON_KEYS=Object.keys(STATUS_PICTOGRAMS);
function statusPictogram(effect){
  const positive=effect?.classification==="POSITIVE";
  const id=String(effect?.id||"").toUpperCase(),type=String(effect?.type||"").toUpperCase();
  const exact=STATUS_PICTOGRAMS[id]||(id.startsWith("VENGEANCE_SEAL:")?STATUS_PICTOGRAMS.VENGEANCE_SEAL:null);
  if(exact)return exact;
  if(positive){
    if(type==="SHIELD"||/SHIELD|GUARD|護盾|護甲/.test(id))return STATUS_PICTOGRAMS.SHIELD;
    if(type==="HEAL_OVER_TIME"||/HEAL|REGEN|RECOVER|治療|恢復/.test(id))return STATUS_PICTOGRAMS.HEAL_OVER_TIME;
    if(type==="STEALTH"||/STEALTH|INVIS|隱形|潛行/.test(id))return STATUS_PICTOGRAMS.STEALTH;
    if(/ATTACK|ATK|POWER|攻擊/.test(id))return STATUS_PICTOGRAMS.ATK_UP;
    if(/DEFENSE|DEF|ARMOR|防禦/.test(id))return STATUS_PICTOGRAMS.DEF_UP;
    if(/SPEED|SPD|HASTE|迅捷/.test(id))return STATUS_PICTOGRAMS.SPD_UP;
    return{symbol:"✦",kind:"buff"};
  }
  // Specific status IDs win before generic EffectEngine types such as
  // DAMAGE_OVER_TIME. A future PNG asset will bind to the same semantic kind.
  const identified=STATUS_ICON_KEYS.find(name=>id.startsWith(name+"_")||id.endsWith("_"+name));
  if(identified)return STATUS_PICTOGRAMS[identified];
  const name=String(effect?.name||"");
  if(/溺水|沉沒|窒息/.test(name))return STATUS_PICTOGRAMS.WATER_DROWNING;
  if(/中毒|毒素/.test(name))return STATUS_PICTOGRAMS.POISON;
  if(/燃燒|灼燒/.test(name))return STATUS_PICTOGRAMS.BURN;
  if(/冰凍|凍結/.test(name))return STATUS_PICTOGRAMS.FROZEN;
  if(/暈眩|昏迷/.test(name))return STATUS_PICTOGRAMS.STUN;
  if(/流血|撕裂/.test(name))return STATUS_PICTOGRAMS.BLEED;
  return STATUS_PICTOGRAMS[type]||{symbol:"◆",kind:"debuff"};
}
function createElement(tag,className){
  const node=document.createElement(tag);
  if(className)node.className=className;
  return node;
}

// One mouth silhouette, ten actual teeth as 10 individual ferality segments.
// This is display-only SVG, derived from the user's black-and-white fang reference;
// it never owns the resource value or introduces a second numeric meter.
function feralityFangs(value,max,berserk=false){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 280 135');
  svg.setAttribute('width','205');svg.setAttribute('height','100');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',`獸化程度 ${Math.round(value)}/${Math.round(max)}${berserk?'，野性暴走':''}`);
  const shape=(d,fill,stroke='#241812',thickness=2)=>{
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',d);path.setAttribute('fill',fill);
    path.setAttribute('stroke',stroke);path.setAttribute('stroke-width',String(thickness));
    path.setAttribute('stroke-linejoin','round');svg.appendChild(path);return path;
  };
  // Black cavity, like the supplied open-jaw ink illustration.
  shape('M13 32 Q22 12 39 23 Q50 5 66 17 Q81 1 97 21 Q115 6 134 24 Q144 15 155 24 Q174 6 190 21 Q208 2 224 17 Q245 3 258 23 Q271 12 276 32 Q268 74 244 101 Q210 125 140 129 Q67 125 36 102 Q18 79 13 32 Z','#211a1a','#100d0d',3);
  const teeth=[
    // Six upper teeth; elongated canines at both edges.
    'M19 29 Q31 16 43 26 L49 67 Q37 58 27 43 Z',
    'M48 20 Q61 4 77 19 L71 102 Q60 72 48 20 Z',
    'M89 25 Q101 15 111 27 L109 58 Q97 50 89 25 Z',
    'M168 27 Q178 15 191 25 L183 58 Q172 50 168 27 Z',
    'M204 19 Q220 4 232 20 L219 102 Q211 73 204 19 Z',
    'M238 26 Q250 16 263 29 L253 43 Q242 58 231 67 Z',
    // Four lower fangs pointing upward.
    'M48 99 Q62 117 77 121 L73 77 Q63 91 48 99 Z',
    'M93 124 Q110 131 121 129 L117 98 Q104 113 93 124 Z',
    'M159 129 Q171 131 187 124 L171 98 Q164 112 159 129 Z',
    'M203 121 Q220 117 235 99 Q218 91 207 77 Z'
  ];
  const lit=berserk?teeth.length:Math.min(teeth.length,Math.floor(Math.max(0,Number(value)||0)/Math.max(1,Number(max)||1)*teeth.length+1e-8));
  teeth.forEach((d,i)=>{
    const charged=i<lit;
    const color=charged?(berserk?'#F05948':'#E8A341'):'#8B8075';
    const p=shape(d,color,'#23130c',1.9);
    if(charged)p.setAttribute('stroke',berserk?'#f99788':'#ffe0a0');
    else p.style.opacity='.67';
  });
  return svg;
}

// One local display preference shared by every battlefield using this module.
// Storage may be unavailable in private browsing; in that case retain the
// in-memory preference for the current page. No battle-state/network mutation.
const HEALTH_BAR_SETTING_KEY="cardtactics:display:unit-health-bars";
let healthBarPreference;
const healthBarListeners=new Set();
function healthBarsEnabled(){
  if(healthBarPreference===undefined){
    try{healthBarPreference=globalThis.localStorage?.getItem(HEALTH_BAR_SETTING_KEY)!=="0";}
    catch{healthBarPreference=true;}
  }
  return healthBarPreference;
}

export class UnitHudOverlay{
  static healthBarsEnabled(){return healthBarsEnabled();}
  static setHealthBarsEnabled(value){
    const enabled=Boolean(value),changed=healthBarsEnabled()!==enabled;
    healthBarPreference=enabled;
    try{globalThis.localStorage?.setItem(HEALTH_BAR_SETTING_KEY,enabled?"1":"0");}catch{}
    if(changed)for(const listener of healthBarListeners)listener(enabled);
    return enabled;
  }

  static subscribeHealthBars(listener){
    healthBarListeners.add(listener);
    return()=>healthBarListeners.delete(listener);
  }

  constructor(scene,engine,canvas,camera,visualManager){
    // Receive the renderer-owned manager by identity. A URL-versioned ESM
    // import has its own WeakMap, even when its source file is identical.
    if(!visualManager || visualManager.scene!==scene || !visualManager.units)
      throw new Error("UnitHudOverlay requires the scene-owned VfxManager.");
    this.visualManager=visualManager;
    this.scene=scene;
    this.engine=engine;
    this.canvas=canvas;
    this.camera=camera;
    this.units=[];
    this.craterMarkers=new Map();
    this.nodes=new Map();
    this.hudUnitId=null;
    this.floats=[];
    this.floatMapId=null;this.cardNoticeSeen=new Set();this.cardNoticeUntil=0;this.cardNoticeSnapshot=null;
    this.mobileComposition=typeof navigator!=="undefined"&&isMobileGraphicsDevice();
    this.lastFloatBatch=null;
    this.inspectorUnitId=null;
    this.failedIcons=new Set();
    const battleScreen=document.getElementById("battleScreen");
    if(!battleScreen)throw new Error("UnitHudOverlay requires #battleScreen.");
    this.root=createElement("div","unit-hud-layer");
    // Floating text is passive; the deep-crater marker is a real button.
    battleScreen.appendChild(this.root);

    // BattleUI owns the sole character-detail panel. UnitHudOverlay owns the
    // portrait, HP/MP, equipment and status contents rendered INSIDE it.
    // Ground markers now belong exclusively to the existing UnitRenderer.
    // Keep the persistent display preference here for the existing settings UI.
    this.scene.onDisposeObservable?.addOnce?.(()=>this.dispose());
  }

  createHud(unit){
    const node=createElement("div","unit-hud");
    node.hidden=true;
    const row=createElement("div","unit-hud-row");
    const name=createElement("strong","unit-hud-name");
    const hpRow=createElement("div","unit-hud-vital-row unit-hud-hp-row");
    const hpIcon=createElement("span","unit-hud-orb unit-hud-orb-hp");
    hpIcon.setAttribute("aria-hidden","true");
    const hp=createElement("span","unit-hud-hp");
    const track=createElement("div","unit-hud-track unit-hud-hp-track");
    const fill=createElement("i","unit-hud-fill unit-hud-hp-fill");
    const manaRow=createElement("div","unit-hud-vital-row unit-hud-mana-row");
    const manaIcon=createElement("span","unit-hud-orb unit-hud-orb-mp");
    manaIcon.setAttribute("aria-hidden","true");
    const mana=createElement("span","unit-hud-mana");
    const manaTrack=createElement("div","unit-hud-track unit-hud-mana-track");
    const manaFill=createElement("i","unit-hud-fill unit-hud-mana-fill");
    const resourceBox=createElement("div","unit-hud-resource-box");
    const equipment=createElement("div","unit-hud-equipment");
    equipment.setAttribute("aria-label","武器、護甲與其他裝備");
    const statuses=createElement("div","unit-hud-statuses");
    statuses.setAttribute("aria-label","目前增益與異常狀態");
    const portrait=createElement("div","unit-hud-portrait");
    const image=createElement("img","unit-hud-portrait-image");
    image.alt="";image.draggable=false;image.decoding="async";image.loading="eager";
    const fallback=createElement("span","unit-hud-portrait-fallback");
    fallback.textContent="◆";
    image.hidden=true;
    image.onload=()=>{globalThis.VisualDatabase?.applyHudPortraitCrop?.(image,hud.portraitCharacterId);image.hidden=false;fallback.hidden=true;hud.portraitFailed=false;};
    image.onerror=()=>{image.hidden=true;fallback.hidden=false;hud.portraitFailed=true;};
    portrait.append(image,fallback);
    const details=createElement("div","unit-hud-details");
    row.appendChild(name);
    hpRow.append(hpIcon,hp);
    track.appendChild(fill);
    manaRow.append(manaIcon,mana);
    manaTrack.appendChild(manaFill);
    const statusSection=createElement("section","unit-hud-equipment-row unit-hud-effects-row");
    const statusLabel=createElement("span","unit-hud-equipment-label");statusLabel.textContent="狀態";
    statusSection.append(statusLabel,statuses);
    details.append(row,hpRow,track,manaRow,manaTrack,resourceBox,equipment,statusSection);
    node.append(portrait,details);
    const hud={node,name,hp,fill,manaRow,mana,manaTrack,manaFill,resourceBox,equipment,statuses,statusSection,image,fallback,portraitPath:undefined,key:""};
    this.nodes.set(unit.id,hud);
    return hud;
  }

  makeIcon(key,label,name,kind="equipment"){
    const item=createElement("span",kind==="status"?"unit-hud-status":"unit-hud-equipment-slot");
    const image=createElement("img","unit-hud-icon-image");
    const fallback=createElement("span","unit-hud-icon-fallback");
    const src=iconAsset(kind==="status"?"effects":"equipment",key);
    image.alt="";image.draggable=false;image.hidden=true;
    image.dataset.iconSource=src;
    fallback.textContent=label;
    item.title=name;item.setAttribute("role","img");item.setAttribute("aria-label",name);
    image.onload=()=>{image.hidden=false;fallback.hidden=true;};
    image.onerror=()=>{this.failedIcons.add(src);image.hidden=true;fallback.hidden=false;};
    item.append(image,fallback);
    return item;
  }

  // Only a held HUD requests its PNGs. Do not load 10+ missing PNGs per unit
  // when a large army is initialized. The fallback is always available.
  loadIcons(hud){
    for(const image of hud.node.querySelectorAll("img[data-icon-source]")){
      if(image.dataset.iconRequested==="1")continue;
      image.dataset.iconRequested="1";
      const src=image.dataset.iconSource;
      if(src&&!this.failedIcons.has(src))image.src=new URL(src,document.baseURI).href;
    }
  }

  updateContent(hud,unit){
    const hp=Math.max(0,Number(unit.hp||0));
    const maxHp=Math.max(1,Number(unit.maxHp||hp||1));
    const pct=clamp01(hp/maxHp);
    const mana=Math.max(0,Number(unit.mana||0)),maxMana=Math.max(0,Number(unit.maxMana||0)),manaPct=maxMana>0?clamp01(mana/maxMana):0;
    const resources=unit.resources||{},resourceKey=JSON.stringify(Object.entries(resources).map(([id,r])=>[id,r.value,r.max,!!r.berserk,r.label]));
    const materials=unit.materials||{},materialKey=Object.entries(materials).filter(([,n])=>Number(n)>0)
      .sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}:${v}`).join('|');
    const portraitCharacterId=unit.characterId||unit.character?.id;
    const picture=globalThis.VisualDatabase?.characterHudPortrait?.(portraitCharacterId)||null;
    if(hud.portraitPath!==picture||hud.portraitCharacterId!==portraitCharacterId){
      hud.portraitPath=picture;hud.portraitCharacterId=portraitCharacterId;
      // Hidden unit inspectors must not start hidden lazy image requests.
      // The shown inspector requests only the HUD-sized artwork explicitly.
      hud.image.hidden=true;hud.fallback.hidden=false;
      hud.image.removeAttribute("src");
      hud.requestedPortraitPath=null;
      hud.portraitFailed=false;
      hud.portraitAttempts=0;
      hud.fallback.textContent=String(unit.name||"◆").slice(0,1);
    }
    const indicators=globalThis.UnitAnimationEngine?.statusIndicators?.(unit)||[];
    const statusKey=indicators.map(effect=>`${effect.id}:${effect.classification}:${effect.name}:${effect.remaining??""}`).join("|");
    const equipped=equipmentIcons(unit);
    const equipKey=JSON.stringify(equipped.map(item=>[item.group,item.key,item.name,item.label,item.typeLabel]));
    const moon=unit.characterId==='avreshi'?(this.environmentState||globalThis.CardTacticsRuntime?.getEnvironmentState?.()):null;
    const moonState=moon?.timeOfDay==='NIGHT'?String(moon.moonlight||'NONE'):'DAY';
    const resourceSignature=JSON.stringify([unit.characterId,resourceKey,materialKey,moonState]);
    const key=JSON.stringify([unit.name,hp,maxHp,mana,maxMana,resourceSignature,equipKey,statusKey,unit.team,!!unit.finished]);
    if(hud.key===key)return;
    hud.name.textContent=String(unit.name||unit.id||"UNIT");
    hud.hp.textContent=`${hp}/${maxHp}`;
    hud.fill.style.width=`${Math.round(pct*10000)/100}%`;
    const showMana=maxMana>0;
    hud.manaRow.hidden=!showMana;hud.manaTrack.hidden=!showMana;
    if(showMana){hud.mana.textContent=`${Math.round(mana)}/${Math.round(maxMana)}`;hud.manaFill.style.width=`${Math.round(manaPct*10000)/100}%`;}
    if(hud.resourceSignature!==resourceSignature){
      hud.resourceBox.replaceChildren();
      if(unit.characterId==='avreshi'){
        const moon=this.environmentState||globalThis.CardTacticsRuntime?.getEnvironmentState?.();
        const phase=moon?.timeOfDay!=='NIGHT'?'白天':moon?.moonlight==='FULL'?'滿月':moon?.moonlight==='PARTIAL'?'半月':'無月';
        const lunar=createElement('div','unit-hud-resource');
        lunar.dataset.resource='moon-phase';
        lunar.textContent=`☾ 月神祝福｜${phase}`;
        lunar.style.color='#e7edf5';
        lunar.style.textShadow='0 0 4px #cbd7eb';
        hud.resourceBox.appendChild(lunar);
      }
      for(const[id,resource]of Object.entries(resources)){
        const value=Math.max(0,Number(resource?.value||0)),max=Math.max(0,Number(resource?.max||0));if(max<=0)continue;
        const wrap=createElement("div","unit-hud-resource"),label=createElement("div","unit-hud-mana-row"),track=createElement("div","unit-hud-track unit-hud-mana-track"),fill=createElement("i","unit-hud-fill unit-hud-mana-fill");
        label.textContent=`${resourceDisplayLabel(id,resource?.label)} ${Math.round(value)}/${Math.round(max)}`;
        wrap.dataset.resource=id;
        const appearance=resourceAppearance(id);
        wrap.style.setProperty("--resource-color",appearance.color);
        if(appearance.trackColor)wrap.style.setProperty("--resource-track-color",appearance.trackColor);
        if(id==="ferality"){
          const berserk=resource?.berserk===true;
          label.textContent=berserk?`獸化程度｜野性暴走`:
            `獸化程度 ${Math.round(value)}/${Math.round(max)}`;
          label.style.color=berserk?'#f27f71':'#f4be74';
          wrap.title=berserk?'野性暴走：自主攻擊一次後，下次我方回合恢復控制':
            '獸性越高近戰傷害越強；滿值可施放獵食狂舞，施放後會失去理智';
          const fangs=feralityFangs(value,max,berserk);
          wrap.dataset.feralityStage=berserk?'berserk':value>=max?'awakened':
            value>=max*.8?'predatory':value>=max*.5?'rising':'calm';
          wrap.append(label,fangs);
        }else if(id==="alchemyRune"){
          // ONE abdominal rune. The same picture is clipped from left to right
          // at 0%, 1/3, 2/3 and 100%, never rendered as three separate icons.
          const outer=createElement('div','unit-hud-alchemy-rune');
          outer.setAttribute('role','img');
          outer.setAttribute('aria-label',`單一煉成符文由左至右充能 ${value}/${max}`);
          outer.style.cssText='width:124px;height:80px;position:relative;overflow:hidden;';
          const uri=new URL('assets/ui/alchemy_rune.png',document.baseURI).href;
          const picture=()=>{
            const img=createElement('img','unit-hud-alchemy-rune-image');
            img.src=uri;img.alt='';img.setAttribute('aria-hidden','true');
            img.style.cssText='position:absolute;top:0;left:0;width:124px;height:80px;object-fit:contain;pointer-events:none;';
            return img;
          };
          const dim=picture();dim.style.opacity='.2';dim.style.filter='grayscale(.8)';
          const revealed=createElement('div','unit-hud-alchemy-rune-charged');
          revealed.style.cssText=`position:absolute;left:0;top:0;height:80px;overflow:hidden;width:${Math.round(clamp01(value/max)*100)}%;`;
          const lit=picture();lit.style.filter='drop-shadow(0 0 3px #ef72b8)';
          revealed.appendChild(lit);outer.append(dim,revealed);wrap.append(label,outer);
        }else if(id==="soulStone"){
          const gems=createElement("div","unit-hud-holy-orbs");
          for(let i=0;i<max;i++){
            const gem=createElement("span","unit-hud-soul-stone");
            gem.style.cssText=`display:inline-block;width:16px;height:24px;clip-path:polygon(50% 0,95% 28%,82% 75%,50% 100%,18% 75%,5% 28%);background:${i<value?'linear-gradient(135deg,#e0c7ff,#9158db 50%,#49227e)':'#494454'};opacity:${i<value?1:.45}`;
            gem.setAttribute("aria-label",`靈魂石 ${i+1} ${i<value?"已充能":"未充能"}`);gems.appendChild(gem);
          }wrap.append(label,gems);
        }else if(id==="holyPower"){
          const orbs=createElement("div","unit-hud-holy-orbs");
          for(let i=0;i<max;i++){
            const orb=createElement("span",`unit-hud-holy-orb${i<value?" is-charged":""}`);
            orb.setAttribute("aria-label",`聖能第 ${i+1} 顆${i<value?"已充能":"未充能"}`);
            orbs.appendChild(orb);
          }
          wrap.append(label,orbs);
        }else{
          if(appearance.glow)fill.style.boxShadow=`0 0 7px ${appearance.color}`;
          const fillPercentage=Math.round(clamp01(value/max)*10000)/100;
          fill.style.width=`${fillPercentage}%`;
          if(id==="duality"){
            wrap.dataset.dualityLevel=fillPercentage<=0?"blue":fillPercentage>=100?"purple":"mixed";
            const liquid=createElement("div","unit-hud-duality-liquid");
            liquid.appendChild(fill);
            track.appendChild(liquid);
            track.setAttribute("aria-hidden","true"); // The original visible label still exposes the exact value.
          }else track.appendChild(fill);
          wrap.append(label,track);
        }
        hud.resourceBox.appendChild(wrap);
      }
      // Material stock is NOT a scalar resource bar. A live, read-only inventory
      // comes from the same authoritative snapshot used by offline and PvP HUDs.
      // Never use ItemDatabase consumables or assume empty inventory is full.
      if(unit.characterId==='alchemist'){
        const names={HERB:'草本',WOOD:'木質',MINERAL:'礦質',CRYSTAL_SAND:'晶砂'},
          affinityNames={NATURE:'自然',WATER:'水',ICE:'冰',FIRE:'火',THUNDER:'雷',HOLY:'神聖',DARK:'闇',STONE:'岩'};
        const box=createElement('div','unit-hud-alchemy-materials');
        box.dataset.resource='alchemy-materials';
        box.style.cssText='display:grid;gap:3px;min-width:0;padding:6px 0;font-size:12px;line-height:1.4;';
        const heading=createElement('strong','unit-hud-alchemy-materials-title');
        heading.textContent='採集素材庫';box.appendChild(heading);
        for(const kind of Object.keys(names)){
          const normal=Math.max(0,Number(materials[`${kind}:NORMAL:NONE`]||0));
          const highs=Object.entries(materials).filter(([key,n])=>key.startsWith(`${kind}:HIGH:`)&&Number(n)>0)
            .sort(([a],[b])=>a.localeCompare(b));
          const line=createElement('div','unit-hud-alchemy-material-row');
          const detail=highs.map(([key,n])=>`${affinityNames[key.split(':')[2]]||key.split(':')[2]} ${Number(n)}`).join('、');
          line.textContent=`${names[kind]}｜普通 ${normal}${detail?`｜高品質 ${detail}`:''}`;
          if(highs.length)line.style.color='#b6e4ba';
          box.appendChild(line);
        }
        hud.resourceBox.appendChild(box);
      }
      hud.resourceSignature=resourceSignature;
    }
    if(hud.equipmentSignature!==equipKey){
      hud.equipment.replaceChildren();
      for(const [group,label] of [["weapon","武器"],["armor","護甲"],["other","裝備"]]){
        const items=equipped.filter(item=>item.group===group);
        if(!items.length)continue;
        const row=createElement("section","unit-hud-equipment-row");
        const heading=createElement("span","unit-hud-equipment-label");heading.textContent=label;
        const icons=createElement("div","unit-hud-equipment-icons");
        for(const item of items){
          const slot=this.makeIcon(item.key,item.label,item.name);
          if(group==="armor"){
            const type=createElement("span","unit-hud-armor-label");type.textContent=item.typeLabel;
            slot.appendChild(type);
          }
          icons.appendChild(slot);
        }
        row.append(heading,icons);hud.equipment.appendChild(row);
      }
      hud.equipmentSignature=equipKey;
    }
    if(hud.statusSignature!==statusKey){
      hud.statuses.replaceChildren();
      for(const effect of indicators){
        const graphic=statusPictogram(effect);
        const detail=effect.remaining==null?effect.name:`${effect.name}｜剩餘 ${effect.remaining} 回合`;
        const chip=this.makeIcon(graphic.kind,graphic.symbol,detail,"status");
        chip.dataset.statusKind=graphic.kind;
        const item=createElement("span","unit-hud-status-detail");
        const label=createElement("span","unit-hud-status-name");
        label.textContent=detail;
        chip.setAttribute("aria-hidden","true");
        item.append(chip,label);
        hud.statuses.appendChild(item);
      }
      hud.statusSection.hidden=indicators.length===0;
      hud.statusSignature=statusKey;
    }
    hud.node.dataset.team=String(unit.team||"NEUTRAL");
    hud.node.classList.toggle("finished",!!unit.finished);
    hud.fill.classList.toggle("warn",pct<=.5&&pct>.25);
    hud.fill.classList.toggle("danger",pct<=.25);
    hud.key=key;
  }

  // Only the canonical inspector needs detailed HUD DOM. Closed and never
  // inspected units have no portrait/resource/equipment/status tree to update.
  mountInInspector(unitId,host){
    const unit=this.units.find(candidate=>candidate.id===unitId);
    if(!host||!unit){this.releaseInspectorHud();return false;}
    const reopening=this.inspectorUnitId!==unitId;
    if(reopening)this.releaseInspectorHud();
    const hud=this.nodes.get(unitId)||this.createHud(unit);
    this.updateContent(hud,unit);
    if(hud.node.parentNode!==host)host.appendChild(hud.node);
    hud.node.style.removeProperty("transform");
    // A terminal load failure may be transient. Reopening the inspector can
    // request the same registered portrait once more; per-frame sync never does.
    if(reopening&&hud.portraitFailed&&hud.portraitAttempts===1){
      hud.image.removeAttribute("src");
      hud.requestedPortraitPath=null;
      hud.portraitFailed=false;
    }
    this.inspectorUnitId=unitId;
    this.hudUnitId=unitId;
    this.applyVisibility();
    return true;
  }
  discardHud(id,hud){
    if(!hud)return;
    hud.node.remove();
    // A detached image with a registered callback is not useful to the battle.
    for(const image of hud.node.querySelectorAll("img")){
      image.onload=null;image.onerror=null;image.removeAttribute("src");
    }
    this.nodes.delete(id);
  }
  releaseInspectorHud(){
    const id=this.inspectorUnitId;
    this.discardHud(id,this.nodes.get(id));
    this.inspectorUnitId=null;
    this.hudUnitId=null;
    this.applyVisibility();
  }
  applyVisibility(){
    for(const [id,hud] of this.nodes){
      hud.node.hidden=id!==this.inspectorUnitId;
      if(id===this.inspectorUnitId){
        if(hud.portraitPath&&hud.requestedPortraitPath!==hud.portraitPath){
          hud.requestedPortraitPath=hud.portraitPath;
          hud.portraitAttempts=(hud.portraitAttempts||0)+1;
          hud.image.src=new URL(hud.portraitPath,document.baseURI).href;
        }
        this.loadIcons(hud);
      }
    }
  }

  showCardNotice(events){
    const state=this.cardNoticeSnapshot;
    if(!state)return;
    const owner=state.presentation?.viewerOwner==="ENEMY"?"E":"P";
    for(const event of events||[]){
      if(event?.type!=="CARD_EFFECT"||!['P','E'].includes(event.team))continue;
      const card=globalThis.CardDatabase?.get?.(event.cardId);
      if(!card||card.type!=="SPELL")continue;
      const own=event.team===owner,hasCell=Number.isSafeInteger(event.x)&&Number.isSafeInteger(event.y);
      if(!own&&(!hasCell||card.effect?.type==="TRAP"||!(state.map?.tiles||[]).some(t=>t.x===event.x&&t.y===event.y&&t.atmosphericVisible===true)))continue;
      const key=String(event.sequence??state.revision+":"+event.cardId);
      if(this.cardNoticeSeen.has(key))continue;
      this.cardNoticeSeen.add(key);
      while(this.cardNoticeSeen.size>64)this.cardNoticeSeen.delete(this.cardNoticeSeen.values().next().value);
      if(!this.cardNotice){
        const node=createElement("div","card-cast-notice");
        node.setAttribute("role","status");node.setAttribute("aria-live","polite");
        const check=createElement("span","card-cast-check");check.textContent="✓";
        this.cardNoticeName=createElement("span","card-cast-name");
        node.append(check,this.cardNoticeName);this.root.appendChild(node);this.cardNotice=node;
      }
      // Plain card name cells pass through the existing EN/JA localization
      // observer; separate check mark avoids a concatenated untranslated key.
      this.cardNoticeName.textContent=card.name;
      this.cardNotice.hidden=false;this.cardNoticeUntil=performance.now()+1800;
    }
  }
  presentEvents(events){
    this.showCardNotice(events);
    const impacts=this.visualManager?.units?.cardImpactLinks?.(events);
    if(!events?.some(event=>event?.type==="UNIT_FLOAT_TEXT"))return;
    const now=performance.now();
    // Stage descriptors, not DOM nodes. Apply the existing 40-float budget
    // before attaching anything; large skill/DOT batches cannot briefly
    // allocate a compositor surface for each result.
    const next=this.floats.slice(),previousCount=next.length;
    const stackCounts=new Map();
    for(const item of next)if(item.start!=null&&now-item.start<260)
      stackCounts.set(item.unitId,(stackCounts.get(item.unitId)||0)+1);
    let received=0,dotCount=0;
    const living=new Set(this.units.map(unit=>String(unit.id)));
    // The authoritative event stream is ordered. Link an actual result to the
    // committed attacking/casting action, NOT to an invented impact timer.
    // Some AoE executors emit their resolved hit *before* the visual action;
    // resolve associations across the WHOLE authoritative drain batch.
    const actions=(events||[]).filter(event=>event?.type==='UNIT_ANIMATION'&&
      event.skillId&&(event.state==='ATTACK'||event.state==='CAST'));
    for(const event of events||[]){
      if(event?.type!=="UNIT_FLOAT_TEXT"||!event.unitId)continue;
      // The snapshot is already filtered by TacticalEngine visibility.
      if(!living.has(String(event.unitId))&&!event.afterDeath)continue;
      const outcomes={MISS:"miss",DODGE:"dodge",BLOCK:"block",PARRY:"parry",GRAZE:"graze"};
      const kind=outcomes[event.kind]||
        (event.kind==="DOT"?"dot":event.kind==="HEAL_CRITICAL"?"heal-critical":event.kind==="HEAL"?"heal":event.kind==="STATUS"?"status":
        event.kind==="PHYSICAL_CRITICAL"?"physical-critical":event.kind==="MAGIC_CRITICAL"?"magic-critical":
        event.kind==="MAGIC_DAMAGE"?"magic-damage":event.kind==="PHYSICAL_DAMAGE"?"physical-damage":
        event.kind==="CRITICAL"?"critical":"damage");
      const text=outcomes[event.kind]?event.kind:
        kind==="dot"?`${String(event.label||"持續傷害")} -${Math.round(Number(event.value)||0)}`:
        (kind==="heal"||kind==="heal-critical")?`+${Math.round(Number(event.value)||0)}`:
        kind==="status"?String(event.value||""):`-${Math.round(Number(event.value)||0)}`;
      if(!text||text==="+0"||text==="-0")continue;
      received++;
      if(kind==="dot")dotCount++;
      // DoT and autonomous environment changes are not part of a fresh cast;
      // leave them immediate. Single-hit, ranged and AoE results share the
      // official caster animation/VFX sequence from this same drain batch.
      const animateResult=kind!=='dot'&&(event.skillId||outcomes[event.kind]);
      // Prefer the exact official attack receipt. Skill ID alone cannot
      // identify the correct contact of a multi-hit attack or dance followup.
      const linked=Number.isSafeInteger(event.actionSequence)
        ?actions.find(candidate=>candidate.sequence===event.actionSequence)||null:null;
      const action=animateResult?(Number.isSafeInteger(event.actionSequence)?linked:
        actions.filter(candidate=>event.skillId?candidate.skillId===event.skillId:
          candidate.targetId!=null&&String(candidate.targetId)===String(event.unitId))
          .sort((a,b)=>Math.abs(Number(a.sequence)-Number(event.sequence))-
            Math.abs(Number(b.sequence)-Number(event.sequence)))[0]||null):null;
      const stack=Math.min(3,stackCounts.get(event.unitId)||0);
      if(!action)stackCounts.set(event.unitId,(stackCounts.get(event.unitId)||0)+1);
      next.push({node:null,text,kind,unitId:event.unitId,x:event.x,y:event.y,
        renderZ:event.renderZ,afterDeath:!!event.afterDeath,start:action?null:now,
        pendingAction:action||null,cardImpactSequence:impacts?.get(event),
        contactIndex:Number.isSafeInteger(event.contactIndex)?event.contactIndex:0,
        contactCount:Number.isSafeInteger(event.contactCount)&&event.contactCount>0?event.contactCount:1,
        stack,lifetime:kind==="status"?1400:kind==="critical"?1250:kind==="dot"?1350:1100});
      if(next.length>40)next.shift();
    }
    // Keep exactly the same last-40 retention rule; evict old attached nodes
    // first and mount only the survivors in this bounded synchronous batch.
    const retained=next,keep=new Set(retained);
    for(const item of this.floats)if(!keep.has(item))item.node.remove();
    let created=0;
    for(const item of retained){
      if(item.node)continue;
      const node=createElement("span",`unit-float-text unit-float-${item.kind}`);
      node.textContent=item.text;
      // Position in updateFrame before becoming visible (including immediate DOT).
      node.hidden=true;
      if(this.mobileComposition)node.style.willChange="auto";
      item.node=node;
      delete item.text;
      this.root.appendChild(node);created++;
    }
    this.floats=retained;
    const ms=Math.round((performance.now()-now)*100)/100;
    this.lastFloatBatch={received,dotCount,created,dropped:previousCount+received-retained.length,active:retained.length,ms};
    const diag=globalThis.CardTacticsDiagnostics;
    if(diag?.isEnabled?.()){
      diag.recordPerf?.("hud.floatBatch",ms);
      if(dotCount)diag.push?.("HUD_DOT_FLOAT_BATCH",this.lastFloatBatch);
    }
  }

  sync(state){
    // Map resets must never release a delayed result into the next battle.
    if(this.floatMapId!==null&&this.floatMapId!==state?.map?.id){
      for(const item of this.floats)item.node.remove();
      this.floats=[];
      this.lastFloatBatch=null;
      this.cardNoticeSeen.clear();if(this.cardNotice)this.cardNotice.hidden=true;
      this.releaseInspectorHud();
    }
    this.floatMapId=state?.map?.id??null;this.cardNoticeSnapshot=state;
    this.environmentState=state?.presentation?.environment||globalThis.CardTacticsRuntime?.getEnvironmentState?.()||null;
    this.units=[...(state?.units||[])];
    this.syncCraterMarkers(state?.presentation?.friendlyCraterSelection===true);
    const alive=new Set();
    for(const unit of this.units){
      alive.add(unit.id);
      if(unit.id===this.inspectorUnitId){
        const hud=this.nodes.get(unit.id);
        if(hud)this.updateContent(hud,unit);
      }
    }
    for(const[id,hud]of this.nodes){
      if(alive.has(id))continue;
      this.discardHud(id,hud);
      if(this.inspectorUnitId===id){this.inspectorUnitId=null;this.hudUnitId=null;}
    }
    const living=new Set(this.units.map(unit=>String(unit.id)));
    this.floats=this.floats.filter(item=>{
      if(item.afterDeath||living.has(String(item.unitId)))return true;
      item.node.remove();return false;
    });
    this.applyVisibility();this.updateFrame();
  }

  bindCraterSelection(onCraterUnitPicked){this.onCraterUnitPicked=onCraterUnitPicked;}

  syncCraterMarkers(enabled){
    const live=new Set();
    if(enabled&&this.onCraterUnitPicked)for(const unit of this.units){
      if(unit.friendlyToViewer!==true||unit.alive===false||!Number.isFinite(unit.craterPickZ))continue;
      live.add(unit.id);
      let entry=this.craterMarkers.get(unit.id);
      if(!entry){
        const node=createElement("button","unit-hud-crater-select");
        node.type="button";node.hidden=true;
        entry={node,unit};
        node.onclick=()=>{
          const current=entry.unit;
          this.onCraterUnitPicked(current.x,current.y,{friendlyUnitId:current.id});
        };
        this.root.appendChild(node);this.craterMarkers.set(unit.id,entry);
      }
      entry.unit=unit;
      entry.node.textContent=String(unit.name||"我").slice(0,1);
      entry.node.setAttribute("aria-label",`選擇火山坑底的${unit.name||"我方角色"}`);
      entry.node.setAttribute("aria-pressed",String(unit.selected===true));
    }
    for(const [id,entry] of this.craterMarkers)if(!live.has(id)){
      entry.node.remove();this.craterMarkers.delete(id);
    }
  }

  updateFrame(){
    if(!this.root.isConnected||!this.camera)return;
    if(this.cardNotice&&!this.cardNotice.hidden&&performance.now()>=this.cardNoticeUntil)this.cardNotice.hidden=true;
    if(!this.floats.length&&!this.craterMarkers.size)return;
    const renderWidth=Math.max(1,this.engine.getRenderWidth());
    const renderHeight=Math.max(1,this.engine.getRenderHeight());
    const viewport=this.camera.viewport.toGlobal(renderWidth,renderHeight);
    const transform=this.scene.getTransformMatrix();
    const canvasRect=this.canvas.getBoundingClientRect();
    const rootRect=this.root.getBoundingClientRect();
    const scaleX=canvasRect.width/renderWidth;
    const scaleY=canvasRect.height/renderHeight;
    const offsetX=canvasRect.left-rootRect.left;
    const offsetY=canvasRect.top-rootRect.top;
    for(const {node,unit} of this.craterMarkers.values()){
      const point=BABYLON.Vector3.Project(new BABYLON.Vector3(
        unit.x*TILE_SIZE,unit.craterPickZ*ELEVATION_HEIGHT,unit.y*TILE_SIZE),
        BABYLON.Matrix.Identity(),transform,viewport);
      const x=offsetX+point.x*scaleX,y=offsetY+point.y*scaleY;
      node.hidden=point.z<0||point.z>1||x<0||x>rootRect.width||y<0||y>rootRect.height;
      if(!node.hidden){
        const css=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translate(-50%,-100%)`;
        if(node.style.transform!==css)node.style.transform=css;
      }
    }
    const now=performance.now(),retained=[];
    const visual=this.visualManager;
    for(const item of this.floats){
      if(item.cardImpactSequence!=null){
        if(visual?.units?.cardImpactPending?.(item.cardImpactSequence)){
          item.node.hidden=true;retained.push(item);continue;
        }
        item.cardImpactSequence=null;item.start=now;
      }
      if(item.pendingAction){
        // BattleResolution publishes all three sword-dance hit results in one
        // synchronous batch, while the UnitRenderer plays the three official
        // attack events consecutively. A result must become visible when ITS
        // attack is on screen, not after the entire animation/VFX is gone.
        // The action sequence is authoritative; do not infer timing from MP,
        // guessed milliseconds, or the current final snapshot position.
        const action=item.pendingAction;
        const playing=visual?.units?.activeAnimations?.get(String(action.unitId))||
          visual?.units?.activeAnimations?.get(action.unitId);
        const started=playing?.event?.sequence===action.sequence&&
          String(playing.event.unitId)===String(action.unitId)&&
          playing.event.skillId===action.skillId;
        if(started){
          // The official UnitRenderer already owns action playback duration.
          // Distribute the authored contacts across that exact animation,
          // without creating extra VFX, duplicate attacks or arbitrary timers.
          const count=Math.max(1,item.contactCount);
          const index=Math.min(count-1,Math.max(0,item.contactIndex));
          const progress=Math.max(0,(now-playing.startedAt)/Math.max(1,playing.duration));
          // Contact centers align with successive attack beats. A single
          // impact preserves the existing immediate-on-start behaviour.
          const contactBeat=count===1?0:(index+.5)/count;
          if(progress<contactBeat){
            item.node.hidden=true;
            retained.push(item);
            continue;
          }
        }else if(visual?.visualPending(action)){
          item.node.hidden=true;
          retained.push(item);
          continue;
        }
        // Start after the correct contact, or reveal an authentic result if
        // the action has legitimately been filtered/skipped from the playback.
        item.pendingAction=null;
        item.start=now;
        item.stack=Math.min(3,this.floats.filter(other=>other!==item&&
          other.unitId===item.unitId&&other.start!=null&&
          now-other.start<260).length);
      }
      const elapsed=now-item.start;
      if(elapsed>=item.lifetime){item.node.remove();continue;}
      const progress=Math.max(0,elapsed/item.lifetime);
      // A moving/knocked-back target's text uses the same interpolated mesh
      // pose as the visible figure; defeated units retain the event position.
      const entry=visual?.units?.entries?.get(String(item.unitId))||
        visual?.units?.entries?.get(item.unitId);
      const pose=entry?.root&&!entry.root.isDisposed?.()
        ?entry.root.getAbsolutePosition?.()||entry.root.position:null;
      const world=pose
        ?new BABYLON.Vector3(pose.x,
            pose.y+(entry.kind==='CAPSULE'?Number(entry.height||0)/2:
              Number(entry.height||UNIT_VISUAL_HEIGHT))+.73,pose.z)
        :new BABYLON.Vector3(Number(item.x)*TILE_SIZE,
            Number(item.renderZ||0)*ELEVATION_HEIGHT+UNIT_VISUAL_HEIGHT+.73,
            Number(item.y)*TILE_SIZE);
      const projected=BABYLON.Vector3.Project(world,BABYLON.Matrix.Identity(),transform,viewport);
      if(projected.z<0||projected.z>1){item.node.hidden=true;retained.push(item);continue;}
      const lateral=item.kind==="magic-damage"||item.kind==="magic-critical"?18:item.kind==="physical-damage"||item.kind==="physical-critical"?-18:0;const x=offsetX+projected.x*scaleX+lateral,y=offsetY+projected.y*scaleY;
      item.node.hidden=x<-100||x>rootRect.width+100||y<-100||y>rootRect.height+100;
      if(!item.node.hidden){
        const opacity=String(Math.min(1,(1-progress)*2));
        const xy=`${Math.round(x)}px,${Math.round(y-12-48*progress-item.stack*16)}px`;
        const transform=(this.mobileComposition?`translate(${xy})`:`translate3d(${xy},0)`)+" translate(-50%,-100%)";
        if(item.node.style.opacity!==opacity)item.node.style.opacity=opacity;
        if(item.node.style.transform!==transform)item.node.style.transform=transform;
      }
      retained.push(item);
    }
    this.floats=retained;
  }

  diagnostics(){return{count:this.nodes.size,expandedUnitId:this.hudUnitId,activeFloats:this.floats.length,lastFloatBatch:this.lastFloatBatch,visualOwnerConnected:this.visualManager?.scene===this.scene&&!this.visualManager?.disposed};}
  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    for(const item of this.floats)item.node.remove();
    this.releaseInspectorHud();
    for(const [id,hud] of this.nodes)this.discardHud(id,hud);
    this.lastFloatBatch=null;this.cardNoticeSeen.clear();this.cardNoticeSnapshot=null;this.cardNotice=null;this.cardNoticeName=null;
    this.visualManager=null;this.root.remove();this.craterMarkers.clear();this.nodes.clear();this.units=[];this.hudUnitId=null;this.inspectorUnitId=null;this.floats=[];this.failedIcons.clear();
  }
}
