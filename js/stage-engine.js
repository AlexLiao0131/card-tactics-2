export const STAGE_SCRIPTS={
  campaign_palace_escape:{
    id:"campaign_palace_escape",
    events:[
      {id:"palace_opening",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_opening"},once:true,actions:[
        {type:"DIALOGUE",speaker:"槍兵隊長",text:"殿下！西渠守備隊，就剩我們三個。正門走不了。陛下呢？"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"寢殿裡沒人。封門的倒說是奉父王的命令。"},
        {type:"DIALOGUE",speaker:"槍兵隊長",text:"那就先送您走。弟兄們，肩靠肩，別讓他們把我們拆開。"}
      ]},
      {id:"palace_bodyguard",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_bodyguard"},once:true,actions:[
        {type:"DIALOGUE",speaker:"德蘭",text:"別往寢殿回頭。槍兵一讓開，你就跟著我走。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"等一下。父王要是回寢殿呢？"}
      ]},
      {id:"palace_court",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_court"},once:true,actions:[
        {type:"DIALOGUE",speaker:"帝國劍兵",text:"殿下！自己人。我守陛下的寢殿，剛才接到令，要我把您攔在這裡。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"你看見父王了嗎？"},
        {type:"DIALOGUE",speaker:"帝國劍兵",text:"沒有。傳令的人我也不認得。側門還開著，我替槍兵看左邊。"}
      ]},
      {id:"palace_gate",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_gate"},once:true,actions:[
        {type:"DIALOGUE",speaker:"德蘭",text:"低頭！門邊那個弓手已經上弦了。剛才那箭擦著我耳朵過去。"},
        {type:"DIALOGUE",speaker:"帝國弓手",text:"那就讓他也低一次頭。從這兒能看見他，我有一箭的空檔。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"替我們掩護，我去開門。德蘭，跟上。"}
      ]},
      {id:"palace_finale_intro",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_finale_intro"},once:true,actions:[
        {type:"DIALOGUE",speaker:"禁衛長",text:"把門關上。殿下，回內殿去。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"父王在哪裡？你先回答我。"},
        {type:"DIALOGUE",speaker:"德蘭",text:"他不會答的。我拖住他，你去扳門閂。"}
      ]},
      {id:"palace_finale_retreat",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_finale_retreat"},once:true,actions:[
        {type:"DIALOGUE",speaker:"禁衛長",text:"第二隊，上前！一個都別放走。"},
        {type:"DIALOGUE",speaker:"槍兵隊長",text:"德蘭，門只拉開一半。夠過一個人。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"你們先過。我替你們擋。"},
        {type:"DIALOGUE",speaker:"德蘭",text:"再等，門就落下來了。你出去，我們擋一會兒。"},
        {type:"DIALOGUE",speaker:"德蘭",text:"走，瑟坦。別回頭。"}
      ]}
    ]
  },
  campaign_west_canal:{
    id:"campaign_west_canal",events:[
      {id:"canal_open",trigger:{type:"TUTORIAL_DIALOGUE",beat:"canal_open"},once:true,actions:[
        {type:"DIALOGUE",speaker:"瑟坦",text:"（瑟坦混在逃難的人裡，還沒走到渡口，就和他們一起被押進了磚窯。）"},
        {type:"DIALOGUE",speaker:"莉維亞",text:"奧菲，燈別吹。等他轉過去，我從磚牆這邊摸到牢門。"}
      ]},
      {id:"canal_rescue",trigger:{type:"TUTORIAL_DIALOGUE",beat:"canal_rescue"},once:true,actions:[
        {type:"DIALOGUE",speaker:"莉維亞",text:"門開了。能走的先走。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"等等，裡面還有一個。她站不起來。"},
        {type:"DIALOGUE",speaker:"莉維亞",text:"你扶一邊，我扶另一邊。走。"},
        {type:"DIALOGUE",speaker:"奧菲",text:"走下面的拖船道。看到水閘旁那盞燈了嗎？守衛一放閘，那條路就沒了。"},
        {type:"DIALOGUE",speaker:"莉維亞",text:"那我們就走在最後。先叫他們過去，別回頭等我。"}
      ]}
    ]
  },
  prototype_script:{
    id:"prototype_script",
    events:[
      {
        id:"round3_reinforcement_demo",
        trigger:{type:"ROUND_START",round:3,team:"PLAYER"},
        once:true,
        actions:[
          {type:"LOG",text:"【事件框架測試】遠方傳來增援的腳步聲。"}
        ]
      }
    ]
  }
};

export const StageEngine=(()=>{
  const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
  function create(scriptId,initialObjectives=null){
    return {
      scriptId,
      fired:new Set(),
      flags:{},
      objectives:{
        victory:clone(initialObjectives?.victory??null),
        defeat:clone(initialObjectives?.defeat??null)
      },
      encounterState:null
    };
  }
  function scriptFor(state){
    return STAGE_SCRIPTS[state?.scriptId]||null;
  }
  function objectives(state,fallback=null){
    return {
      victory:state?.objectives?.victory??fallback?.victory??null,
      defeat:state?.objectives?.defeat??fallback?.defeat??null
    };
  }
  function setObjective(state,action){
    if(!state||!action)return null;
    if(action.objectives){
      if(Object.prototype.hasOwnProperty.call(action.objectives,"victory"))state.objectives.victory=clone(action.objectives.victory);
      if(Object.prototype.hasOwnProperty.call(action.objectives,"defeat"))state.objectives.defeat=clone(action.objectives.defeat);
      return objectives(state);
    }
    const target=String(action.target||"").toUpperCase();
    if(target!=="VICTORY"&&target!=="DEFEAT")return null;
    if(!Object.prototype.hasOwnProperty.call(action,"objective"))return null;
    state.objectives[target.toLowerCase()]=clone(action.objective);
    return objectives(state);
  }
  function pendingActions(state,predicate){
    const script=scriptFor(state);
    if(!script)return [];
    const actions=[];
    for(const item of script.events||[]){
      if(item.once&&state?.fired?.has(item.id))continue;
      for(const action of item.actions||[]){
        if(!predicate||predicate(action,item))actions.push(action);
      }
    }
    return actions;
  }
  function hasPendingSpawn(state,team){
    return pendingActions(state,action=>action.type==="SPAWN"&&(!team||action.team===team)).length>0;
  }
  function matches(trigger,event){
    if(!trigger||trigger.type!==event.type)return false;
    for(const [key,value] of Object.entries(trigger)){
      if(key==="type")continue;
      if(event[key]!==value)return false;
    }
    return true;
  }
  function encounterEventType(type){
    if(type==="ROUND_START")return globalThis.EncounterEngine?.TRIGGER?.ROUND_START||"ROUND_START";
    if(type==="ENTER_TILE")return globalThis.EncounterEngine?.TRIGGER?.TILE_ENTER||"TILE_ENTER";
    return null;
  }
  function triggerEncounter(state,event,context){
    if(!state?.encounterState||!globalThis.EncounterEngine?.trigger)return[];
    return EncounterEngine.trigger(state.encounterState,event,{
      map:context.map,units:context.units,createUnit:context.createEncounterUnit,
      onSpawn:context.onEncounterSpawn,pushLog:context.log
    });
  }
  // Shared world-event order: tile entry may move the actor before forest collection.
  // All environment/rule dependencies belong to their existing engines. UI / network
  // callers supply only the active battle context and mode-specific callbacks.
  function runBattleEvent(state,event,context){
    const {map,units,round,random,log,commit}=context;
    const unitRuntime=context.unitRuntime??globalThis.UnitRuntimeEngine;
    const effect=context.effectEngine??globalThis.EffectEngine;
    const field=context.fieldEngine??globalThis.BattlefieldFieldEngine;
    const shield=context.shieldEngine??globalThis.ColinShieldMobilityEngine;
    if(event?.type==="ENTER_TILE"&&event.unitId){
      const entered=units.find(u=>u.id===event.unitId);
      if(entered?.alive){
        field.handleEntry({map,units,round},entered,{random,log:msg=>log?.(msg,"BATTLE"),commit});
        event={...event,x:entered.x,y:entered.y,z:entered.z};
      }
      if(entered?.shieldPassengerId)shield.syncPassenger(units,entered,{movement:true});
      if(shield.shieldOccupied(entered))effect.removeEffectById(entered,"FULL_SHIELD_DEFENSE");
    }
    if((event?.type==="ROUND_START"||event?.type==="ENTER_TILE")&&map)
      unitRuntime.syncForestSouls(map,units,event?.round??round);
    return run(state,event,context);
  }
  function run(state,event,context){
    if(!state)return[];
    const script=scriptFor(state),executed=[];
    if(script){
      for(const item of script.events||[]){
        if(item.once&&state.fired.has(item.id))continue;
        if(!matches(item.trigger,event))continue;
        let ok=true;
        for(const condition of item.conditions||[]){
          if(condition.type==="UNIT_HP_BELOW"){
            const unit=context.units.find(u=>u.id===condition.unitId||u.character.id===condition.characterId);
            if(!unit||unit.hp/unit.character.combat.hp*100>=condition.percent)ok=false;
          }else if(condition.type==="FLAG"){
            if(state.flags[condition.key]!==condition.value)ok=false;
          }
        }
        if(!ok)continue;
        for(const action of item.actions||[]){
          if(action.type==="LOG"||action.type==="DIALOGUE"){
            if(action.type==="DIALOGUE")context.onDialogue?.(action);
            context.log(action.type==="DIALOGUE"?`${action.speaker||""}：${action.text}`:action.text);
          }else if(action.type==="SPAWN"){
            context.spawn(action);
          }else if(action.type==="SET_FLAG"){
            state.flags[action.key]=action.value;
          }else if(action.type==="SET_OBJECTIVE"){
            const active=setObjective(state,action);
            if(active)context.onObjectiveChanged?.(active,action);
          }
        }
        if(item.once)state.fired.add(item.id);
        executed.push(item.id);
        triggerEncounter(state,{
          type:globalThis.EncounterEngine?.TRIGGER?.SCRIPT||"SCRIPT",
          scriptEventId:item.id,
          sourceEventType:event?.type||null,
          round:event?.round,
          team:event?.team,
          flags:state.flags
        },context);
      }
    }
    const encounterType=encounterEventType(event?.type);
    if(encounterType){
      triggerEncounter(state,{...event,type:encounterType,flags:state.flags},context);
    }
    const progression=globalThis.EncounterEngine?.TRIGGER?.ENCOUNTER_PROGRESS;
    if(progression&&(event?.type==="UNIT_DEFEATED"||event?.type==="ROUND_START"))
      triggerEncounter(state,{...event,type:progression,flags:state.flags},context);
    return executed;
  }
  return Object.freeze({create,run,runBattleEvent,objectives,setObjective,pendingActions,hasPendingSpawn});
})();
globalThis.STAGE_SCRIPTS=STAGE_SCRIPTS;
globalThis.StageEngine=StageEngine;
