import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../js/diagnostics.js',import.meta.url),'utf8');
const i=s.indexOf('function textureFootprint('),j=s.indexOf('function geometryFootprint(',i);
const count=vm.runInNewContext(s.slice(i,j)+'\ntextureFootprint');
const fixture={width:1024,height:1024,source:1,isReady:true,generateMipMaps:true};
test('BC7 and ASTC use 16-byte blocks at every mip and shared handles count once',()=>{
 const bc7={...fixture,_uploadedCompressedFormat:0x8e8d};
 const astc={...fixture,_uploadedCompressedFormat:0x93d0};
 const plain={...fixture,format:5,type:0};
 const r=count({getLoadedTexturesCache:()=>[bc7,bc7,astc,plain,{...bc7,isReady:false},{...bc7,_uploadedCompressedFormat:0xff}]});
 assert.deepEqual({...r},{bytes:8388660,estimated:3,pending:1,unknown:1,compressedBytes:2796256,compressedCount:2});
});
