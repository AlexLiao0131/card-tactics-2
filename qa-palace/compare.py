# Run from the candidate root, after reserving GPU time and restoring assets.
import subprocess, pathlib
from playwright.sync_api import sync_playwright
base='472b18f0c916d283b19dbd61e50d1690bd4cb437'
old=subprocess.check_output(['git','-c','safe.directory='+pathlib.Path.cwd().as_posix(),'show',base+':js/palace-scenery.js'])
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    for profile in ('high','performance'):
        for arm in ('before','after'):
            page=browser.new_page(viewport={'width':1440,'height':900})
            page.add_init_script("localStorage.setItem('ct2.graphics.profile.v1','"+profile+"')")
            if arm=='before':
                page.route('**/js/palace-scenery.js*',lambda r:r.fulfill(body=old,content_type='application/javascript'))
            page.goto('http://127.0.0.1:8766/index.html')
            for button in ('pressStart','menuCampaign','campaignPalaceEscape'):
                page.locator('#'+button).click()
            page.wait_for_function("window.CardTacticsRenderer?.palaceScenery?.key==='campaign_palace'",timeout=90000)
            page.wait_for_function("window.CardTacticsRenderer.palaceScenery.materials.every(m=>!m.diffuseTexture||m.diffuseTexture.isReady())")
            page.evaluate("()=>window.CardTacticsRenderer.scene.whenReadyAsync()")
            stats=page.evaluate("""()=>{
              const s=window.CardTacticsRenderer.palaceScenery;
              return [s.batches.length,s.batches.reduce((a,m)=>a+m.getTotalIndices()/3,0),
                s.materials.filter(m=>m.diffuseTexture).length,s.vein?.getSize().width||0]
            }""")
            print(profile,arm,stats)
            assert stats[0]==10 and stats[2:]==([0,0] if arm=='before' else [3,512 if profile=='high' else 128])
            page.locator('#battleCanvas').screenshot(path='qa-palace/'+profile+'-'+arm+'.png')
            page.close()
    browser.close()
