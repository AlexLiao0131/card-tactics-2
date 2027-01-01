const KEY="ct2.campaign.palace.route.v1";
const STORY_KEY="ct2.campaign.strangers.progress.v1",STORY_ID="campaign_strangers";
const STAGE="campaign_palace_escape",CANAL="campaign_west_canal";
const LOCATIONS={
  palace:{x:351,y:146,status:"第一章完成　王都側門",chapter:"鐘響之前",story:"身後傳來落閘聲。瑟坦在渠邊等了一會兒。德蘭沒出來，其他人也沒有。"},
  kiln:{x:196,y:404,status:"已抵達　西渠磚窯",chapter:"第二章　西渠沒有名冊",story:"瑟坦混進逃難的人群，卻被奴隸販子一起押走。入夜，一行人循著求救聲，來到西渠磚窯外。"},
  safe:{x:196,y:404,status:"第二章完成　西渠水閘",chapter:"三人都過了水閘",story:"閘門在船尾落下。莉維亞等到第三個人坐穩，才把纜繩丟開。瑟坦望著水面，沒問這艘船要去哪。"}
};

const STORY_LABELS={
 zh:{start:"開始第三章",resume:"繼續第三章",replay:"重播第三章",status:"第三章完成・暫時同行",chapter:"船上的陌生人",story:"兩名獲救者已各自離開。瑟坦、莉維亞和奧菲一起上路。",next:"第四章尚未開放"},
 en:{start:"Start Chapter 3",resume:"Continue Chapter 3",replay:"Replay Chapter 3",status:"Chapter 3 complete · Traveling together",chapter:"Strangers on the Boat",story:"The two survivors have gone their separate ways. Setan, Livia and Ophi continue together.",next:"Chapter 4 is not yet available"},
 ja:{start:"第3章を始める",resume:"第3章を続ける",replay:"第3章をもう一度",status:"第3章完了・共に旅へ",chapter:"舟の上の知らない人たち",story:"救出された二人は別の道へ。セタン、リヴィア、オフィは共に旅を続ける。",next:"第4章はまだ公開されていません"}
};

export function bindCampaignOverworld({
  shell,screen,campaignUI,events=globalThis.window,storage,delay=globalThis.setTimeout.bind(globalThis),
  reducedMotion=()=>globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true
}){
  if(!screen)return {restore:()=>false,hasProgress:()=>false};
  const item=tag=>screen.querySelector(tag);
  const head=item("#campaignWorldTitle"),staticToken=item("#campaignMapToken"),movingToken=item("#campaignMapTraveler"),motion=item("#campaignMapMove");
  const status=item("[data-world-status]"),chapter=item("[data-world-chapter]"),story=item("[data-world-story]");
  const travel=item("[data-world-travel]"),back=item("[data-world-back]");
  const storyNext=screen.ownerDocument.createElement("button");
  storyNext.type="button";storyNext.dataset.worldStoryNext="";storyNext.hidden=true;travel.parentElement.insertBefore(storyNext,travel);
  let at=null,serial=0,transientStory=null;
  function locale(){const l=screen.ownerDocument.documentElement.lang||"zh";return l.toLowerCase().startsWith("en")?"en":l.toLowerCase().startsWith("ja")?"ja":"zh";}
  function storyProgress(){
    try{const p=JSON.parse(cache().getItem(STORY_KEY)||"null");if(p?.id===STORY_ID&&Number.isInteger(p.line)&&p.line>=0&&typeof p.completed==="boolean")return p;}catch{}
    return transientStory??{id:STORY_ID,line:0,completed:false};
  }
  function saveStory(line,completed){
    const p={id:STORY_ID,line,completed};transientStory=p;try{cache().setItem(STORY_KEY,JSON.stringify(p));}catch{}
  }
  const cache=()=>storage??globalThis.localStorage;
  function draw(place){
    at=place;
    const label=STORY_LABELS[locale()];const point=place==="strangers"?{...LOCATIONS.safe,status:label.status,chapter:label.chapter,story:label.story+" "+label.next}:LOCATIONS[place];
    status.textContent=point.status;
    chapter.textContent=point.chapter;
    story.textContent=point.story;
    staticToken.setAttribute("cx",point.x);
    staticToken.setAttribute("cy",point.y);
    staticToken.removeAttribute("visibility");
    movingToken.setAttribute("visibility","hidden");
    travel.hidden=false;travel.disabled=false;
    travel.textContent=place==="palace"?"沿西渠前進":place==="kiln"?"開始第二章":"重玩第二章";
    back.disabled=false;
    storyNext.hidden=!(campaignUI&&globalThis.StageEngine?.storyScene&&(place==="safe"||place==="strangers"));
    const progress=storyProgress();storyNext.textContent=place==="strangers"?label.replay:progress.line>0?label.resume:label.start;
    travel.classList.toggle("world-replay",!storyNext.hidden);
  }
  function save(place){try{cache().setItem(KEY,place);}catch{/* still playable without storage */}}
  function open(place){
    serial++;draw(place);shell.show(screen.id);head.focus({preventScroll:true});
  }
  function startStory(){
    if(at!=="safe"&&at!=="strangers")return false;
    const scene=globalThis.StageEngine?.storyScene(STORY_ID,locale());
    if(!scene?.lines?.length||!campaignUI)return false;
    const previous=storyProgress(),replay=previous.completed||at==="strangers";
    let index=replay?0:Math.min(previous.line,scene.lines.length-1),closed=false;
    const persist=()=>{if(!replay)saveStory(index,false);};
    const onExit=()=>{if(closed)return;closed=true;persist();campaignUI.closeStory();draw(at);storyNext.focus({preventScroll:true});};
    const show=()=>{
      persist();
      campaignUI.showStoryLine(scene.lines[index],{chapter:scene.chapter,title:scene.title,lastLine:index===scene.lines.length-1,locale:locale(),onExit,onNext:()=>{
        if(closed)return;
        if(index+1<scene.lines.length){index++;show();return;}
        closed=true;saveStory(0,true);campaignUI.closeStory();save("strangers");open("strangers");
      }});
    };
    show();return true;
  }
  storyNext.onclick=startStory;
  events.addEventListener("cardtactics:campaign-cleared",e=>{
    if(!globalThis.document?.getElementById("battleScreen")?.classList.contains("active"))return;
    const place=e.detail?.stageId===STAGE?"palace":e.detail?.stageId===CANAL?(storyProgress().completed?"strangers":"safe"):null;
    if(place){open(place);save(place);}
  });
  back.onclick=()=>{serial++;shell.show("campaignScreen");};
  travel.onclick=()=>{
    if(travel.disabled)return;
    if(at==="kiln"||at==="safe"||at==="strangers"){shell.startCampaignStage(CANAL);return;}
    if(at!=="palace")return;
    const stamp=++serial;
    const arrive=()=>{if(stamp!==serial)return;draw("kiln");save("kiln");chapter.setAttribute("tabindex","-1");chapter.focus({preventScroll:true});};
    if(reducedMotion()||typeof motion?.beginElement!=="function"){arrive();return;}
    travel.disabled=true;back.disabled=true;
    staticToken.setAttribute("visibility","hidden");
    movingToken.removeAttribute("visibility");status.textContent="沿西渠前進中";
    try{motion.beginElement();delay(arrive,1330);}catch{arrive();}
  };
  function savedPlace(){
    try{const place=cache().getItem(KEY);return place==="strangers"&&storyProgress().completed?place:Object.hasOwn(LOCATIONS,place)?place:null;}catch{return null;}
  }
  return {hasProgress:()=>savedPlace()!==null,restore(){
    const place=savedPlace();if(!place)return false;
    open(place);return true;
  }};
}
