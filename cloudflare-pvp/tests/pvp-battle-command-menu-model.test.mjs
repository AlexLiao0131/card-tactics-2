import test from 'node:test';
import assert from 'node:assert/strict';
import {SkillDatabase} from '../../js/skill-database.js';
import {battleCommandEntries,battleSkillsForMenu,battleSkillCategory,
  battleSkillButtonLabel} from '../../js/battle-command-menu-ui.js';

test('one structural source models the original commands without guessed move/core/end rows',()=>{
  const entries=battleCommandEntries({capture:{id:'point',name:'中央據點'}});
  assert.deepEqual(entries.map(e=>e.label),[
    '佔領｜中央據點','攻擊','狀態','道具','魔法／特殊技能','待機']);
  assert.equal(entries.some(e=>/結束戰棋|攻擊 Core|^移動$/.test(e.label)),false);
  assert.deepEqual(battleCommandEntries({canAttack:false}).map(e=>e.id),
    ['STATUS','ITEMS','SPECIAL','WAIT']);
});

test('skill classification and variants are strictly original database data',()=>{
  const names=['slash','magic_bolt','shadow_step','elemental_enchant'];
  const skills=SkillDatabase.list(names);
  assert.deepEqual(battleSkillsForMenu(skills,{mode:'attack-menu'}).map(s=>s.id),['slash']);
  assert.deepEqual(battleSkillsForMenu(skills,{mode:'special-menu'}).map(s=>s.id),
    ['magic_bolt','shadow_step','elemental_enchant']);
  assert.equal(battleSkillCategory(SkillDatabase.get('slash')),'attack');
  assert.equal(battleSkillCategory(SkillDatabase.get('nether_slash')),'special');
  assert.equal(battleSkillCategory(SkillDatabase.get('angel_lift_drop')),'attack');
  assert.equal(battleSkillCategory(SkillDatabase.get('nereia_deep_drag')),'attack');
  assert.equal(battleSkillCategory(SkillDatabase.get('angel_carry_ally')),'special');
  assert.throws(()=>SkillDatabase.get('angel_wing_control'),/Unknown skill:/);
  assert.throws(()=>SkillDatabase.get('aquatic_depth_control'),/Unknown skill:/);
  assert.equal(battleSkillCategory({id:'unknown',category:'PASSIVE'}),null);
});

test('official skill label never fabricates unspecified range or MP cost',()=>{
  const skill=SkillDatabase.get('magic_bolt');
  assert.equal(battleSkillButtonLabel(skill),skill.name);
  assert.equal(battleSkillButtonLabel(skill,{min:2,max:4},'10 MP'),
    `${skill.name}｜射程 2-4｜10 MP`);
});

test('dialogue requires explicit legal availability in the shared battle menu',()=>{
 for(const hasDialogue of [undefined,false,null,0,1,'true',{},true]){
  const entries=battleCommandEntries({hasDialogue});
  assert.equal(entries.filter(e=>e.id==='DIALOGUE').length,Number(hasDialogue===true));
 }
});
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const boot=source('js/main.js');
const migrate=runInNewContext('('+boot.match(/function refreshLegacyCampaign[^]*?\n\}/)[0]+')',{URL});
const pages=['index.html','index.zh.playtest.html','index.en.playtest.html','index.ja.playtest.html','battletestindex.html'];
const required=['campaignScreen','campaignPalaceEscape','campaignResume','campaignWorldScreen','campaignMapTraveler','campaignMapMove','campaignHint','campaignDialogue'];

test('all campaign entries retain the chapter, world and guide controls',()=>{
 for(const page of pages){
  const html=source(page);
  for(const id of required)assert.equal(html.split('id="'+id+'"').length,2,page+' '+id);
  assert.doesNotMatch(html,/campaignPrototype|Prototype Battle/i);
  for(const style of ['campaign-tutorial','campaign-overworld'])assert.ok(html.includes(style+'.css'),page);
  assert.equal(migrate({getElementById:id=>html.includes('id="'+id+'"')?{}:null},{}),false);
 }
 assert.match(source('battletestindex.html'),/battletest-lab\.js/);
 assert.match(source('battletestindex.html'),/battletest-lab\.css/);
 assert.ok(boot.indexOf('if(!refreshLegacyCampaign(')<boot.indexOf('shell.bind()'));
});

test('old shells remove dead command before bind and refresh at most once, in place',()=>{
 for(const page of pages){
  const ids=new Set(['campaignPrototype','campaignScreen']);
  const doc={getElementById:id=>ids.has(id)?{remove:()=>ids.delete(id)}:null};
  const nav={href:'https://example.org/ct2/'+page+'?mode=boss#resume',replace(url){this.href=url;this.count++;},count:0};
  assert.equal(migrate(doc,nav),true);
  assert.equal(nav.href,'https://example.org/ct2/'+page+'?mode=boss&ct2CampaignShell=1#resume');
  assert.ok(!ids.has('campaignPrototype'));
  ids.add('campaignPrototype');
  assert.throws(()=>migrate(doc,nav),/CAMPAIGN_HTML_OUTDATED/);
  assert.equal(nav.count,1);
  for(const id of required)ids.add(id);
  ids.add('campaignPrototype');assert.equal(migrate(doc,nav),false);assert.equal(nav.count,1);
  assert.ok(!ids.has('campaignPrototype'));
 }
});

test('offline, Gemini, locale and PvP adapters use the conditional menu without placeholder handlers',()=>{
 for(const file of ['tactical-game','ct2-locale-tactical-game','pvp-tactical-ui']){
  const js=source('js/'+file+'.js');
  assert.match(js,/battleCommandEntries\(\{/);
  assert.doesNotMatch(js,/\bDIALOGUE:|entry\.id===['"]DIALOGUE|hasDialogue\s*:\s*true/);
  if(file!=='pvp-tactical-ui')assert.match(js,/TUTORIAL_DIALOGUE/);
 }
});
