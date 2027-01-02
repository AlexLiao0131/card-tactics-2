import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeIndexedTerrainDetail} from '../../js/terrain-renderer.js';
const kinds=['grass','soil','rock','sand','cliff'];
const code=readFileSync(new URL('../../js/terrain-renderer.js',import.meta.url),'utf8');
const receipt=JSON.parse(readFileSync(new URL('../../scripts/terrain-color-v1-receipt.json',import.meta.url),'utf8'));
test('authored terrain palette decodes to existing RGBA8 dimensions and rejects bad payload',()=>{
 const tiny=new Uint8Array(769);tiny.set([17,23,29],21);tiny[768]=7;
 assert.deepEqual([...decodeIndexedTerrainDetail(tiny,1)],[17,23,29,255]);
 assert.throws(()=>decodeIndexedTerrainDetail(tiny,2),/length/);
});
test('five mobile and PC land textures preserve baseline mean and contain actual source chroma',()=>{
 for(const kind of kinds)for(const size of [128,512]){
  const data=size===128?Buffer.from(code.match(new RegExp(kind+':"([A-Za-z0-9+/=]+)"'))[1],'base64'):readFileSync(new URL('../../assets/terrain/detail-high/'+kind+'-color-v1.bin',import.meta.url));
  const row=receipt.records.find(x=>x.kind===kind&&x.size===size);
  const rgba=decodeIndexedTerrainDetail(data,size);assert.equal(rgba.length,size*size*4);
  let n=0,chromatic=0,means=[0,0,0];for(let i=0;i<rgba.length;i+=4){assert.equal(rgba[i+3],255);n++;for(let j=0;j<3;j++)means[j]+=rgba[i+j];if(rgba[i]!==rgba[i+1]||rgba[i+1]!==rgba[i+2])chromatic++}
  assert.ok(chromatic>0,kind+' texture is still grayscale');
  for(const m of means)assert.ok(Math.abs(m/n-row.old_mean)<1.5,kind+' palette tint changed');
 }
});
