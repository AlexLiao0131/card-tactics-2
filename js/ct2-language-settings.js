/* One locale preference, scoped independently of decks, campaign and room keys. */
(() => {
 'use strict';
 const key='ct2.playtest.language.v1';
 const pages={'zh-Hant':'index.zh.playtest.html',en:'index.en.playtest.html',ja:'index.ja.playtest.html'};
 const locale=Object.hasOwn(pages,document.documentElement.lang)?document.documentElement.lang:'zh-Hant';
 const current=new URL(location.href);
 const explicit=current.searchParams.get('lang');
 const valid=x=>Object.hasOwn(pages,x);
 const route=(next, explicitShare=false)=>{
  const u=new URL(location.href);
  u.pathname=u.pathname.replace(/(?:index(?:\.(?:zh|en|ja)\.playtest)?\.html)?$/,pages[next]);
  // Locale is the only query parameter this feature owns.
  if(explicitShare)u.searchParams.set('lang',next);else u.searchParams.delete('lang');
  return u.href;
 };
 let stored=null;try {stored=localStorage.getItem(key);}catch{}
 const desired=valid(explicit)?explicit:valid(stored)?stored:locale;
 if(desired!==locale){location.replace(route(desired,valid(explicit)));return;}
 function render(){
  const panel=document.querySelector('#settingsScreen .settings-panel');
  if(!panel||document.querySelector('#ct2Language'))return;
  const label=document.createElement('label'),caption=document.createElement('span'),select=document.createElement('select');
  caption.textContent=({en:'Language',ja:'言語','zh-Hant':'語言'})[locale];
  select.id='ct2Language';
  for(const [value,text] of [['zh-Hant','繁體中文（台灣）'],['en','English'],['ja','日本語']]){
    const o=document.createElement('option');o.value=value;o.textContent=text;select.append(o);
  }
  select.value=locale;label.append(caption,select);panel.append(label);
  select.addEventListener('change',()=>{
   const next=select.value;if(!valid(next)||next===locale)return;
   const battle=document.querySelector('#battleScreen');
   // The language menu is standalone; fail closed if a battle somehow still owns the view.
   if(battle&&battle.classList.contains('active')){
    select.value=locale;
    const msg=({en:'Finish or leave this battle before changing language.',ja:'対戦を終了してから言語を変更してください。','zh-Hant':'請先結束或離開目前戰鬥，再切換語言。'})[locale];
    let status=panel.querySelector('[data-ct2-locale-status]');
    if(!status){status=document.createElement('small');status.setAttribute('data-ct2-locale-status','');status.setAttribute('role','status');panel.append(status);}
    status.textContent=msg;return;
   }
   let persisted=false;try{localStorage.setItem(key,next);persisted=localStorage.getItem(key)===next;}catch{}
   location.assign(route(next,!persisted));
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render,{once:true});else render();
})();
