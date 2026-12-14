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
  next.onclick=()=>runtime.tutorialNextLine();
  dialogue.addEventListener("cancel",event=>event.preventDefault());
  skip.onclick=()=>runtime.tutorialSkipDeployment();
  look.onclick=()=>focus({force:true});
  new MutationObserver(()=>{if(!battle.classList.contains("active")){
    if(dialogue.open)dialogue.close();hint.hidden=true;
  }}).observe(battle,{attributes:true,attributeFilter:["class"]});
  return {sync(activeRenderer){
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
      if(nodeKey!==guide.id){rightSpeaker=guide.id==="palace_finale"?"禁衛長":["canal_approach","canal_rescue"].includes(guide.id)?"莉維亞":guide.id==="court"?"帝國劍兵":guide.id==="gate"?"帝國弓手":"槍兵隊長";nodeKey=guide.id;}
      if(line.speaker!=="瑟坦"&&globalThis.VisualDatabase?.campaignSpeakerArt(line.speaker))rightSpeaker=line.speaker;
      portrait(left,"瑟坦");portrait(right,rightSpeaker);
      left.parentElement.classList.toggle("speaking",line.speaker==="瑟坦");
      right.parentElement.classList.toggle("speaking",line.speaker!=="瑟坦");
      dialogue.querySelector("[data-campaign-node]").textContent=`第 ${guide.number} 節　${guide.title}`;
      dialogue.querySelector("strong").textContent=line.speaker;
      dialogue.querySelector("p").textContent=line.text;
      next.textContent=guide.lastLine?(guide.confirmLabel||"部署手牌"):"繼續";
      if(!dialogue.open)dialogue.showModal();
    }else if(dialogue.open)dialogue.close();
    if(guide.step==="travel"){
      if(guide.key!==lastFocused){
        lastFocused=guide.key;
        renderer?.camera?.restoreHomeView();
      }
    }else focus();
  }};
}
