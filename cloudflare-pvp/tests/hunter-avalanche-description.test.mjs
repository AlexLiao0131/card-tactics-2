import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CardDatabase} from '../../js/card-database.js';
const text="觸發積雪地形的雪崩。傷害與位移依積雪量及實際流動路徑決定；無法形成雪崩時不造成傷害。";
test('avalanche card describes dynamic terrain damage rather than a fixed zero and has both locale entries',()=>{const c=CardDatabase.get('avalanche_card');assert.equal(c.description,text);assert.equal(c.cost,6);assert.deepEqual(c.effect,{type:'AREA_DAMAGE',radius:0,damage:0,forces:['AVALANCHE_TRIGGER']});for(const f of ['ct2-en-playtest.js','ct2-ja-playtest.js'])assert.ok(fs.readFileSync(new URL('../../js/'+f,import.meta.url),'utf8').includes('dictionary.set('+JSON.stringify(text)+','),f);});
