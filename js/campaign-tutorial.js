// State and transitions for authored campaign nodes. Battles, card costs and
// legal cells remain owned by the normal card/deployment controllers.
export function createCampaignTutorial(stage){
  return stage?.tutorial?.length?{node:-1,beat:0,lines:[],line:0,key:0,step:"travel",serial:0}:null;
}
export function campaignAdvance(t,stage,units,{player,pendingMove}={}){
  if(!t||t.step!=="travel")return null;
  const next=stage.tutorial[t.node+1];
  if(!next||!units.some(u=>u.alive&&u.team===player&&next.actors.includes(u.character?.id)&&
    u.id!==pendingMove?.unitId&&u.x>=next.entryX))return null;
  return next;
}
export function campaignOpen(t,stage,nodeId){
  if(!t||t.step!=="travel"||stage.tutorial[t.node+1]?.id!==nodeId)return false;
  t.node++;t.beat=0;t.step="dialogue";t.lines=[];t.line=0;t.key++;
  return true;
}
export function campaignBeat(t,stage){return stage?.tutorial?.[t?.node]?.beats[t?.beat]??null;}
export function campaignZones(t,stage){
  const ids=stage.tutorial.flatMap(n=>n.beats.map(b=>b.point));
  const active=campaignBeat(t,stage)?.point;
  for(const p of stage.deploymentPoints)if(ids.includes(p.id))p.owner=p.id===active?"PLAYER":"NEUTRAL";
}
export function campaignComplete(t,stage){
  if(!t||t.step!=="deploy")return null;
  if(stage.tutorial[t.node].beats[t.beat+1]){
    t.beat++;t.step="dialogue";t.lines=[];t.line=0;t.key++;return "dialogue";
  }
  t.step="travel";t.key++;return "travel";
}
export function campaignView(t,stage,cardState,pendingCard){
  if(!t||t.node<0)return null;
  const node=stage.tutorial[t.node],beat=campaignBeat(t,stage),next=stage.tutorial[t.node+1];
  const remaining=cardState.zones.hand.filter(id=>beat.cards.includes(id)).length;
  const area=stage.deploymentPoints.find(p=>p.id===beat.point)?.area||[];
  const target=t.rangedTarget?.alive?{x:t.rangedTarget.x,y:t.rangedTarget.y}:null;
  return {
    id:node.id,number:t.node+1,total:stage.tutorial.length,title:node.title,
    key:`${t.serial}:${t.key}`,step:t.step,
    dialogue:t.step==="dialogue"?t.lines[t.line]??null:null,
    lastLine:t.line>=t.lines.length-1,
    hint:t.step==="deploy"?(pendingCard?beat.place:beat.pick.replace("{count}",remaining)):node.travel,
    focus:t.step==="travel"?(next?.landmark||node.landmark):(beat.rangedArrival&&target?[...area,target]:area),
    showSkip:beat.optional===true,remaining
  };
}
