import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SKILLS,PASSIVES,SkillDatabase as D} from '../../js/skill-database.js';
import {RESOURCE_PROFILES} from '../../js/resource-profile-database.js';
import {VisualDatabase as V} from '../../js/visual-database.js';
import {ItemDatabase} from '../../js/item-database.js';
import {skillIconMarkup,itemIconMarkup,battleItemMenuEntries,observeSkillIcons,releaseSkillIcons} from '../../js/battle-command-menu-ui.js';
const root=new URL('../../',import.meta.url);
const pathFor=url=>new URL(url,root);
const sha=b=>createHash('sha256').update(b).digest('hex');
function webpSize(b){
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
 for(let i=12;i+8<b.length;){const t=b.toString('ascii',i,i+4),n=b.readUInt32LE(i+4),o=i+8;
  if(t==='VP8X')return [1+b.readUIntLE(o+4,3),1+b.readUIntLE(o+7,3)];
  if(t==='VP8L'){assert.equal(b[o],0x2f);const bits=b.readUInt32LE(o+1);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  if(t==='VP8 '){assert.deepEqual([...b.subarray(o+3,o+6)],[0x9d,1,0x2a]);return [b.readUInt16LE(o+6)&0x3fff,b.readUInt16LE(o+8)&0x3fff];}
  i+=8+n+(n&1);
 }throw Error('Not a supported WebP image');
}
test('all 215 skills, 91 passives, 58 variants and 3 real forms have distinct exact cells in 32 hash-addressed 384x288 sheets',()=>{
 const keys=new Set(),cells=new Set(),sheets=new Set();
 const add=(skill,key)=>{assert.equal(D.semanticIconId(skill),key);const p=V.skillIcon(key);assert.ok(p,key);assert.match(p.url,/^assets\/ui\/skill-icons\/skill-atlas-\d{2}-[a-f0-9]{12}\.webp$/);assert.ok(p.column>=0&&p.column<4&&p.row>=0&&p.row<3);const cell=`${p.url}:${p.column}:${p.row}`;assert.ok(!cells.has(cell),key);cells.add(cell);keys.add(key);sheets.add(p.url);};
 assert.equal(Object.keys(SKILLS).length,215);assert.equal(Object.keys(PASSIVES).length,91);
 for(const s of [...Object.values(SKILLS),...Object.values(PASSIVES)]){add(s,s.id);assert.equal(D.inspect(s)?.semanticIconId,s.id);for(const v of s.variants||[]){const resolved=D.resolveVariant(s,v.id);add(resolved,`${s.id}:${v.id}`);assert.equal(D.inspect(resolved).semanticIconId,`${s.id}:${v.id}`);}}
 for(const [id,forms] of Object.entries(RESOURCE_PROFILES.duality.spellForms))for(const [form,override] of Object.entries(forms)){const s={...SKILLS[id],...override,_runtimeIconForm:form};add(s,`${id}:${form}`);assert.equal(D.inspect(s).semanticIconId,`${id}:${form}`);assert.ok(D.inspectVariants(id,{resourceRules:{duality:{}}}).some(v=>v.semanticIconId===`${id}:${form}`));}
 assert.equal(keys.size,367);assert.equal(sheets.size,32);assert.equal(cells.size,367);
 const files=readdirSync(pathFor('assets/ui/skill-icons/'));assert.equal(files.length,32);
 for(const url of sheets){assert.ok(files.includes(url.split('/').at(-1)));const b=readFileSync(pathFor(url));assert.deepEqual(webpSize(b),[384,288]);assert.ok(sha(b).startsWith(url.match(/([a-f0-9]{12})\.webp$/)[1]));}
});
test('source ID and exact variants survive memory, runtime forms and projected inspection; unknown keys never borrow imagery',()=>{
 assert.equal(D.semanticIconId({...SKILLS.nether_slash,_runtimeIconForm:'blue'}),'nether_slash:blue');
 assert.equal(D.semanticIconId({...SKILLS.nether_slash,_runtimeIconForm:'purple'}),'nether_slash:purple');
 assert.equal(D.semanticIconId({...SKILLS.nether_slash,_runtimeIconForm:'purple',_bloodMemory:true}),'nether_slash');
 assert.equal(D.semanticIconId({...D.resolveVariant('elemental_enchant','ENCHANT_FIRE'),_bloodMemory:true}),'elemental_enchant:ENCHANT_FIRE');
 assert.equal(D.semanticIconId({...SKILLS.shadow_step,_inspection:{semanticIconId:'shadow_step:purple'}}),'shadow_step:purple');
 assert.equal(D.semanticIconId({...SKILLS.shadow_step,semanticIconId:'shadow_step:purple'}),'shadow_step:purple');
 assert.equal(D.semanticIconId({...SKILLS.shadow_step,semanticIconId:'nether_slash:purple'}),null);
 assert.equal(D.semanticIconId({...SKILLS.elemental_enchant,variantId:'UNKNOWN'}),null);
 assert.equal(D.semanticIconId({...SKILLS.shadow_step,_runtimeIconForm:'blue'}),null);
 for(const k of ['GANFAN','magic_field','alchemy_potion_item','UNKNOWN','constructor','__proto__']){assert.equal(V.skillIcon(k),null);assert.equal(skillIconMarkup(k),'');}
 assert.match(skillIconMarkup('ganfan'),/data-skill-icon="ganfan" aria-hidden="true"/);
 assert.doesNotMatch(skillIconMarkup('ganfan'),/url\(|\.webp|src=/);
});
test('lazy DOM icon observer performs no URL binding before visibility, exact cell only, and unobserves removed controls',()=>{
 const oldD=globalThis.document,oldI=globalThis.IntersectionObserver;let instance;
 globalThis.document={baseURI:'https://example.test/card-tactics-2/'};
 globalThis.IntersectionObserver=class{constructor(cb){this.cb=cb;this.pending=new Set();instance=this;}observe(n){this.pending.add(n)}unobserve(n){this.pending.delete(n)}};
 try{const n=id=>({dataset:{skillIcon:id},style:{},matches:()=>true,querySelectorAll:()=>[],isConnected:true,getClientRects:()=>[1]});const first=n('ganfan'),second=n('ophi_triple_shot'),hidden=n('nether_slash:purple');
 observeSkillIcons(first);observeSkillIcons(second);observeSkillIcons(hidden);assert.equal(instance.pending.size,3);assert.equal(first.style.backgroundImage,undefined);assert.equal(hidden.style.backgroundImage,undefined);
 instance.cb([{target:hidden,isIntersecting:false,intersectionRatio:0},{target:first,isIntersecting:true,intersectionRatio:1},{target:second,isIntersecting:true,intersectionRatio:1}]);
 assert.ok(first.style.backgroundImage.includes(V.skillIcon('ganfan').url));assert.equal(first.style.backgroundImage,second.style.backgroundImage);assert.notEqual(first.style.backgroundPosition,second.style.backgroundPosition);assert.equal(first.dataset.skillIconReady,'1');assert.equal(hidden.style.backgroundImage,undefined);assert.equal(instance.pending.size,1);
 releaseSkillIcons(hidden);hidden.isConnected=false;instance.cb([{target:hidden,isIntersecting:true,intersectionRatio:1}]);assert.equal(hidden.style.backgroundImage,undefined);assert.equal(instance.pending.size,0);
 const item=n('item:torch');observeSkillIcons(item);assert.equal(item.style.backgroundImage,undefined);
 instance.cb([{target:item,isIntersecting:true,intersectionRatio:1}]);assert.ok(item.style.backgroundImage.includes(V.itemIcon('torch').url));assert.equal(item.style.backgroundSize,'400% 400%');assert.equal(item.style.backgroundPosition,'0% 100%');assert.equal(instance.pending.size,0);
 }finally{globalThis.document=oldD;globalThis.IntersectionObserver=oldI;}
});

test('all thirteen actual item IDs resolve thirteen unique cells of one separate lazy atlas',()=>{
 const ids=ItemDatabase.list().map(i=>i.id);assert.equal(ids.length,13);
 const unique=new Set(),urls=new Set();
 for(const id of ids){const d=V.itemIcon(id);assert.ok(d,id);assert.equal(d.columns,4);assert.equal(d.rows,4);unique.add(d.row*4+d.column);urls.add(d.url);assert.match(itemIconMarkup(id),new RegExp('data-skill-icon="item:'+id+'"'));assert.doesNotMatch(itemIconMarkup(id),/url\(|\.webp|src=/);}
 assert.equal(unique.size,13);assert.equal(urls.size,1);const url=[...urls][0],bytes=readFileSync(pathFor(url));assert.deepEqual(webpSize(bytes),[384,384]);assert.ok(sha(bytes).startsWith(url.match(/([a-f0-9]{12})\.webp$/)[1]));
 assert.equal(V.itemIcon('UNKNOWN'),null);assert.equal(itemIconMarkup('UNKNOWN'),'');assert.equal(V.skillIcon('torch'),null);
});
test('item menu keeps exact canonical item IDs separate from payload and target IDs',()=>{
 const item={itemId:'expedition_resource_bottle',name:'test',payloadId:'payload-a',choices:[{id:'MP',label:'mp',usable:true}]};
 const ground={itemId:'torch',name:'test',groundId:'ground-a',usable:true};
 const entries=battleItemMenuEntries({items:[item],ground:[ground],interactionAvailable:true});
 const use=entries.find(e=>e.id==='USE');assert.equal(use.payloadId,'payload-a');assert.equal(use.effectId,'MP');assert.equal(use.itemId,'expedition_resource_bottle');assert.equal(use.disabled,false);assert.ok(use.label.includes('mp'));
 assert.equal(entries.find(e=>e.id==='PICKUP').itemId,'torch');
 const manage=battleItemMenuEntries({mode:'item-manage',items:[item],allies:[{unitId:'ally-a',name:'ally'}],interactionAvailable:true});
 assert.equal(manage.find(e=>e.id==='DROP').itemId,item.itemId);assert.equal(manage.find(e=>e.id==='TRANSFER').targetUnitId,'ally-a');assert.equal(manage.find(e=>e.id==='TRANSFER').itemId,item.itemId);
});
