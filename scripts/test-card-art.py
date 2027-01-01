#!/usr/bin/env python3
"""Self-contained build/runtime tests; no downloaded artwork or live site needed."""
import importlib.util
import json
from pathlib import Path
import random
import shutil
import subprocess
import tempfile
import unittest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('build_card_art', ROOT/'scripts/build-card-art.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
ART = 'assets/images/cards/heroes'

def fixture(path, seed, size=(190, 285)):
    path.parent.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    # High frequency source colors, exact gradient alpha, and transparent edges.
    rgba = bytearray(rng.randbytes(size[0]*size[1]*4))
    for y in range(size[1]):
        for x in range(size[0]):
            rgba[(y*size[0]+x)*4+3] = 0 if x<3 else min(255, x*255//max(1,size[0]-10))
    Image.frombytes('RGBA', size, bytes(rgba)).save(path, format='PNG')

class CardArtTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        base = Path(cls.tmp.name)
        cls.src = base/'original'; cls.src.mkdir()
        # Mirror the real runtime module tree, including transitive relative imports.
        # This package scope is test-only; it covers both original and staged sites.
        (base/'package.json').write_text('{"type":"module"}\n', encoding='utf-8')
        shutil.copytree(ROOT/'js', cls.src/'js')
        shutil.copytree(ROOT/'shared', cls.src/'shared')
        for path in ['css/hero-card.css','css/unit-hud.css']:
            (cls.src/path).parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(ROOT/path,cls.src/path)
        fixture(cls.src/ART/'viola.PNG', 1, (540, 810))
        fixture(cls.src/ART/'livia.png', 2)
        fixture(cls.src/ART/'livia.PNG', 3)
        fixture(cls.src/ART/'hero-frame.png', 4, (120, 180))
        fixture(cls.src/ART/'hero-background.png', 5, (120, 180))
        for vector in ('hero-frame-integrated-thin.svg', 'card-faction-emblems.svg'):
            shutil.copy2(ROOT/ART/vector, cls.src/ART/vector)
        shutil.copy2(cls.src/ART/'livia.png', cls.src/ART/'colin.png')
        cls.originals = {p.relative_to(cls.src):p.read_bytes() for p in cls.src.rglob('*') if p.is_file()}
        cls.site = base/'site';shutil.copytree(cls.src,cls.site)
        cls.cache = base/'cache'
        cls.stats = module.build(cls.site,cls.cache)
        cls.report = json.loads((cls.site/module.OUTPUT/'report.json').read_text())
        cls.images = {i['source']:i for i in cls.report['images']}
    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()
    def test_original_pngs_and_source_are_unchanged(self):
        for path, data in self.originals.items():
            self.assertEqual((self.src/path).read_bytes(),data)
            if path.suffix.lower()=='.png':
                self.assertEqual((self.site/path).read_bytes(),data)
        self.assertEqual(self.stats['caseConflicts'],[f'{ART}/livia.png'])
    def test_dimensions_alpha_and_bytes(self):
        info=self.images[f'{ART}/viola.PNG']
        with Image.open(self.src/ART/'viola.PNG') as source:
            for tier,limit in [('hud',(128,192)),('card',(512,768)),('preview',source.size)]:
                variant=info[tier]
                with Image.open(self.site/variant['url']) as result:
                    expected=source.convert('RGBA');expected.thumbnail(limit,Image.Resampling.LANCZOS)
                    self.assertEqual(result.size,expected.size)
                    self.assertEqual(result.convert('RGBA').getchannel('A').tobytes(),expected.getchannel('A').tobytes())
                self.assertLess(variant['bytes'],info['sourceBytes'])
    def test_shared_sources_deduplicate_and_frame_geometry(self):
        for tier in ('hud','card','preview'):
            self.assertEqual(self.images[f'{ART}/livia.png'][tier]['url'],self.images[f'{ART}/colin.png'][tier]['url'])
        info=self.images[f'{ART}/hero-frame.png']['preview']
        path=self.site/info['url'].split('?')[0]
        with Image.open(path) as derived, Image.open(self.src/ART/'hero-frame.png') as original:
            self.assertEqual(derived.convert('RGBA').tobytes(),original.convert('RGBA').tobytes())
        # The unit HUD retains the original lossless raster frame; the card
        # surface now uses the authored thin vector and faction atlas. Both
        # actual staged references must resolve and remain exact.
        hud_css=(self.site/'css/unit-hud.css').read_text(encoding='utf-8')
        card_css=(self.site/'css/hero-card.css').read_text(encoding='utf-8')
        self.assertIn("../"+info['url'], hud_css)
        self.assertNotIn("../"+info['url'], card_css)
        background=self.images[f'{ART}/hero-background.png']['preview']
        self.assertIn("../"+background['url'], card_css)
        for vector in ('hero-frame-integrated-thin.svg', 'card-faction-emblems.svg'):
            self.assertIn("../"+ART+"/"+vector, card_css)
            self.assertEqual((self.site/ART/vector).read_bytes(),
                             (ROOT/ART/vector).read_bytes())
    def test_manifest_runtime_and_fallback(self):
        code=r'''
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const [site,source]=process.argv.slice(1);
const events={};globalThis.document={baseURI:'https://example.test/card-tactics-2/index.html',addEventListener:(name,fn)=>events[name]=fn};
const load=file=>import(pathToFileURL(file).href);
const {VisualDatabase:v}=await load(site+'/js/visual-database.js');
const base='assets/images/cards/heroes/';
const hud=v.characterHudPortrait('viola'),card=v.artworkUrl(base+'viola.png','card'),preview=v.artworkUrl(base+'viola.png','preview');
assert(hud.endsWith('.webp'));assert(card.endsWith('.webp'));assert(preview.endsWith('.webp'));
assert.equal(new Set([hud,card,preview]).size,3);
assert.equal(card,v.artworkUrl(base+'viola.PNG','card'));
assert.notEqual(v.artworkUrl(base+'livia.png'),v.artworkUrl(base+'livia.PNG'));
assert.equal(v.artworkUrl('https://other.test/'+base+'viola.png'), 'https://other.test/'+base+'viola.png');
assert.equal(v.artworkUrl(base+'new.png'),base+'new.png');
let stopped=0;const image={tagName:'IMG',src:new URL(card,document.baseURI).href,dataset:{}};
events.error({target:image,stopImmediatePropagation:()=>stopped++});assert(image.src.includes('viola.PNG?art='));assert.equal(stopped,1);
const {heroCardFace}=await load(site+'/js/card-hand-ui.js');
const hero={id:'viola_test',characterId:'viola',type:'CHARACTER',unitType:'HERO',name:'test',cost:5};
assert(heroCardFace(hero,{variant:'hand'}).includes(`src="${card}"`));
assert(heroCardFace(hero,{variant:'collection'}).includes('loading="lazy"'));
assert(heroCardFace(hero,{variant:'hand'}).includes('loading="eager"'));
assert(heroCardFace(hero,{variant:'preview'}).includes(`src="${preview}"`));
const raw=(await load(source+'/js/visual-database.js')).VisualDatabase;
assert.equal(raw.characterHudPortrait('viola'),base+'viola.PNG');
assert.equal(raw.artworkUrl(base+'viola.png'),base+'viola.png');
'''
        subprocess.run(['node','--input-type=module','-e',code,str(self.site),str(self.src)],check=True)
    def test_real_character_art_registration(self):
        code=r'''
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {CARDS} from './js/card-database.js';
import './js/character-database.js';
import {VisualDatabase as db} from './js/visual-database.js';
import {heroCardFace} from './js/card-hand-ui.js';
const expected = {livia:'cards/heroes/livia.png',viola:'cards/heroes/viola.PNG',
  safiya:'cards/heroes/safiya.PNG',alchemist:'cards/heroes/alchemist.PNG',
  campaign_seda:'campaign-seda.svg',campaign_deran:'campaign-deran.svg',
  imperial_swordsman:'cards/units/imperial_swordsman.png',imperial_spearman:'cards/units/imperial_spearman.png',
  imperial_archer:'cards/units/imperial_archer.png'};
for (const id of ["imperial_swordsman", "imperial_spearman", "imperial_archer", "imperial_heavy_guard", "imperial_hammer", "imperial_mage", "imperial_cavalry", "elf_shapeshifter", "elf_ranger", "elf_guard", "elf_priest", "church_apprentice", "church_heavy_knight", "church_templar", "church_bishop", "sea_merfolk_spearman", "sea_crab_guard", "sea_siren", "sea_tide_mage", "vampire_swordsman", "vampire_assassin", "vampire_gargoyle", "vampire_blood_mage", "beast_centaur_archer", "beast_centaur_axe", "beast_foxkin", "beast_boarkin", "beast_catkin", "beast_moon_priest", "beast_wolfkin", "demon_imp", "demon_warrior", "demon_hellhound", "demon_succubus", "felguard", "angel_penitent", "angel_judicator", "angel_sentinel", "angel_soulkeeper"]) expected[id]='cards/units/'+id+'.png';
for (const [id,relative] of Object.entries(expected)){
  const asset='assets/images/'+relative;
  const card=CARDS[id+'_card'];
  assert.equal(db.characterCardArt(id),asset,id); assert(existsSync(asset),id);
  const face=heroCardFace(card);
  assert(face.includes('src="'+asset+'"'),id);assert(!face.includes('hero-card--missing-art'),id);
}
for (const card of Object.values(CARDS)){
  const asset=db.characterCardArt(card.characterId);
  if(asset)assert(existsSync(asset),card.id+': '+asset);
}
assert.equal(db.characterCardArt('kahn'),'assets/images/cards/heroes/kahn.png');
  assert(existsSync('assets/images/cards/heroes/kahn.png'));
  assert(heroCardFace(CARDS.kahn_card).includes('src="assets/images/cards/heroes/kahn.png"'));
  assert(!heroCardFace(CARDS.kahn_card).includes('hero-card--missing-art'));
for (const [points, role] of [
  [[0x5e1d,0x570b,0x528d,0x5175],'swordsman'],
  [[0x69cd,0x5175,0x968a,0x9577],'spearman'],
  [[0x5e1d,0x570b,0x5f13,0x624b],'archer']
]){
  assert.equal(db.campaignSpeakerArt(String.fromCodePoint(...points))?.src,'assets/images/campaign-'+role+'.svg',role);
}
assert.equal(heroCardFace(CARDS.thunderstorm_card),'');
'''
        subprocess.run(['node','--input-type=module','-e',code],cwd=ROOT,check=True)
    def test_cache_reuse_and_changed_source_invalidates_url(self):
        second=Path(self.tmp.name)/'second';shutil.copytree(self.src,second)
        before=self.images[f'{ART}/viola.PNG']['card']['url']
        fixture(second/ART/'viola.PNG',6,(540,810))
        stats=module.build(second,self.cache)
        after=json.loads((second/module.OUTPUT/'report.json').read_text())
        new=next(i for i in after['images'] if i['source']==f'{ART}/viola.PNG')
        self.assertNotEqual(before,new['card']['url'])
        self.assertGreater(stats['cacheHits'],0)
        with self.assertRaisesRegex(ValueError,'manifest marker'):
            module.build(second,self.cache)
    def test_git_worktree_rejected(self):
        path=Path(self.tmp.name)/'git';path.mkdir();(path/'.git').mkdir()
        with self.assertRaisesRegex(ValueError,'Git working tree'):
            module.build(path)

class NormalizedUnitCardSourceTests(unittest.TestCase):
    def test_new_beast_blood_and_mounted_card_framing(self):
        # One validated source-art standard for the recently normalized batch.
        # Broader creatures retain their actual silhouettes, never distort or clip.
        ids = (
            'imperial_swordsman','imperial_spearman','imperial_archer','imperial_heavy_guard',
            'imperial_hammer','imperial_mage','imperial_cavalry','elf_shapeshifter',
            'elf_ranger','elf_guard','elf_priest','church_apprentice',
            'church_heavy_knight','church_templar','church_bishop','sea_merfolk_spearman',
            'sea_crab_guard','sea_siren','sea_tide_mage','vampire_swordsman',
            'vampire_assassin','vampire_gargoyle','vampire_blood_mage','beast_centaur_archer',
            'beast_centaur_axe','beast_foxkin','beast_boarkin','beast_catkin',
            'beast_moon_priest','beast_wolfkin','demon_imp','demon_warrior',
            'demon_hellhound','demon_succubus','felguard','angel_penitent',
            'angel_judicator','angel_sentinel','angel_soulkeeper','darkelf_oathblade',
            'darkelf_wayfarer','darkelf_hexarcher','darkelf_veilweaver','darkelf_bondbreaker',
        )
        for id in ids:
            with self.subTest(id=id), Image.open(ROOT/'assets/images/cards/units'/f'{id}.png') as source:
                self.assertEqual(source.size, (1024,1536))
                self.assertEqual(source.mode, 'RGBA')
                alpha=source.convert('RGBA').getchannel('A')
                self.assertEqual(alpha.getextrema(), (0,255))
                for corner in ((0,0),(source.width-1,0),(0,source.height-1),(source.width-1,source.height-1)):
                    self.assertEqual(alpha.getpixel(corner),0)
                l,t,r,b=alpha.point(lambda x:255 if x>32 else 0).getbbox()
                self.assertGreaterEqual((b-t)/source.height,.84)
                self.assertLessEqual((b-t)/source.height,.93)
                self.assertLessEqual((r-l)/source.width,.95)
                self.assertLessEqual(abs((l+r)/2-source.width/2),4)
                self.assertGreaterEqual(b,1468)
                self.assertLessEqual(b,1488)

if __name__=='__main__':
    unittest.main(verbosity=2)
