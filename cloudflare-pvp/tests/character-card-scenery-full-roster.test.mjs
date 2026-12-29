
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import "../../js/character-database.js";
import {CARDS,CardDatabase} from "../../js/card-database.js";
import {VisualDatabase} from "../../js/visual-database.js";
const scene = id => VisualDatabase.characterCardScenery(CardDatabase.get(id));
const path = file => "assets/images/cards/backgrounds/" + file + ".webp";
const groups = Object.freeze({
  "church-cathedral": ["church_apprentice_card","church_heavy_knight_card","church_templar_card",
    "church_bishop_card","church_templar_hero_card","church_saint_card"],
  "demon-rift": ["demon_imp_card","demon_hellhound_card","demon_warrior_card","demon_succubus_card","velsa_card","felguard_card"],
  "sea-coral-court": ["sea_merfolk_spearman_card","sea_crab_guard_card","sea_siren_card","sea_tide_mage_card","nereia_card"],
  "angel-sky-sanctuary": ["angel_archer_hero_card"],
  "hunter-frontier": ["kahn_card","beast_wolfkin_card","beast_moon_priest_card","beast_boarkin_card","beast_catkin_card","beast_foxkin_card","beast_centaur_archer_card","beast_centaur_axe_card"],
  "cassandra-observatory": ["cassandra_card"],
  "safiya-moonlit-court": ["safiya_card"],
  "alchemist-workshop": ["alchemist_card"],
  "magda-arena": ["magda_card"],
  "milah-rooftop-market": ["cat_thief_hero_card"],
  "viola-eclipse-sanctuary": ["viola_card","darkelf_oathblade_card","darkelf_wayfarer_card","darkelf_hexarcher_card","darkelf_veilweaver_card","darkelf_bondbreaker_card"]
});
test("new backgrounds match exact official faction members and named override cards",()=>{
  for(const [name,ids] of Object.entries(groups)){
    for(const id of ids)assert.equal(scene(id),path(name),id);
  }
  assert.equal(scene("livia_card"),path("livia-snow-forest"));
  assert.equal(scene("seraphina_card"),path("seraphina-gothic-castle"));
  assert.equal(scene("ophi_eagle_card"),path("elf-forest"));
  assert.equal(scene("imperial_mage_card"),path("imperial-capital"));
});
test("all collectible character cards are routed; spell and noncard actors cannot receive scenery",()=>{
  for(const c of Object.values(CARDS)){
    const out=VisualDatabase.characterCardScenery(c);
    if(c.type==="CHARACTER"&&CardDatabase.canPersist(c))assert.ok(out,c.id);
    if(c.type==="SPELL")assert.equal(out,null,c.id);
  }
  for(const id of ["water_lurker","ancient_treant","campaign_gate_commander","training_target"]){
    assert.equal(VisualDatabase.characterCardScenery({id:id+"_card",characterId:id,type:"CHARACTER",faction:"HUNTER"}),null,id);
  }
  assert.equal(VisualDatabase.characterCardScenery({...CardDatabase.get("viola_card"),characterId:"somebody_else"}),null);
});
test("new scenes ship as shared bounded WebP assets",()=>{
  let delta=0;
  for(const name of Object.keys(groups)){
    const data=readFileSync(new URL("../../"+path(name),import.meta.url));
    assert.ok(data.length>12&&data.length<=56*1024,name);
    assert.equal(data.subarray(0,4).toString(),"RIFF",name);
    assert.equal(data.subarray(8,12).toString(),"WEBP",name);
    delta+=data.length;
  }
  assert.ok(delta<=11*56*1024);
});

import {heroCardFace} from "../../js/card-hand-ui.js";
test("the complete collectible character roster renders appropriate background layers",()=>{
  const active=Object.values(CARDS).filter(c=>c.type==="CHARACTER"&&CardDatabase.canPersist(c));
  for(const c of active){
    const art=heroCardFace(c,{variant:"collection"});
    const scene=VisualDatabase.characterCardScenery(c);
    assert.ok(scene&&art.includes(scene)&&art.includes("data-card-scene"),c.id);
  }
});
test("three Imperial troop card registrations use real transparent authored portraits and the capital",()=>{
  for(const role of ["swordsman","spearman","archer"]){
    const id="imperial_"+role+"_card", c=CardDatabase.get(id);
    const path="assets/images/cards/units/imperial_"+role+".png";
    assert.equal(VisualDatabase.card(id)?.art,path);
    const png=readFileSync(new URL("../../"+path,import.meta.url));
    assert.equal(png.readUInt32BE(16),1024);
    assert.equal(png.readUInt32BE(20),1536);
    assert.equal(png[25],6,"authored art must retain alpha");
    const markup=heroCardFace(c,{variant:"collection"});
    assert.ok(markup.includes(path)&&markup.includes("imperial-capital.webp"),id);
    assert.doesNotMatch(markup,/\/campaign\/[^"]+\.svg/);
  }
});
