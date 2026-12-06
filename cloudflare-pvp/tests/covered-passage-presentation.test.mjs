import test from 'node:test';
import assert from 'node:assert/strict';
import {MapObjectRenderer} from '../../js/map-object-renderer.js';

const tile=(x,y,id,axis="X",elevation=0)=>({
  x,y,elevation,...(id?{coveredPassage:{id,axis}}:{})
});
const mockMesh=()=>({visibility:1,dispose(){this.disposed=true;}});
function make(){
  const view=Object.create(MapObjectRenderer.prototype);
  view.passageMeshes=new Map();
  // Babylon itself is tested manually; the branch state is an isolated,
  // dependency-free renderer contract test for the Worker test runner.
  view.createPassageTile=t=>({
    signature:`${t.coveredPassage.id}:${t.coveredPassage.axis}:${t.elevation}`,
    arch:mockMesh(),walls:mockMesh()
  });
  const paint=(tiles,units=[])=>view.syncPassages({units},new Map(tiles.map(t=>[`${t.x},${t.y}`,t])));
  return {view,paint,roof:key=>view.passageMeshes.get(key).arch};
}

test('a friendly inside opens only that passage; an outside or hostile unit cannot expose a roof',()=>{
  const {paint,roof}=make();
  const tiles=[tile(2,2,"ridge"),tile(3,2,"ridge"),tile(5,5,"detour","Y")];
  paint(tiles,[{x:2,y:2,selected:true,friendlyToViewer:false}]);
  assert.equal(roof('2,2').visibility,1);
  paint(tiles,[{x:2,y:2,friendlyToViewer:true,verticalMode:"FLYING"}]);
  assert.equal(roof('2,2').visibility,1);
  paint(tiles,[{x:2,y:2,friendlyToViewer:true}]);
  assert.ok(roof('2,2').visibility<.2&&roof('3,2').visibility<.2);
  assert.equal(roof('5,5').visibility,1);
  paint(tiles,[{x:2,y:2,friendlyToViewer:true,alive:false}]);
  assert.equal(roof('2,2').visibility,1);
});

test('a selected ally at either mouth enables view while elevation edits and map departure dispose old roofs',()=>{
  const {paint,roof,view}=make();
  const tiles=[tile(2,2,"ridge")];
  paint(tiles,[{x:2,y:1,friendlyToViewer:true,selected:true}]);
  assert.equal(roof('2,2').visibility,1,'solid side is not a mouth');
  paint(tiles,[{x:1,y:2,friendlyToViewer:true,selected:true}]);
  const old=roof('2,2'),wall=view.passageMeshes.get('2,2').walls;
  assert.ok(old.visibility<.2);
  paint([tile(2,2,"ridge","X",1)],[{x:3,y:2,friendlyToViewer:true,selected:true}]);
  assert.ok(old.disposed&&wall.disposed&&roof('2,2').visibility<.2);
  const current=roof('2,2');
  paint([]);
  assert.ok(current.disposed);
  assert.equal(view.passageMeshes.size,0);
});

test('a visible friendly tunnel pawn may win over foreground ground, never over another pawn',async()=>{
 const {GridPicker}=await import('../../js/grid-picker.js');
 const tile={kind:'tile-hit',x:1,y:1};
 const cave={kind:'unit-hit',x:2,y:2,friendlyCoveredPawn:true};
 const outside={kind:'unit-hit',x:3,y:3};
 let top=tile;
 const pick=meta=>({hit:true,pickedMesh:{metadata:meta}});
 const picker=new GridPicker({pick:(x,y,predicate)=>{
  if(predicate({metadata:top}))return pick(top);
  return predicate({metadata:cave})?pick(cave):{hit:false};
 }},null);
 picker.openPassagePawnCount=1;
 assert.deepEqual(picker.pickCurrent(30,50),{x:2,y:2});
 top=outside;
 assert.deepEqual(picker.pickCurrent(30,50),{x:3,y:3});
 top=tile;
 picker.openPassagePawnCount=0;
 assert.deepEqual(picker.pickCurrent(30,50),{x:1,y:1});
});
