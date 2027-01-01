// Import from the external Playwright runner. Wait for the actual confirmation
// or reaction panel after selecting a target. No state injection or auto-click.
// await checkEngagement(page,{left:'friend',right:'enemy',path:'attack.png'});
// Repeat for enemy/friend, neutral/friend, unknown/friend and guard choices.
// Use both seats, zh/ja/en and 1440x900, 390x844, 844x390 and 320x568.
// For a missing file set fallback:[0] or [1]. For a hidden attacker also pass
// forbidden:[privateName,privateCharacterId] and verify no private network request.
import assert from 'node:assert/strict';
export async function checkEngagement(page,{left,right,path,fallback=[],forbidden=[]}){
  const panel=page.locator('#skillBar .engagement-threat');
  await panel.waitFor({state:'visible'});
  const result=await panel.evaluate(async el=>{
    await document.fonts.ready;
    await Promise.all([...el.querySelectorAll('img')].map(i=>i.decode().catch(()=>{})));
    await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
    const copy=el.querySelector('.engagement-copy'),rect=copy.getBoundingClientRect();
    const rings=[...el.querySelectorAll('.engagement-portrait')].map(r=>{
      const css=getComputedStyle(r),box=r.getBoundingClientRect(),image=r.querySelector('img');
      return {color:css.borderTopColor,width:parseFloat(css.borderTopWidth),
        size:box.width,square:Math.abs(box.width-box.height)<1&&css.borderRadius==='5px',
        left:box.left,right:box.right,inView:box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight,
        url:image?.getAttribute('src'),loaded:!!(image?.naturalWidth&&!image.hidden),
        fallback:!r.querySelector('span').hidden};
    });
    return {rings,names:copy.querySelector('strong').textContent,text:el.innerText,
      overflow:el.scrollWidth>el.clientWidth+1||copy.scrollWidth>copy.clientWidth+1,
      separated:rings[0].right<=rect.left&&rings[1].left>=rect.right};
  });
  if(path)await page.screenshot({path});
  assert.match(result.names,/\S.*→.*\S/);
  assert.ok(!result.overflow&&result.separated);
  assert.equal(result.rings.length,2);
  const colors={friend:'rgb(65, 155, 255)',enemy:'rgb(255, 80, 90)',
    neutral:'rgb(236, 183, 82)',unknown:'rgb(161, 173, 193)'};
  for(const [i,side] of [left,right].entries()){
    const r=result.rings[i],missing=side==='unknown'||fallback.includes(i);
    assert.equal(r.color,colors[side]);
    assert.ok(r.inView&&r.square&&r.width>=3&&r.size===36);
    assert.equal(r.loaded,!missing);assert.equal(r.fallback,missing);
    if(side==='unknown')assert.equal(r.url,undefined);
  }
  for(const token of forbidden)assert.ok(!JSON.stringify(result).includes(token));
  return result;
}
