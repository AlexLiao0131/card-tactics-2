import assert from 'node:assert/strict';
import test from 'node:test';
import {MapDatabase} from '../js/map-database.js';
import {PalaceScenery} from '../js/palace-scenery.js';
import {setSceneGraphicsProfile} from '../js/graphics-profile.js';
const parts=[],textures=[];
const part=(name,opts)=>({position:{set(...xyz){parts.push([opts,xyz])}},rotation:{}});
class Color3{static FromHexString(){return new Color3()} scale(){return this}}
globalThis.BABYLON={Color3,MeshBuilder:{CreateBox:part,CreateCylinder:part},
 Texture:class{constructor(url){this.url=url;textures.push(this)}dispose(){this.disposed=true}},
 StandardMaterial:class{freeze(){}dispose(){}},
 Mesh:{MergeMeshes:items=>({count:items.length,dispose(){},freezeWorldMatrix(){},
 getVerticesData:k=>({position:[5,2,10,5,2,10],normal:[0,1,0,1,0,0],uv:[0,0,0,0]})[k],
 setVerticesData(k,v){assert.equal(k,'uv');assert.deepEqual(v,[1,2,2,.4])}})}};
for(const [ua,size] of [['desktop',512],['iPhone',128]])test(ua,()=>{
 const scene={};setSceneGraphicsProfile(scene,{nav:{userAgent:ua},storage:{getItem:()=>null}});
 const r=new PalaceScenery(scene),map=MapDatabase.createMap('campaign_palace'),before=structuredClone(map);
 textures.length=parts.length=0;
 r.sync(map);r.sync(map);
 assert.deepEqual(map,before);
 assert.equal(textures.length,1);assert.equal(textures[0].url,'./assets/palace/vein-'+size+'.jpg');
 assert.deepEqual(r.batches.filter(m=>m.material.diffuseTexture===textures[0]).map(m=>m.name).sort(),['cream','dark','marble'].map(k=>'palace-scenery-'+k));
 assert.equal(r.batches.reduce((n,m)=>n+m.count,0),parts.length);
 console.log({size,batches:r.batches.length,parts:parts.length,triangles:parts.reduce((n,[o])=>n+(o.tessellation?4*o.tessellation:12),0)});
 r.sync(MapDatabase.createMap('campaign_west_canal'));
 assert.ok(textures[0].disposed);assert.equal(textures.length,1);
 assert.ok(r.materials.every(m=>!m.diffuseTexture));
});
