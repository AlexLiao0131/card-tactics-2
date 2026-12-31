import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../js/battle-test-console.js',import.meta.url),'utf8');
function observe(pathname,search=''){
 const listeners=[];
 const document={readyState:'loading',addEventListener:(type,callback)=>listeners.push({type,callback})};
 runInNewContext(source,{location:{pathname,search},document,URLSearchParams});
 return listeners;
}
for(const path of ['/card-tactics-2/','/card-tactics-2/index.html','/card-tactics-2/index.en.playtest.html','/card-tactics-2/index.ja.playtest.html','/card-tactics-2/index.zh.playtest.html']){
 test(`normal player route does not initialize TEST: ${path}`,()=>assert.equal(observe(path).length,0));
}
test('neither unrelated query nor disabled value enables TEST',()=>{
 for(const query of ['?mode=cooptest','?battleTest=0','?battleTest=true','?lang=ja'])assert.equal(observe('/card-tactics-2/index.html',query).length,0);
});
test('explicit QA flag preserves existing console mount',()=>assert.equal(observe('/card-tactics-2/index.html','?battleTest=1')[0]?.type,'DOMContentLoaded'));
test('dedicated test lab preserves existing console mount',()=>assert.equal(observe('/card-tactics-2/battletestindex.html')[0]?.type,'DOMContentLoaded'));
