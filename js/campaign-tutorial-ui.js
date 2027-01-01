/** Presents chapter dialogue and guidance; never grants cards or changes the board. */
export function bindCampaignTutorial(runtime){
  const dialogue=document.querySelector("#campaignDialogue");
  const hint=document.querySelector("#campaignHint");
  const battle=document.querySelector("#battleScreen");
  const next=dialogue.querySelector("button");
  const left=dialogue.querySelector("[data-campaign-left]");
  const right=dialogue.querySelector("[data-campaign-right]");
  const skip=hint.querySelector("[data-campaign-skip]");
  const look=hint.querySelector("[data-campaign-look]");
  let rightSpeaker="德蘭",nodeKey=null,lastFocused=null,renderer=null,guide=null;
  let standalone=null,originalParent=null,originalNext=null;
  const exitStory=document.createElement("button");
  exitStory.type="button";exitStory.dataset.campaignStoryExit="";exitStory.hidden=true;dialogue.appendChild(exitStory);
  const storyUI={
    zh:{chapter:n=>`第 ${n} 章`,next:"繼續",finish:"完成本章",exit:"儲存並返回"},
    en:{chapter:n=>`Chapter ${n}`,next:"Continue",finish:"Finish chapter",exit:"Save and return"},
    ja:{chapter:n=>`第 ${n} 章`,next:"続ける",finish:"章を完了",exit:"保存して戻る"}
  };
  function portrait(img,speaker){
    const entry=globalThis.VisualDatabase?.campaignSpeakerArt(speaker);
    if(!entry){img.removeAttribute("src");img.alt="";img.parentElement.hidden=true;return;}
    const src="./"+entry.src;
    if(img.getAttribute("src")!==src)img.src=src;
    img.parentElement.hidden=false;
    img.classList.toggle("full-art-crop",entry.crop);
    img.alt=speaker;
    img.onerror=()=>{if(img.getAttribute("src")===src)img.parentElement.hidden=true;};
  }
  function focus({force=false}={}){
    if(!guide?.focus?.length||!renderer||!battle.classList.contains("active"))return;
    const points=guide.focus.map(p=>{
      const tile=renderer.lastState?.map?.tiles?.find(t=>t.x===p.x&&t.y===p.y);
      return {...p,renderZ:tile?.elevation??0};
    });
    if(!force&&guide.key===lastFocused)return;
    if(renderer.camera.focusEngagement(points,`campaign:${guide.key}`,{minZoom:1.62,maxZoom:1.82,screenLift:.17})){
      lastFocused=guide.key;
    }
  }
  function paintLine(line,{nodeTitle,nextLabel,story=false,nodeId=null}={}){
    if(story){
      if(line.narration){portrait(left,"");portrait(right,"");}
      else{
        portrait(left,"瑟坦");portrait(right,line.speaker==="瑟坦"?rightSpeaker:line.speaker);
        if(line.speaker!=="瑟坦"&&globalThis.VisualDatabase?.campaignSpeakerArt(line.speaker))rightSpeaker=line.speaker;
      }
    }else{
      if(nodeKey!==nodeId){rightSpeaker=nodeId==="palace_finale"?"禁衛長":["canal_approach","canal_rescue"].includes(nodeId)?"莉維亞":nodeId==="court"?"帝國劍兵":nodeId==="gate"?"帝國弓手":"槍兵隊長";nodeKey=nodeId;}
      if(line.speaker!=="瑟坦"&&globalThis.VisualDatabase?.campaignSpeakerArt(line.speaker))rightSpeaker=line.speaker;
      portrait(left,"瑟坦");portrait(right,rightSpeaker);
    }
    left.parentElement.classList.toggle("speaking",!line.narration&&line.speaker==="瑟坦");
    right.parentElement.classList.toggle("speaking",!line.narration&&line.speaker!=="瑟坦");
    dialogue.querySelector("[data-campaign-node]").textContent=nodeTitle;
    dialogue.querySelector("strong").textContent=line.displaySpeaker??line.speaker;
    dialogue.querySelector("p").textContent=line.text;
    next.textContent=nextLabel;
    if(!dialogue.open)dialogue.showModal();
  }
  function showStoryLine(line,{chapter,title,lastLine,locale="zh",onNext,onExit}){
    if(!standalone){originalParent=dialogue.parentNode;originalNext=dialogue.nextSibling;document.body.appendChild(dialogue);rightSpeaker="莉維亞";}
    const lang=String(locale).startsWith("en")?"en":String(locale).startsWith("ja")?"ja":"zh",ui=storyUI[lang];
    standalone={onNext,onExit};
    exitStory.hidden=false;exitStory.textContent=ui.exit;exitStory.onclick=()=>standalone?.onExit();
    paintLine(line,{nodeTitle:`${ui.chapter(chapter)}・${title}・${line.beatTitle}`,nextLabel:lastLine?ui.finish:ui.next,story:true});
  }
  function closeStory(){
    if(!standalone)return;
    standalone=null;if(dialogue.open)dialogue.close();
    exitStory.hidden=true;exitStory.onclick=null;
    if(originalParent){if(originalNext?.parentNode===originalParent)originalParent.insertBefore(dialogue,originalNext);else originalParent.appendChild(dialogue);}
    originalParent=originalNext=null;nodeKey=null;
  }
  next.onclick=()=>standalone?standalone.onNext():runtime.tutorialNextLine();
  dialogue.addEventListener("cancel",event=>{event.preventDefault();if(standalone)standalone.onExit();});
  skip.onclick=()=>runtime.tutorialSkipDeployment();
  look.onclick=()=>focus({force:true});
  new MutationObserver(()=>{if(!standalone&&!battle.classList.contains("active")){
    if(dialogue.open)dialogue.close();hint.hidden=true;
  }}).observe(battle,{attributes:true,attributeFilter:["class"]});
  return {showStoryLine,closeStory,sync(activeRenderer){
    if(standalone)return;
    renderer=activeRenderer;guide=runtime.getCampaignGuide?.();
    if(!battle.classList.contains("active")||!guide){if(dialogue.open)dialogue.close();hint.hidden=true;battle.classList.remove("campaign-deployment-guide");return;}
    const {dialogue:line}=guide;
    battle.classList.toggle("campaign-deployment-guide",guide.step==="deploy"||!!line);
    hint.hidden=!!line;
    hint.querySelector("strong").textContent=`${guide.number}/${guide.total}　${guide.title}`;
    hint.querySelector("p").textContent=guide.hint||"";
    skip.hidden=guide.step!=="deploy"||!guide.showSkip;
    look.textContent=guide.lookLabel||(guide.step==="support"?"看弓手與目標":guide.step==="travel"?"看目的地":"看部署區");
    if(line){
      paintLine(line,{nodeId:guide.id,nodeTitle:`第 ${guide.number} 節　${guide.title}`,nextLabel:guide.lastLine?(guide.confirmLabel||"部署手牌"):"繼續"});
    }else if(dialogue.open)dialogue.close();
    if(guide.step==="travel"){
      if(guide.key!==lastFocused){
        lastFocused=guide.key;
        renderer?.camera?.restoreHomeView();
      }
    }else focus();
  }};
}
