"""Run from repo root with Python Playwright. OUT/fixtures.json comes from forecast-locale-fixtures.mjs."""
from pathlib import Path
import json, re, subprocess, sys
from playwright.sync_api import sync_playwright

root = Path.cwd()
out = Path(sys.argv[1]).resolve()
base = "cf8164df1ca5fd58a549db4e45439addb0eda015"
fixtures = json.loads((out/"fixtures.json").read_text(encoding="utf8"))
cases = [[item[key], key=="reaction"] for item in fixtures for key in ("attack","reaction")]
# Extra presentation stress case, independent of the three canonical attacks.
source = (root/"js/battle-engagement-forecast.js").read_text(encoding="utf8")
rear = re.search(r"note:formationRear.length\?'([^']+)'",source)[1]
methods = [{"label":label,"valid":False,"bypassed":i%2==0}
           for i,label in enumerate("星鐵韌性・偏斜|全身大盾格擋|代償援護|援護防禦|精靈祝福之劍招架|重甲承受|大型盾牌格擋|小圓盾格擋|神器招架|全身大盾架勢|守護本能|巨劍招架|戰錘承受|星鐵劍招架|曲劍招架|法杖屏障|祝福長劍招架|細劍招架|聖劍招架|聖杖屏障|長劍招架|長槍偏斜|雙手劍招架|高維屏障|黑劍招架".split("|"))]
stress = dict(cases[1][0],formationRear=[{}],formationCount=3,note=rear,defenseMethods=methods)
cases.extend([[stress,False],[stress,True]])
origin="http://127.0.0.1:19283/"
results={}
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome",headless=True,args=[
        "--disable-gpu","--disable-webgl","--disable-software-rasterizer","--disable-background-networking"])
    for variant in ["base","candidate"]:
        for lang in ["zh","en","ja"]:
            page=browser.new_page(viewport={"width":620,"height":880},service_workers="block")
            errors=[]
            page.on("pageerror",lambda err:errors.append(str(err)))
            def serve(route):
                url=route.request.url
                if not url.startswith(origin):return route.abort()
                name=url[len(origin):].split("?")[0]
                if not name:
                    html=f'<html lang="{lang}"><meta charset="utf-8"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/unit-hud.css"><link rel="stylesheet" href="/css/unit-inspector.css"><body style="overflow:auto;background:#101928;color:white"><main id="skillBar" class="skillbar"></main>'
                    if lang!="zh":
                        html+=f'<script src="/js/ct2-skill-presentation.js"></script><script src="/js/ct2-{lang}-playtest.js"></script>'
                    return route.fulfill(content_type="text/html",body=html+"</body></html>")
                path=(root/name).resolve()
                if not path.is_relative_to(root) or not path.is_file() or path.suffix not in (".js",".css",".mjs"):return route.abort()
                body=subprocess.check_output(["git","show",base+":"+name]) if variant=="base" and name.endswith("-playtest.js") else path.read_bytes()
                route.fulfill(content_type="text/css" if name.endswith(".css") else "text/javascript",body=body)
            page.route("**/*",serve)
            page.goto(origin)
            data=page.evaluate("""async cases=>{
              const {BattleUI}=await import('/js/battle-ui.js');
              const ui=Object.create(BattleUI.prototype);
              const rows=[];
              for(const [forecast,enemy] of cases){
                ui.renderEngagementModel({mode:enemy?'enemy-reaction':'support-select',
                  attackerName:'A',defenderName:'B',skillName:[2,3].includes(rows.length)?'戰錘重擊':'制式突刺',forecast},()=>{});
                const card=document.querySelector('.combat-forecast');
                if(card.querySelector('summary'))card.querySelector('summary').click();
                await new Promise(r=>setTimeout(r,0));
                rows.push({text:card.innerText,skill:document.querySelector('.engagement-copy span').innerText,
                  bars:[...card.querySelector('.combat-forecast-track').children].map(x=>x.style.width)});
                if(rows.length===4)window.capture=card.cloneNode(true);
              }
              document.getElementById('skillBar').replaceChildren(window.capture);
              return rows;
            }""",cases)
            assert not errors,errors
            name=variant+"-"+lang
            page.locator(".combat-forecast").screenshot(path=str(out/(name+".png")),timeout=5000)
            (out/(name+".json")).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf8")
            results[name]=data
            page.close()
    browser.close()
assert results["candidate-zh"]==results["base-zh"]
for lang in ["en","ja"]:
    for i,row in enumerate(results["candidate-"+lang]):
        zh=results["base-zh"][i]
        assert row["bars"]==zh["bars"]
        assert re.findall(r"\d+(?:\.\d+)?%?",row["text"])==re.findall(r"\d+(?:\.\d+)?%?",zh["text"]),(i,row)
        forbidden=r"[\u3400-\u9fff]" if lang=="en" else r"預測|敵方|防禦|觸|招架|迴避|傷害|無視此|判定；|命中時）[，]|閃避|附魔|攻擊|突刺"
        assert not re.search(forbidden,row["text"]+row["skill"]),(lang,i,row)
print("PASS",len(cases)*3,"localized DOM cards per version")
