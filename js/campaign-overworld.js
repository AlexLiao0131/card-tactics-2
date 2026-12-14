const KEY="ct2.campaign.palace.route.v1";
const STAGE="campaign_palace_escape",CANAL="campaign_west_canal";
const LOCATIONS={
  palace:{x:351,y:146,status:"第一章完成　王都側門",chapter:"鐘響之前",story:"身後傳來落閘聲。瑟坦在渠邊等了一會兒。德蘭沒出來，其他人也沒有。"},
  kiln:{x:196,y:404,status:"已抵達　西渠磚窯",chapter:"第二章　西渠沒有名冊",story:"瑟坦混進逃難的人群，卻被奴隸販子一起押走。入夜，一行人循著求救聲，來到西渠磚窯外。"},
  safe:{x:196,y:404,status:"第二章完成　西渠水閘",chapter:"三人都過了水閘",story:"閘門在船尾落下。莉維亞等到第三個人坐穩，才把纜繩丟開。瑟坦望著水面，沒問這艘船要去哪。"}
};

export function bindCampaignOverworld({
  shell,screen,events=globalThis.window,storage,delay=globalThis.setTimeout.bind(globalThis),
  reducedMotion=()=>globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true
}){
  if(!screen)return {restore:()=>false,hasProgress:()=>false};
  const item=tag=>screen.querySelector(tag);
  const head=item("#campaignWorldTitle"),staticToken=item("#campaignMapToken"),movingToken=item("#campaignMapTraveler"),motion=item("#campaignMapMove");
  const status=item("[data-world-status]"),chapter=item("[data-world-chapter]"),story=item("[data-world-story]");
  const travel=item("[data-world-travel]"),back=item("[data-world-back]");
  let at=null,serial=0;
  const cache=()=>storage??globalThis.localStorage;
  function draw(place){
    at=place;
    const point=LOCATIONS[place];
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
  }
  function save(place){try{cache().setItem(KEY,place);}catch{/* still playable without storage */}}
  function open(place){
    serial++;draw(place);shell.show(screen.id);head.focus({preventScroll:true});
  }
  events.addEventListener("cardtactics:campaign-cleared",e=>{
    if(!globalThis.document?.getElementById("battleScreen")?.classList.contains("active"))return;
    const place=e.detail?.stageId===STAGE?"palace":e.detail?.stageId===CANAL?"safe":null;
    if(place){open(place);save(place);}
  });
  back.onclick=()=>{serial++;shell.show("campaignScreen");};
  travel.onclick=()=>{
    if(travel.disabled)return;
    if(at==="kiln"||at==="safe"){shell.startCampaignStage(CANAL);return;}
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
    try{const place=cache().getItem(KEY);return Object.hasOwn(LOCATIONS,place)?place:null;}catch{return null;}
  }
  return {hasProgress:()=>savedPlace()!==null,restore(){
    const place=savedPlace();if(!place)return false;
    open(place);return true;
  }};
}
