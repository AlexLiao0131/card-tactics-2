import {Journal,attach,readJSON,STORE,PRIOR,BASE,readSample} from './mobile-xl-soak.mjs';
import {bootLab,bootFacts,runLab,assertRelease,xl} from './mobile-xl-lab.mjs';
const $=id=>document.getElementById(id),frame=$('game'),status=$('status');let mode=null,j=null,obs=null,step=null,busy=false,win=null,ready=null,controller=null,loadedDocument=null,generation=0,pollTimer=null;
const BOOT_STORE=STORE+':boot',BOOT_PRIOR=BOOT_STORE+':prior';let bootLog=null;
$('release').value=BASE;
function bootStage(stage,facts={}){if(!bootLog)return;bootLog.stages.push({stage,at:new Date().toISOString(),...facts});if(bootLog.stages.length>16)bootLog.stages.shift();bootLog.status=stage;try{localStorage.setItem(BOOT_STORE,JSON.stringify(bootLog))}catch{}}
function show(s){status.textContent=`${mode}｜${s.tiles} 格｜Round ${s.round}｜環境步 ${step??'—'}｜${s.phase??'—'}｜${s.weather??'—'}｜FPS ${s.fps===null?'—':Math.round(s.fps)}｜Mesh ${s.meshes??'—'}｜骨架 ${s.skeletons??'—'}｜Draw ${s.drawCallsPerFrame??'—'}｜最後提交距今 ${s.drawAgeMs===null?'—':Math.round(s.drawAgeMs)} ms｜GL ${s.contextLost===true?'LOST':'未觀察到 loss'}${j?.writeError?'｜儲存失敗':''}`}
function resetControls(){for(const id of ['load','mode','release'])$(id).disabled=false;for(const id of ['start','stop','lab','markBtn'])$(id).disabled=true;busy=false;ready=null}
function finish(reason){if(!j&&bootLog)bootStage(reason);clearInterval(pollTimer);pollTimer=null;controller?.abort();obs?.stop();if(j?.data.status==='ACTIVE')j.stop(reason);resetControls()}
// Listener is registered before any navigation; every run receives a new document.
// Ignore the initial about:blank event and stale load events.
async function tryDocument(){
 if(!mode||!controller||controller.signal.aborted)return;
 let d;try{d=frame.contentDocument;if(!d)return}catch{if(loadedDocument)finish('FRAME_NAVIGATION_UNCONFIRMED');return}
 if(loadedDocument&&loadedDocument!==d){j?.event('FRAME_NAVIGATION',{},true);finish('FRAME_NAVIGATION_UNCONFIRMED');status.textContent='正式內嵌頁重新載入，已停止；請先匯出。';return}
 if(loadedDocument===d)return;
 let url;try{url=new URL(d.URL)}catch{return}
 if(!url.pathname.endsWith('/index.html')||url.searchParams.get('xlSoak')!==String(generation)||!d.getElementById('bootScreen'))return;
 clearInterval(pollTimer);pollTimer=null;loadedDocument=d;win=frame.contentWindow;
 if(mode!=='lab'){$('start').disabled=false;status.textContent='請在正式頁進入 XL 戰鬥，開啟診斷，再按開始記錄。';return}
 const token=generation;busy=true;
 try{ready=await bootLab(win,{expected:$('release').value.trim(),options:{signal:controller.signal},onStage:stage=>{const facts=bootFacts(win);const {bootStatus,...flags}=facts;bootStage(stage,flags);status.textContent=`Lab 啟動：${stage}｜${JSON.stringify(facts)}`}});if(token!==generation||controller.signal.aborted)return;$('start').disabled=false;status.textContent=`XL 已完成繪製｜Seed ${ready.seed}｜環境步 0｜按開始記錄`}
 catch(e){if(token===generation&&!controller.signal.aborted){finish('BOOT_ABORT');status.textContent=`啟動失敗｜${e.message}`}}
 finally{if(token===generation)busy=false}
}
frame.addEventListener('load',()=>{void tryDocument()});
$('load').onclick=()=>{if(busy||j?.data.status==='ACTIVE')return;const expected=$('release').value.trim();if(!/^[0-9a-f]{40}$/.test(expected)){status.textContent='請輸入核對過的完整 commit SHA';return}generation++;mode=$('mode').value;if(mode==='lab'){try{const old=readJSON(localStorage,BOOT_STORE);if(old)localStorage.setItem(BOOT_PRIOR,JSON.stringify(old))}catch{}bootLog={schema:1,expectedRelease:expected,mode,stages:[]};bootStage('NAVIGATE_INDEX')}else bootLog=null;controller?.abort();controller=new AbortController();loadedDocument=null;ready=null;j=null;obs=null;step=null;win=null;$('load').disabled=true;$('mode').disabled=true;$('release').disabled=true;$('stop').disabled=false;$('start').disabled=true;status.textContent='載入正式 index.html（單層 iframe）';const deadline=performance.now()+120000;pollTimer=setInterval(()=>{if(performance.now()>deadline){finish('DOCUMENT_TIMEOUT');status.textContent='正式 index 文件載入逾時（尚未開始 Runtime）';return}void tryDocument()},100);frame.src='./index.html?xlSoak='+generation;};
$('start').onclick=()=>{try{const s=readSample(win);if(!s||!xl(win.CardTacticsRenderer.lastState.map))throw Error('尚未進入可讀取的 XL 32×22 戰鬥');const expected=$('release').value.trim();assertRelease(win,expected);if(mode==='lab'&&(!ready||win.CardTacticsRuntime.debug.state().environmentSteps!==0))throw Error('固定 Seed Lab 未就緒');j=new Journal({storage:localStorage,mode,expectedRelease:expected});step=mode==='lab'?0:null;obs=attach(win,j,{environmentStep:()=>step,onSample:show});if(ready)j.event('LAB_READY',{seed:ready.seed,revision:ready.revision,bootStages:bootLog?.stages??[]},true);$('start').disabled=true;$('stop').disabled=false;$('markBtn').disabled=false;$('lab').disabled=mode!=='lab';}catch(e){status.textContent=String(e)}};
$('stop').onclick=()=>{finish('OPERATOR_STOP');status.textContent='已停止；可匯出本機紀錄。'};
$('markBtn').onclick=()=>j?.mark($('mark').value);
function download(data,name){if(!data){status.textContent='沒有紀錄';return}const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
$('download').onclick=()=>download(j?.report()??bootLog??readJSON(localStorage,STORE)??readJSON(localStorage,BOOT_STORE),'CT2-XL-soak-local.json');$('prior').onclick=()=>download(readJSON(localStorage,PRIOR)??readJSON(localStorage,BOOT_PRIOR),'CT2-XL-prior-local.json');
$('lab').onclick=async()=>{if(busy||mode!=='lab'||!j||!ready)return;busy=true;$('lab').disabled=true;const token=generation,run=j,runWin=win,runController=controller,signal=controller.signal;const loss=()=>{runController.abort();run.event('LAB_CONTEXT_LOSS_ABORT',{},true)};runWin.document.addEventListener('webglcontextlost',loss,true);try{const summary=await runLab(runWin,ready,{expected:run.data.expectedRelease,options:{signal},onStep:n=>{step=n},take:()=>obs?.take(),onEvent:(k,d,f)=>run.event(k,d,f)});if(signal.aborted||token!==generation)return;run.event('LAB_30_ENVIRONMENT_STEPS_COMPLETE',summary,true);finish('LAB_COMPLETE');status.textContent=`完成 ${summary.completed} 個正式環境步｜實際戰鬥 Round ${summary.gameRound}｜生成 ${summary.debugSpawned}｜預覽 ${summary.observedPreviewOpenClose}｜非完整戰鬥`;}
catch(e){if(token===generation&&run.data.status==='ACTIVE'){run.event('LAB_ABORT',{message:String(e)},true);finish('LAB_ABORT');status.textContent=`Lab 中止：${e.message}`}}finally{runWin.document?.removeEventListener('webglcontextlost',loss,true);if(token===generation)busy=false}};
