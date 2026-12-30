import test from 'node:test';
import assert from 'node:assert/strict';
import {CardHandUI} from '../../js/card-hand-ui.js';

function arrange(before, after, canMoveInPlace=false) {
  const mutations=[];
  const fan={children:[],querySelector:()=>fan.children[0],querySelectorAll:()=>fan.children,
    insertBefore(node,anchor){
      mutations.push(['insert',node.dataset.card]);
      if(node.parentNode===fan)node.remove();
      fan.children.splice(anchor?fan.children.indexOf(anchor):fan.children.length,0,node);
      node.parentNode=fan;
    }};
  if(canMoveInPlace)fan.moveBefore=(node,anchor)=>{
    mutations.push(['move',node.dataset.card]);
    fan.children.splice(fan.children.indexOf(node),1);
    fan.children.splice(anchor?fan.children.indexOf(anchor):fan.children.length,0,node);
  };
  const card=(id,i,disabled=false)=>({
    dataset:{card:id,handIndex:String(i)},className:'fan-card',disabled,style:{cssText:''},
    innerHTML:'<img><small>'+i+'</small>',_visualSignature:'<img><small></small>',
    parentNode:null, matches:()=>true, querySelector:()=>null,
    attributes:disabled?{title:"No legal target","aria-label":id+": No legal target"}:{},
    getAttribute(name){return Object.hasOwn(this.attributes,name)?this.attributes[name]:null;},
    hasAttribute(name){return Object.hasOwn(this.attributes,name);},
    setAttribute(name,value){this.attributes[name]=String(value);},
    removeAttribute(name){delete this.attributes[name];},
    remove(){
      mutations.push(['detach',id]);
      fan.children.splice(fan.children.indexOf(this),1);
      this.parentNode=null;
    }
  });
  const original=before.map((id,i)=>card(id,i));
  fan.children=original.slice();original.forEach(c=>c.parentNode=fan);
  const next={children:after.map((id,i)=>card(id,i,true)),querySelector:()=>next.children[0]};
  const previousDocument=globalThis.document;
  try{
    globalThis.document={createElement:()=>({content:{querySelector:()=>next}})};
    CardHandUI.prototype.syncHand.call({regionMarkup:new Map(),regions:new Map([['hand',{querySelector:()=>fan}]])},'new hand');
  }finally{globalThis.document=previousDocument;}
  return {fan,original,mutations};
}

test('deploying a middle card never detaches the remaining portrait or scenery nodes',()=>{
  const {fan,original,mutations}=arrange(['hero','spent','troop','spell'],['hero','troop','spell']);
  assert.deepEqual(mutations,[['detach','spent']]);
  assert.deepEqual(fan.children,[original[0],original[2],original[3]]);
  assert.ok(fan.children.every((card,i)=>card.disabled&&card.dataset.handIndex===String(i)));
  assert.ok(fan.children.every(card=>card.getAttribute("title")==="No legal target"&&card.getAttribute("aria-label")===card.dataset.card+": No legal target"));
});

test('duplicate counts survive spending and a draw inserts only the new card',()=>{
  const {fan,original,mutations}=arrange(['troop','troop','hero'],['troop','hero','draw']);
  assert.deepEqual(mutations,[['detach','troop'],['insert','draw']]);
  assert.equal(fan.children[0],original[0]);
  assert.equal(fan.children[1],original[2]);
});

test('a true reorder uses the state-preserving DOM move when supported',()=>{
  const {fan,original,mutations}=arrange(['hero','troop'],['troop','hero'],true);
  assert.deepEqual(mutations,[['move','troop']]);
  assert.deepEqual(fan.children,[original[1],original[0]]);
});
