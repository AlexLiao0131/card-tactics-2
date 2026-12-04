/* V18 integrated V17 loader + source-mesh costume refit, based on V15. No regenerated body geometry.
 * Source metadata checked against Git blob SHA. No production engine changes. */
const SOURCE_COMMIT='008afecd53a8ca0e267ac9cb7122a48b84dfae26';
const BASES=[`https://raw.githubusercontent.com/marginsystems/the-lost-storm/${SOURCE_COMMIT}/public/models/`,`https://cdn.jsdelivr.net/gh/marginsystems/the-lost-storm@${SOURCE_COMMIT}/public/models/`];
const FILES={head:['characters/woman.glb','eeab0d9c5687d33438ff32807d7c5f830bd636e1'],outfit:['wear/woman/ranger.glb','f744776fe020bd8794efba74e18609ce57eb9a72'],hair:['wear/woman/hair.glb','68d6e15651c8ee15932f10d6bc0605e7199566d8'],motion:['animations/humanoid.glb','df5899e6b28f427b3f08968ba33e68ef7a568f62']};
const EXTRA={blouse:{path:'wear/woman/peasant.glb',sha:'7292b4ccfb5aefdd0c4ea65b9ec7e620bdb81867',bases:BASES},braid:{path:'output/hair_braid01.glb',sha:'e793d1dc8317e161434e140ef51f68ea1a42f175',bases:['https://raw.githubusercontent.com/kblood/CharacterCreator/852e48f316b90a0937234886630e4fb4cdfd1f78/','https://cdn.jsdelivr.net/gh/kblood/CharacterCreator@852e48f316b90a0937234886630e4fb4cdfd1f78/']}};
const I=[0,0,0,1],Z=[0,0,0],add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),unit=a=>scale(a,1/Math.max(1e-12,Math.hypot(...a))),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]],inv=q=>[-q[0],-q[1],-q[2],q[3]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
function align(a,b){a=unit(a);b=unit(b);const d=dot(a,b);if(d<-.999999)return [...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0];return unit([...cross(a,b),1+d]);}
function slerp(a,b,t){let d=dot(a,b);if(d<0){b=scale(b,-1);d=-d;}if(d>.9995)return unit(a.map((x,i)=>x+(b[i]-x)*t));const w=Math.acos(Math.max(-1,Math.min(1,d))),s=Math.sin(w);return a.map((x,i)=>(Math.sin((1-t)*w)*x+Math.sin(t*w)*b[i])/s);}
export function parseGLB(buf){const d=new DataView(buf);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==buf.byteLength)throw Error('GLB header invalid');const len=d.getUint32(12,true);return {j:JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len))),buf,bin:28+len};}
async function asset(key){
 const entry=EXTRA[key]||{path:FILES[key][0],sha:FILES[key][1],bases:BASES},errors=[];
 // A self-hosted identical asset is supported; otherwise use the two pinned mirrors.
 // Integrity checks remain identical for local and remote sources.
 const urls=[new URL('./reference-assets/'+key+'.glb',import.meta.url).href,...entry.bases.map(base=>base+entry.path)];
 for(const url of urls){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),22000);try{
  const response=await fetch(url,{cache:'default',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);
  const buf=await response.arrayBuffer();const head=new TextEncoder().encode('blob '+buf.byteLength+'\0'),bytes=new Uint8Array(head.length+buf.byteLength);bytes.set(head);bytes.set(new Uint8Array(buf),head.length);
  if(!globalThis.crypto?.subtle)throw Error('瀏覽器無法驗證資產 SHA-1（需要 HTTPS）');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',bytes)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==entry.sha)throw Error('資產 SHA-1 不符：'+hash);return parseGLB(buf);
 }catch(e){errors.push(new URL(url).hostname+': '+e.message);}finally{clearTimeout(timer);}}
 throw Error('資產載入失敗 '+key+' / '+entry.path+'｜'+errors.join('；'));
}
function rest(j){return j.nodes.map(n=>({p:n.translation||Z,q:n.rotation||I}));}
function hierarchy(j){const parents=j.nodes.map(()=>-1),order=[];function visit(i){order.push(i);for(const c of j.nodes[i].children||[]){parents[c]=i;visit(c);}}for(const i of j.scenes[j.scene||0].nodes)visit(i);return {parents,order};}
function fk(loc,h){const w=[];for(const i of h.order){const p=h.parents[i],l=loc[i];w[i]=p<0?l:{p:add(w[p].p,rot(w[p].q,l.p)),q:unit(mul(w[p].q,l.q))};}return w;}
function accessor(g,i){const a=g.j.accessors[i],v=g.j.bufferViews[a.bufferView],n={SCALAR:1,VEC3:3,VEC4:4}[a.type];if(!n||a.componentType!==5126||v.extensions?.EXT_meshopt_compression)throw Error('Unsupported raw animation accessor');const d=new DataView(g.buf),off=g.bin+(v.byteOffset||0)+(a.byteOffset||0);return Array.from({length:a.count},(_,k)=>Array.from({length:n},(_,l)=>d.getFloat32(off+k*(v.byteStride||n*4)+l*4,true)));}
function readClip(g,name){const a=g.j.animations.find(x=>x.name===name);if(!a)throw Error('Missing clip '+name);const tracks=a.channels.filter(x=>['rotation','translation'].includes(x.target.path)).map(c=>{const s=a.samplers[c.sampler];return {i:c.target.node,q:c.target.path==='rotation',t:accessor(g,s.input).flat(),v:accessor(g,s.output)};});return {duration:Math.max(...tracks.map(t=>t.t.at(-1))),tracks};}
function srcName(n){if(n==='pelvis')return 'DEF-hips';if(n==='Head')return 'DEF-head';if(n==='neck_01')return 'DEF-neck';if(/^spine_0[123]$/.test(n))return 'DEF-spine.00'+n.at(-1);const m=n.match(/^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_([lr])$/);if(m)return 'DEF-'+({clavicle:'shoulder',upperarm:'upper_arm',lowerarm:'forearm',hand:'hand',thigh:'thigh',calf:'shin',foot:'foot',ball:'toe'}[m[1]])+'.'+m[2].toUpperCase();const f=n.match(/^(index|middle|ring|pinky|thumb)_0([123])_([lr])$/);if(f)return 'DEF-'+(f[1]==='thumb'?'':'f_')+f[1]+'.0'+f[2]+'.'+f[3].toUpperCase();return null;}
const opposite=n=>n.endsWith('.L')?n.slice(0,-2)+'.R':n.endsWith('.R')?n.slice(0,-2)+'.L':n;
export function retarget(source,target){const sj=source.j,tj=target.j,sh=hierarchy(sj),th=hierarchy(tj),sl=rest(sj),tl=rest(tj),sw=fk(sl,sh),tw=fk(tl,th),sn=new Map(sj.nodes.map((n,i)=>[n.name,i])),tn=new Map(tj.skins[0].joints.map(i=>[tj.nodes[i].name,i]));const ids=tj.skins[0].joints, mapping=new Map();for(const i of ids){const n=srcName(tj.nodes[i].name);if(n&&sn.has(n))mapping.set(i,sn.get(n));}if(mapping.size<50)throw Error('映射不足 '+mapping.size);const sm=new Set(mapping.values()),tm=new Set(mapping.keys());function direction(j,w,i,set){const c=(j.nodes[i].children||[]).filter(k=>set.has(k));return c.length===1?sub(w[c[0]].p,w[i].p):null;}
 const correction=new Map();for(const [ti,si] of mapping){const a=direction(tj,tw,ti,tm),b=direction(sj,sw,si,sm),q=a&&b?align(a,b):I;correction.set(ti,mul(mul(inv(sw[si].q),q),tw[ti].q));}
 const hip=tn.get('pelvis'),srcHip=sn.get('DEF-hips'),height=tw[hip].p[1]/sw[srcHip].p[1];const clips={Idle:readClip(source,'Idle_Loop'),Walk:readClip(source,'Jog_Fwd_Loop'),Slash:readClip(source,'Sword_Attack')};
 function sample(name,t){const c=clips[name]||clips.Idle;t=name==='Slash'?Math.max(0,Math.min(c.duration,t)):((t%c.duration)+c.duration)%c.duration;const local=sl.map(l=>({...l}));for(const tr of c.tracks){let i=0;while(i<tr.t.length-2&&tr.t[i+1]<t)i++;const f=Math.max(0,Math.min(1,(t-tr.t[i])/(tr.t[i+1]-tr.t[i]||1))),a=tr.v[i],b=tr.v[Math.min(i+1,tr.v.length-1)];local[tr.i][tr.q?'q':'p']=tr.q?slerp(a,b,f):a.map((x,k)=>x+(b[k]-x)*f);}
 const w=fk(local,sh),out=tl.map(l=>({...l})),world=[];const mirror=name==='Slash';for(const i of th.order){const p=th.parents[i],parent=p<0?{p:Z,q:I}:world[p],si=mapping.get(i);let l=out[i];if(si!==undefined){let q=w[si].q;if(mirror){const oi=sn.get(opposite(sj.nodes[si].name));const k=oi??si,delta=mul(w[k].q,inv(sw[k].q));q=mul([delta[0],-delta[1],-delta[2],delta[3]],sw[si].q);}const g=unit(mul(q,correction.get(i)));l.q=unit(mul(inv(parent.q),g));if(i===hip){let d=sub(w[srcHip].p,sw[srcHip].p);if(mirror)d=[-d[0],d[1],d[2]];l.p=rot(inv(parent.q),sub(add(tw[i].p,scale(d,height)),parent.p));}}world[i]={q:unit(mul(parent.q,l.q)),p:add(parent.p,rot(parent.q,l.p))};}return {out,world};}
 return {clips,sample,tw,tn,ids,mapped:mapping.size};}
async function importModel(B,scene,g,root){const url=URL.createObjectURL(new Blob([g.buf],{type:'model/gltf-binary'}));try{const r=await B.SceneLoader.ImportMeshAsync('', '', url,scene,undefined,'.glb');for(const a of r.animationGroups||[])a.stop();const imported=[...r.meshes,...r.transformNodes];for(const n of imported)if(!n.parent)n.parent=root;const map=new Map();for(const n of imported)if(!n.getTotalVertices||n.getTotalVertices()===0)map.set(n.name,n);for(const s of r.skeletons)for(const b of s.bones){const n=b.getTransformNode?.();if(n)map.set(b.name,n);}return {r,map};}finally{URL.revokeObjectURL(url);}}
// V16: recolor the embedded SOURCE UV atlas, not the model geometry.
// Keep the original normal/roughness/metallic maps and all skin weights.
const clamp=(x,a=0,b=255)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
function recolorPixel(r,g,b,kind,x,y){
 const l=.2126*r+.7152*g+.0722*b;
 if(kind==='eye'){
  // The inspected T_Eye_Brown atlas has a single central iris (r≈.108).
  const rad=Math.hypot(x-.5,y-.5),chroma=r-b;
  const mask=(1-smooth(.097,.112,rad))*smooth(7,26,chroma)*smooth(17,39,l);
  const blue=[l*.63+5,l*.99+11,l*1.43+18];
  return [mix(r,blue[0],mask),mix(g,blue[1],mask),mix(b,blue[2],mask)];
 }
 if(kind==='hair')return [l*.60+9,l*.37+5,l*.24+4];
 if(kind==='skin'){
  // Keep lipstick, highlights and texture detail; shift the warm skin atlas
  // toward the reference's warmer ivory, leaving very dark pixels alone.
  const m=smooth(60,112,l)*smooth(8,24,r-b);
  return [mix(r,r+(255-r)*.30,m),mix(g,g+(255-g)*.35,m),mix(b,b+(255-b)*.38,m)];
 }
 // Observed Ranger atlas: saturated green cloth, warm brown leather,
 // pale desaturated metal. The green cloth is remapped separately per mesh.
 const green=smooth(3,14,g-r)*smooth(4,18,g-b);
 const value=clamp(l/120,0,1.6);
 let target;
 if(kind==='linen'){
  // Preserve dark seams, but lift mid-tone green fabric to warm ivory.
  const f=Math.pow(clamp(l/115,0,1.45),.64);
  target=[40+179*f,35+166*f,29+146*f];
 }else if(kind==='pants')target=[16+49*value,15+46*value,18+48*value];
 else target=[24+87*value,17+56*value,14+40*value];
 const metal=smooth(90,150,l)*(1-smooth(12,35,Math.max(r,g,b)-Math.min(r,g,b)));
 const leather=[r*.82,g*.75,b*.72];
 return [mix(mix(leather[0],l*1.12,metal*.42),target[0],green),mix(mix(leather[1],l*.96,metal*.42),target[1],green),mix(mix(leather[2],l*.70,metal*.42),target[2],green)];
}
function embeddedImage(g,material){
 const m=g.j.materials.find(m=>m.name===material),t=g.j.textures[m?.pbrMetallicRoughness?.baseColorTexture?.index];
 const im=g.j.images[t?.extensions?.EXT_texture_webp?.source??t?.source],view=g.j.bufferViews[im?.bufferView];
 if(!im||!view||view.buffer!==0)throw Error('缺少內嵌 UV 材質：'+material);
 return new Blob([new Uint8Array(g.buf,g.bin+(view.byteOffset||0),view.byteLength)],{type:im.mimeType});
}
async function decodeImage(blob){
 if(typeof createImageBitmap==='function'){try{return await createImageBitmap(blob);}catch{}}
 const url=URL.createObjectURL(blob);try{return await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('UV 圖片解碼失敗'));i.src=url;});}finally{URL.revokeObjectURL(url);}
}
async function paletteTexture(B,scene,g,source,kind,original,palette=recolorPixel){
 const im=await decodeImage(embeddedImage(g,source)),canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);im.close?.();const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),d=pixels.data;
 for(let i=0;i<d.length;i+=4){const k=i/4,x=(k%canvas.width+.5)/canvas.width,y=(Math.floor(k/canvas.width)+.5)/canvas.height;const p=palette(d[i],d[i+1],d[i+2],kind,x,y);d[i]=clamp(p[0]);d[i+1]=clamp(p[1]);d[i+2]=clamp(p[2]);}
 ctx.putImageData(pixels,0,0);
 const tex=new B.DynamicTexture('Livia-V16-'+source+'-'+kind,canvas,scene,true,B.Texture.TRILINEAR_SAMPLINGMODE);
 // glTF UV origin matches the original non-inverted source texture.
 tex.update(false);tex.gammaSpace=original.gammaSpace;tex.hasAlpha=original.hasAlpha;
 for(const k of ['wrapU','wrapV','coordinatesIndex','coordinatesMode','uOffset','vOffset','uScale','vScale','uAng','vAng','wAng','uRotationCenter','vRotationCenter','wRotationCenter','level'])if(original[k]!==undefined)tex[k]=original[k];
 return tex;
}
function meshPart(m,g){for(let n=m;n;n=n.parent){const name=g.j.meshes.find(p=>n.name===p.name||n.name.startsWith(p.name+'_primitive'));if(name)return name.name;}return null;}
async function customizeAppearance(B,scene,sets,assets){
 const cache=new Map(),changes=[],warnings=[];
 for(let i=0;i<sets.length;i++){const set=sets[i],g=assets[i];for(const m of set.r.meshes){if(!m.isEnabled()||!m.getTotalVertices?.()||!m.material?.albedoTexture)continue;
 const part=meshPart(m,g);if(!part)continue;
 const old=m.material,source=g.j.materials.find(x=>old.name===x.name||old.name.startsWith(x.name+'_'))?.name;
 if(!source){warnings.push('未辨識材質 '+old.name+' / '+part);continue;}
 let kind;
 if(source==='skin')kind='skin';else if(source==='MI_Eyes')kind='eye';else if(source.startsWith('MI_Hair'))kind='hair';
 else if(source==='MI_Ranger')kind=['Ranger_Arms','Ranger_Body'].includes(part)?'linen':part==='Ranger_Legs'?'pants':'leather';
 if(!kind)continue;
 const key=i+'|'+old.uniqueId+'|'+kind;
 try{if(!cache.has(key)){const mat=old.clone('Livia-V16-'+part+'-'+kind);try{mat.albedoTexture=await paletteTexture(B,scene,g,source,kind,old.albedoTexture);mat.albedoColor=new B.Color3(1,1,1);cache.set(key,mat);}catch(e){mat.dispose(false,false);throw e;}}m.material=cache.get(key);changes.push(part+':'+kind);}catch(e){warnings.push(part+': '+e.message);}
 }}
 if(!changes.length)warnings.push('沒有材質成功更新');return {changes,warnings};
}

async function accessories(B,scene,root,head,rig,custom,design=false){const [a,b]=await Promise.all([fetch(new URL('./native-assets/model.json',import.meta.url)),fetch(new URL('./native-assets/model.bin',import.meta.url))]);if(!a.ok||!b.ok)throw Error('V12 配件資料不存在');const data=await a.json(),bin=await b.arrayBuffer(),read=v=>v.type==='u32'?new Uint32Array(bin,v.offset,v.length):new Float32Array(bin,v.offset,v.length),old=[];for(let i=0;i<data.joints.length;i++){const j=data.joints[i];old[i]=j.parent<0?j.rest:add(old[j.parent],j.rest);}
 const name='hand_l',hand=rig.tn.get(name),chest=rig.tn.get('spine_03'),hw=rig.tw[hand],cw=rig.tw[chest],hip=rig.tn.get('pelvis'),pw=rig.tw[hip],anchor=head.map.get(name),chestAnchor=head.map.get('spine_03'),hipAnchor=head.map.get('pelvis');if(!anchor||!chestAnchor)throw Error('模型武器掛點缺失');const finger=rig.tw[rig.tn.get('middle_01_l')].p,idx=rig.tw[rig.tn.get('index_01_l')].p,pinky=rig.tw[rig.tn.get('pinky_01_l')].p,y=scale(unit(sub(finger,hw.p)),-1),z0=sub(idx,pinky),z=unit(sub(z0,scale(y,dot(y,z0)))),x=unit(cross(y,z));const mapGrip=v=>add(add(scale(x,v[0]),scale(y,v[1])),scale(z,v[2]));const mats=new Map(),meshes=[];
 for(const p of data.parts){const drawn=p.group==='ranger_sword'&&p.mode===2,bow=p.group==='ranger_bow',cloak=!design&&p.group==='ranger_cloak',quiver=p.group==='ranger_quiver';const scabbard=custom&&p.group==='ranger_sword'&&p.mode!==2,sheathed=scabbard&&p.mode===1;
 const braid=custom&&!design&&p.group==='base'&&['hair','hairlight','hairdark'].includes(data.materials[p.material]?.name);
 if(!(drawn||bow||cloak||quiver||scabbard||braid))continue;
 const held=drawn||bow,anchorNode=held?anchor:scabbard?hipAnchor:chestAnchor,w=held?hw:scabbard?pw:cw,oldOrigin=held?old[9]:scabbard?old[0]:old[2],v=read(p.position).slice(),n=read(p.normal).slice();let ind=read(p.indices).slice();
 if(braid){const joints=read(p.joints),weights=read(p.weights),keep=i=>{let sum=0;for(let k=0;k<4;k++)if(joints[i*4+k]===2)sum+=weights[i*4+k];return sum>.99;};const selected=[];for(let k=0;k<ind.length;k+=3)if(keep(ind[k])&&keep(ind[k+1])&&keep(ind[k+2]))selected.push(ind[k],ind[k+1],ind[k+2]);if(!selected.length)continue;ind=new Uint32Array(selected);}
for(let k=0;k<v.length;k+=3){let vv=Array.from(v.slice(k,k+3)),nn=Array.from(n.slice(k,k+3));if(drawn){vv[0]*=-1;nn[0]*=-1;}const d=sub(vv,oldOrigin);let local,norm;if(held){local=rot(inv(w.q),mapGrip(d));norm=rot(inv(w.q),mapGrip(nn));}else{let offset=[0,0,-.075];if(scabbard)offset=[-.035,0,0];if(braid){const desiredTop=rig.tw[rig.tn.get('Head')].p[1]-.035;offset=[.01,desiredTop-(cw.p[1]+1.58038-old[2][1]),mix(.025,.085,clamp((1.58038-vv[1])/.40,0,1))];}if(custom&&cloak)offset=[0,.025,-.095];local=rot(inv(w.q),add(d,offset));norm=rot(inv(w.q),nn);}v.set(local,k);n.set(norm,k);}if(drawn)for(let i=0;i<ind.length;i+=3){const t=ind[i+1];ind[i+1]=ind[i+2];ind[i+2]=t;}
  const mesh=new B.Mesh('Livia-'+(braid?'braid':p.group)+'-'+p.mode,scene),vd=new B.VertexData();vd.positions=v;vd.normals=n;vd.uvs=read(p.uv);vd.indices=ind;vd.applyToMesh(mesh);mesh.parent=anchorNode;mesh.isPickable=false;const m=data.materials[p.material];if(!mats.has(p.material)){const mat=new B.StandardMaterial('V15-accessory-'+m.name,scene);mat.diffuseTexture=new B.Texture(new URL('./native-assets/'+m.texture,import.meta.url).href,scene);mat.backFaceCulling=false;mat.specularColor=new B.Color3(.12,.12,.12);mats.set(p.material,mat);}mesh.material=mats.get(p.material);meshes.push({mesh,drawn,bow,cloak,sheathed,braid});}
 return meshes;}
// V18: Fit existing licensed meshes to the design. Never regenerate the body or motion.
// Clothing and cape fitting values are appearance parameters, not gameplay values.
function designPixel(r,g,b,kind,x,y){
 const l=.2126*r+.7152*g+.0722*b;
 if(kind==='eye'||kind==='skin')return recolorPixel(r,g,b,kind,x,y);
 if(kind==='hair'){const a=.28+.72*Math.sqrt(l/255);return [145*a,91*a,55*a];}
 const s=clamp(l/170,0,1.5),metal=smooth(100,153,l)*(1-smooth(13,42,Math.max(r,g,b)-Math.min(r,g,b)));
 if(kind==='ivory'){
  const a=.43+.57*Math.pow(s,.52);return [238*a,228*a,211*a];
 }
 if(kind==='graphite'){
  const a=.30+1.06*Math.sqrt(s);return [65*a,60*a,59*a];
 }
 const a=.32+1.05*Math.sqrt(s),leather=[98*a,67*a,47*a];
 const steel=[l*.94,l*.91,l*.84];
 return leather.map((c,i)=>mix(c,steel[i],metal*.92));
}
function verticesOf(B,m){const p=m.getVerticesData(B.VertexBuffer.PositionKind),idx=m.getIndices();if(!p?.length||!idx?.length)throw Error('缺少網格頂點／索引 '+m.name);return {p:Float32Array.from(p),idx:Uint32Array.from(idx)};}
function partMeshes(set,g,part){return set.r.meshes.filter(m=>m.getTotalVertices?.()>0&&meshPart(m,g)===part);}
function setGeometry(B,m,p,idx,updateNormals=false){
 if(!p.every(Number.isFinite)||!idx.length||idx.some(i=>i>=p.length/3))throw Error('網格不合法 '+m.name);
 const oldNormals=updateNormals?m.getVerticesData(B.VertexBuffer.NormalKind):null;
 m.makeGeometryUnique?.();m.setVerticesData(B.VertexBuffer.PositionKind,p,false);m.setIndices(idx,null,false);
 if(updateNormals){const n=new Float32Array(p.length);B.VertexData.ComputeNormals(p,idx,n);if(oldNormals){let d=0;for(let i=0;i<n.length;i++)d+=n[i]*oldNormals[i];if(d<0)for(let i=0;i<n.length;i++)n[i]*=-1;}m.setVerticesData(B.VertexBuffer.NormalKind,n,false);}
 m.refreshBoundingInfo?.();
}
// Intersect the actual source triangles with a waist plane. New seam vertices
// interpolate the source UVs, normals and normalized skin influences; no new
// garment surface is invented. The two existing garments overlap at the waist.
function trimAtWaist(B,m,y,above){
 const {p,idx}=verticesOf(B,m),vc=p.length/3,kinds=m.getVerticesDataKinds(),attrs=new Map();
 for(const kind of kinds){const a=m.getVerticesData(kind);if(!a)continue;const size=a.length/vc;if(!Number.isInteger(size)||size<1||size>4)throw Error('裁剪屬性格式不符 '+kind);attrs.set(kind,{size,values:Array.from(a)});}
 const posKind=B.VertexBuffer.PositionKind,ik=B.VertexBuffer.MatricesIndicesKind,wk=B.VertexBuffer.MatricesWeightsKind,ik2=B.VertexBuffer.MatricesIndicesExtraKind,wk2=B.VertexBuffer.MatricesWeightsExtraKind;
 if(!attrs.has(posKind)||!attrs.has(ik)||!attrs.has(wk))throw Error('服裝沒有可裁剪的蒙皮 '+m.name);
 const skinPairs=[[ik,wk],...(attrs.has(ik2)&&attrs.has(wk2)?[[ik2,wk2]]:[])],skinKinds=new Set(skinPairs.flat());
 const kept=[],edgeMap=new Map(),inside=i=>above?p[i*3+1]>=y:p[i*3+1]<=y;
 function intersection(a,b){const key=a<b?a+':'+b:b+':'+a;if(edgeMap.has(key))return edgeMap.get(key);const t=clamp((y-p[a*3+1])/(p[b*3+1]-p[a*3+1]),0,1);if(t<1e-7)return a;if(t>1-1e-7)return b;
  const i=attrs.get(posKind).values.length/3;
  for(const [kind,attr] of attrs){if(skinKinds.has(kind))continue;const q=Array.from({length:attr.size},(_,k)=>mix(attr.values[a*attr.size+k],attr.values[b*attr.size+k],t));if(kind===posKind)q[1]=y;
   if(kind===B.VertexBuffer.NormalKind||kind===B.VertexBuffer.TangentKind){const n=unit(q.slice(0,3));q.splice(0,3,...n);if(q.length===4)q[3]=q[3]<0?-1:1;}attr.values.push(...q);}
  const joints=new Map();for(const [vertex,factor] of [[a,1-t],[b,t]])for(const [ji,wi] of skinPairs){const j=attrs.get(ji),w=attrs.get(wi);for(let k=0;k<w.size;k++){const id=j.values[vertex*j.size+k],weight=w.values[vertex*w.size+k]*factor;if(weight>0)joints.set(id,(joints.get(id)||0)+weight);}}
  const cap=skinPairs.reduce((n,[ji])=>n+attrs.get(ji).size,0),sorted=[...joints].sort((a,b)=>b[1]-a[1]).slice(0,cap),total=sorted.reduce((n,x)=>n+x[1],0);if(total<1e-8)throw Error('服裝接縫蒙皮權重為零');while(sorted.length<cap)sorted.push([0,0]);let cursor=0;for(const [ji,wi] of skinPairs){const j=attrs.get(ji),w=attrs.get(wi);for(let k=0;k<j.size;k++){const x=sorted[cursor++];j.values.push(x[0]);w.values.push(x[1]/total);}}
  edgeMap.set(key,i);return i;
 }
 for(let k=0;k<idx.length;k+=3){const tri=[idx[k],idx[k+1],idx[k+2]],poly=[];for(let z=0;z<3;z++){const a=tri[z],b=tri[(z+1)%3],ia=inside(a),ib=inside(b);if(ia)poly.push(a);if(ia!==ib)poly.push(intersection(a,b));}const q=poly.filter((v,i)=>i===0||v!==poly[i-1]);if(q.length>1&&q[0]===q.at(-1))q.pop();for(let i=1;i+1<q.length;i++){const t=[q[0],q[i],q[i+1]];if(new Set(t).size===3)kept.push(...t);}}
 if(!kept.length||!edgeMap.size)throw Error('腰部裁剪未產生預期接縫 '+m.name);
 const count=attrs.get(posKind).values.length/3;if(kept.some(i=>i>=count))throw Error('腰部裁剪索引錯誤');
 m.makeGeometryUnique?.();for(const [kind,a] of attrs){if(a.values.length!==count*a.size||!a.values.every(Number.isFinite))throw Error('腰部接縫屬性長度錯誤 '+kind);m.setVerticesData(kind,Float32Array.from(a.values),false,a.size);}m.setIndices(count<65536?Uint16Array.from(kept):Uint32Array.from(kept),null,false);m.refreshBoundingInfo?.();return {triangles:kept.length/3,seamVertices:edgeMap.size};
}
const worldJoint=(rig,name)=>{const i=rig.tn.get(name),w=rig.tw[i];if(!w)throw Error('缺少目標關節 '+name);return w;};
function puffSleeves(B,m,rig){const {p,idx}=verticesOf(B,m);const axes={l:[worldJoint(rig,'upperarm_l').p,worldJoint(rig,'lowerarm_l').p,worldJoint(rig,'hand_l').p],r:[worldJoint(rig,'upperarm_r').p,worldJoint(rig,'lowerarm_r').p,worldJoint(rig,'hand_r').p]};let count=0;
 for(let i=0;i<p.length;i+=3){const v=Array.from(p.slice(i,i+3)),[shoulder,elbow,wrist]=axes[v[0]>=0?'l':'r'];const a=sub(elbow,shoulder),b=sub(wrist,elbow),u=dot(sub(v,shoulder),a)/dot(a,a);let center,bulge;
  if(u>=0&&u<=1){center=add(shoulder,scale(a,u));bulge=.50*Math.pow(Math.sin(Math.PI*u),.65)+.18*smooth(.35,.85,u);}
  else if(u>1){const t=dot(sub(v,elbow),b)/dot(b,b);if(t<0||t>.48)continue;center=add(elbow,scale(b,t));bulge=.18*(1-smooth(.12,.48,t));}else continue;
  const q=add(center,scale(sub(v,center),1+bulge));p.set(q,i);if(bulge>0)count++;
 }
 if(count<10)throw Error('未定位到襯衣袖子 '+m.name);setGeometry(B,m,p,idx,true);return count;
}
function slantBelt(B,m,rig){const {p,idx}=verticesOf(B,m);const width=Math.max(...Array.from({length:p.length/3},(_,i)=>Math.abs(p[i*3])));if(width<.01)return;for(let i=0;i<p.length;i+=3)p[i+1]+=.033*(p[i]/width);setGeometry(B,m,p,idx,true);}
async function recolorPart(B,scene,g,m,kind,cache){const old=m.material;if(!old?.albedoTexture)throw Error('缺少材質 '+m.name);const source=g.j.materials.find(x=>old.name===x.name||old.name.startsWith(x.name+'_'))?.name;if(!source)throw Error('未識別來源材質 '+m.name+' / '+old.name);const key=g.j.asset.generator+'|'+source+'|'+old.uniqueId+'|'+kind;
 if(!cache.has(key)){const mat=old.clone('Livia-V18-'+source+'-'+kind);try{mat.albedoTexture=await paletteTexture(B,scene,g,source,kind,old.albedoTexture,designPixel);mat.albedoColor=new B.Color3(1,1,1);cache.set(key,mat);}catch(e){mat.dispose(false,false);throw e;}}
 m.material=cache.get(key);return source;
}
function rigidSourceMesh(B,scene,name,positions,indices,uv,anchor,w,material){const p=new Float32Array(positions.length);for(let k=0;k<positions.length;k+=3)p.set(rot(inv(w.q),sub(Array.from(positions.slice(k,k+3)),w.p)),k);const norm=new Float32Array(p.length);B.VertexData.ComputeNormals(p,indices,norm);const mesh=new B.Mesh(name,scene),vd=new B.VertexData();vd.positions=p;vd.normals=norm;vd.indices=indices;vd.uvs=uv;vd.applyToMesh(mesh);mesh.parent=anchor;mesh.material=material;mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;return mesh;}
function kneeGuards(B,scene,head,rig,source){const {p,idx}=verticesOf(B,source),uv=source.getVerticesData(B.VertexBuffer.UVKind);if(!uv)throw Error('護甲 UV 缺失');const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let k=0;k<p.length;k+=3)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p[k+a]);hi[a]=Math.max(hi[a],p[k+a]);}const c=lo.map((x,i)=>(x+hi[i])/2),span=hi.map((x,i)=>x-lo[i]);const out=[];
 for(const side of ['l','r']){const w=worldJoint(rig,'calf_'+side),a=head.map.get('calf_'+side);if(!a)throw Error('護膝骨架掛點缺失');const pos=new Float32Array(p.length);for(let k=0;k<p.length;k+=3){const x=(p[k]-c[0])/span[0],y=(p[k+1]-c[1])/span[1],z=(p[k+2]-c[2])/span[2];pos.set([w.p[0]+x*.135,w.p[1]+.01-z*.145,w.p[2]+.085+y*.085],k);}
  const mesh=rigidSourceMesh(B,scene,'Livia-V18-Knee-'+side,pos,idx,uv,a,w,source.material);out.push({mesh});}
 return out;}
// Actual 84-triangle KayKit cape, subdivided by splitting its existing faces.
// Source geometry/UVs are kept in a local JSON; no primitive cloak generator.
function subdivideCape(data,passes=2){let p=data.positions.slice(),uv=data.uv.slice(),idx=data.indices.slice();for(let pass=0;pass<passes;pass++){const edges=new Map(),next=[];function mid(a,b){const k=a<b?a+':'+b:b+':'+a;if(edges.has(k))return edges.get(k);const i=p.length/3;for(let j=0;j<3;j++)p.push((p[a*3+j]+p[b*3+j])/2);for(let j=0;j<2;j++)uv.push((uv[a*2+j]+uv[b*2+j])/2);edges.set(k,i);return i;}for(let k=0;k<idx.length;k+=3){const a=idx[k],b=idx[k+1],c=idx[k+2],ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);next.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);}idx=next;}return {p,uv,idx};}
async function loadLocal(B,scene,file){const url=new URL('./reference-assets/'+file+'?v=20261204-v18',import.meta.url).href;return await new Promise((resolve,reject)=>{let texture;texture=new B.Texture(url,scene,false,false,B.Texture.TRILINEAR_SAMPLINGMODE,()=>resolve(texture),m=>reject(Error('材質載入失敗 '+file+' '+m)));});}
async function sourceCapes(B,scene,head,rig){const r=await fetch(new URL('./reference-assets/cape-source.json?v=20261204-v18',import.meta.url));if(!r.ok)throw Error('披風來源網格缺失 HTTP '+r.status);const data=await r.json();if(data.positions.length!==56*3||data.indices.length!==84*3||data.uv.length!==56*2)throw Error('披風來源網格版本錯誤');const {p,uv,idx}=subdivideCape(data,2),neck=worldJoint(rig,'neck_01').p,hips=worldJoint(rig,'pelvis').p,knee=worldJoint(rig,'calf_l').p,shoulder=worldJoint(rig,'upperarm_l').p;
 const outer=new B.StandardMaterial('Livia-V18-Navy-cloth',scene),inner=new B.StandardMaterial('Livia-V18-Cream-lining',scene);outer.diffuseTexture=await loadLocal(B,scene,'cape-navy.png');inner.diffuseTexture=await loadLocal(B,scene,'cape-lining.png');for(const m of [outer,inner]){m.backFaceCulling=true;m.specularColor=new B.Color3(.045,.045,.045);}
 const out=[];for(const layer of ['long','shoulder','hip']){const isHip=layer==='hip',joint=isHip?'pelvis':'spine_03',w=worldJoint(rig,joint),anchor=head.map.get(joint);if(!anchor)throw Error('披風掛點缺失 '+joint);const pos=new Float32Array(p.length),lining=new Float32Array(p.length);const length=layer==='long'?neck[1]-knee[1]+.13:isHip?(hips[1]-knee[1])*.96:(neck[1]-hips[1])*.58;for(let i=0;i<p.length;i+=3){const x=p[i],y=p[i+1],z=p[i+2],t=clamp((.0201-y)/1.141945,0,1),fr=Math.pow(t,1.5),edge=Math.abs(x)/.485389;const asym=layer==='long'?fr*(.09*x/.485):fr*.024*x/.485;const fold=.021*Math.sin(4*Math.PI*x/.97+1.5*t)*smooth(.12,.7,t);let q;if(isHip){q=[shoulder[0]+x*.25+.04*fr,hips[1]+.055-t*length+.06*x,.13+z*.12-.07*t+.025*edge];}else{const width=layer==='long'?.56:.67,back=layer==='long'?.055:.027,wrap=layer==='shoulder'?.16*Math.pow(edge,2.2)*(1-.3*t):.045*Math.pow(edge,2)*(1-t);q=[x*width+fr*.025,neck[1]+.02-t*length+asym,z*.64-back+fold+wrap];}pos.set(q,i);lining.set([q[0],q[1],q[2]+.002],i);}
 const rev=Uint32Array.from(idx);for(let i=0;i<rev.length;i+=3){const t=rev[i+1];rev[i+1]=rev[i+2];rev[i+2]=t;}
 const a=rigidSourceMesh(B,scene,'Livia-V18-Cape-'+layer,pos,Uint32Array.from(idx),uv,anchor,w,outer),b=rigidSourceMesh(B,scene,'Livia-V18-Lining-'+layer,lining,rev,uv,anchor,w,inner);out.push({mesh:a,cloak:!isHip},{mesh:b,cloak:!isHip});}
 return out;}
function rawArray(g,i){const a=g.j.accessors[i],view=g.j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],size={5126:4,5123:2,5125:4,5121:1}[a.componentType],method={5126:'getFloat32',5123:'getUint16',5125:'getUint32',5121:'getUint8'}[a.componentType];if(!n||!size||a.sparse||view.extensions?.EXT_meshopt_compression)throw Error('不支援的來源網格 accessor');const d=new DataView(g.buf),off=g.bin+(view.byteOffset||0)+(a.byteOffset||0),stride=view.byteStride||n*size;return Array.from({length:a.count*n},(_,k)=>d[method](off+Math.floor(k/n)*stride+(k%n)*size,true));}
// Fit the true MakeHuman braid tail to the existing V15 Hair_Long scalp.
// The scalp of the new source belongs to a different head shape and is intentionally not used.
// The observed source strand spans y=1.069..1.47; its cross-section is retained.
function fitBraid(source,rig){const p=source.p,uv=source.uv,idx=source.idx,cut=1.467,bottom=1.0686621666;const kept=[],map=new Map(),positions=[],tex=[],weights=[];const head=worldJoint(rig,'Head').p,neck=worldJoint(rig,'neck_01').p,shoulder=worldJoint(rig,'upperarm_l').p,chest=worldJoint(rig,'spine_03').p,waist=worldJoint(rig,'spine_02').p;
 // Anchor curve is fit to the target's real anatomical locations and the design's front-side braid.
 const curve=[[0,[head[0]+.042,head[1]+.055,head[2]-.100]],[.20,[shoulder[0]-.014,neck[1]+.085,neck[2]-.075]],[.43,[shoulder[0]+.012,shoulder[1]+.035,.040]],[.62,[shoulder[0]-.025,chest[1]+.090,.146]],[.84,[shoulder[0]-.038,waist[1]+.080,.163]],[1,[shoulder[0]-.058,waist[1]-.070,.145]]];
 const src=[[1.069,.003,-.067],[1.125,.002,-.076],[1.178,.005,-.082],[1.226,.007,-.087],[1.274,.007,-.088],[1.325,.003,-.082],[1.374,.003,-.076],[1.427,.009,-.058],[1.467,.004,-.036]];
 function lerpCurve(t){let i=0;while(i<curve.length-2&&curve[i+1][0]<t)i++;const a=curve[i],b=curve[i+1],f=clamp((t-a[0])/(b[0]-a[0]),0,1);return a[1].map((x,k)=>mix(x,b[1][k],f));}
 function center(y){let i=0;while(i<src.length-2&&src[i+1][0]<y)i++;const a=src[i],b=src[i+1],f=clamp((y-a[0])/(b[0]-a[0]),0,1);return [mix(a[1],b[1],f),mix(a[2],b[2],f)];}
 function get(i){if(map.has(i))return map.get(i);const k=positions.length/3,y=p[i*3+1],t=clamp((cut-y)/(cut-bottom),0,1),c=lerpCurve(t),before=lerpCurve(Math.max(0,t-.005)),after=lerpCurve(Math.min(1,t+.005)),tangent=unit(sub(after,before)),rotation=align([0,-1,0],tangent),s=center(y),radius=mix(.98,1.12,smooth(0,.55,t));const offset=rot(rotation,[(p[i*3]-s[0])*radius,0,(p[i*3+2]-s[1])*radius]);positions.push(...add(c,offset));tex.push(uv[i*2],uv[i*2+1]);const h=1-smooth(.10,.50,t);weights.push(h,1-h,0,0);map.set(i,k);return k;}
 for(let k=0;k<idx.length;k+=3){const a=idx[k],b=idx[k+1],c=idx[k+2];if(Math.max(p[a*3+1],p[b*3+1],p[c*3+1])<=cut)kept.push(get(a),get(b),get(c));}
 if(positions.length/3<1000||kept.length<3000||!positions.every(Number.isFinite)||kept.some(i=>i>=positions.length/3))throw Error('長辮來源拓樸不符');return {positions,uv:tex,indices:kept,weights};
}
async function sourceBraid(B,scene,head,rig,g){const source=g.j.meshes.find(m=>m.name==='Hair_braid01')?.primitives[0];if(!source||g.j.accessors[source.attributes.POSITION].count!==4663||g.j.accessors[source.indices].count!==16554)throw Error('MakeHuman 辮髮網格版本不符');const fit=fitBraid({p:rawArray(g,source.attributes.POSITION),uv:rawArray(g,source.attributes.TEXCOORD_0),idx:rawArray(g,source.indices)},rig);
 const base=head.r.meshes.find(m=>m.getTotalVertices?.()>0&&m.skeleton&&m.name==='Head')||head.r.meshes.find(m=>m.getTotalVertices?.()>0&&m.skeleton);if(!base)throw Error('沒有頭部的蒙皮網格');const skeleton=base.skeleton;const boneId=n=>{const b=skeleton.bones.find(b=>b.name===n);if(!b)throw Error('辮髮掛點缺失 '+n);const i=b.getIndex?.()??skeleton.bones.indexOf(b);if(i<0||i>=rig.ids.length)throw Error('辮髮骨骼索引錯誤 '+n);return i;};const h=boneId('Head'),c=boneId('spine_03'),indices=new Float32Array(fit.positions.length/3*4);for(let i=0;i<indices.length;i+=4){indices[i]=h;indices[i+1]=c;}
 const mesh=new B.Mesh('Livia-V18-MakeHuman-braid01',scene),vd=new B.VertexData(),norm=new Float32Array(fit.positions.length);B.VertexData.ComputeNormals(fit.positions,fit.indices,norm);vd.positions=Float32Array.from(fit.positions);vd.normals=norm;vd.uvs=Float32Array.from(fit.uv);vd.indices=Uint32Array.from(fit.indices);vd.matricesIndices=indices;vd.matricesWeights=Float32Array.from(fit.weights);vd.applyToMesh(mesh);mesh.parent=base.parent;mesh.position.copyFrom(base.position);mesh.scaling.copyFrom(base.scaling);mesh.rotation.copyFrom(base.rotation);if(base.rotationQuaternion)mesh.rotationQuaternion=base.rotationQuaternion.clone();mesh.skeleton=skeleton;if(mesh.updatePoseMatrix&&base.getPoseMatrix)mesh.updatePoseMatrix(base.getPoseMatrix().clone());mesh.numBoneInfluencers=2;mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;
 const m=new B.PBRMaterial('Livia-V18-Chestnut-braid',scene),blob=embeddedImage(g,'Hair_braid01'),im=await decodeImage(blob),can=document.createElement('canvas');can.width=im.width;can.height=im.height;const ctx=can.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);im.close?.();const pixels=ctx.getImageData(0,0,can.width,can.height);for(let i=0;i<pixels.data.length;i+=4){const d=pixels.data,l=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];const a=.28+.72*Math.sqrt(l/255);d[i]=145*a;d[i+1]=91*a;d[i+2]=55*a;}ctx.putImageData(pixels,0,0);const tex=new B.DynamicTexture('Livia-V18-braid-atlas',can,scene,true,B.Texture.TRILINEAR_SAMPLINGMODE);tex.hasAlpha=true;tex.update(false);m.albedoTexture=tex;m.albedoColor=new B.Color3(1,1,1);m.useAlphaFromAlbedoTexture=true;m.transparencyMode=B.PBRMaterial.PBRMATERIAL_ALPHATEST;m.alphaCutOff=.35;m.metallic=0;m.roughness=.67;m.backFaceCulling=false;mesh.material=m;return {mesh};}
async function designAppearance(B,scene,loaded,assets,rig,braidSource){const [head,clothes,hair,blouse]=loaded,[h,o,f,p]=assets,cache=new Map(),changes=[],props=[];
 // Head, iris and source hair geometry are never remeshed.
 for(const [set,g] of [[head,h],[hair,f]])for(const m of set.r.meshes){if(!m.isEnabled()||!m.getTotalVertices?.()||!m.material?.albedoTexture)continue;const name=m.material.name;const kind=name.startsWith('MI_Eyes')?'eye':name.startsWith('MI_Hair')?'hair':name.startsWith('skin')?'skin':null;if(kind){await recolorPart(B,scene,g,m,kind,cache);changes.push(m.name+':'+kind);}}
 for(const m of partMeshes(clothes,o,'Ranger_Arms'))if(m.material?.name?.startsWith('skin')){await recolorPart(B,scene,o,m,'skin',cache);changes.push('Ranger_Arms:手部與臉部一致膚色');}
 const torso=partMeshes(clothes,o,'Ranger_Body'),shirts=partMeshes(blouse,p,'Peasant_Body'),arms=partMeshes(clothes,o,'Ranger_Arms').filter(m=>m.material?.name?.startsWith('MI_Ranger')),knee=partMeshes(clothes,o,'Ranger_Pauldron');if(!torso.length||!shirts.length||!arms.length||knee.length!==1)throw Error('來源服裝部件不完整');
 const chest=worldJoint(rig,'spine_03').p[1],waist=worldJoint(rig,'spine_02').p[1],cut=mix(waist,chest,.57);for(const m of torso){trimAtWaist(B,m,cut,false);await recolorPart(B,scene,o,m,'leather',cache);changes.push('Ranger_Body:保留束腰下段');}
 for(const m of blouse.r.meshes){if(!m.getTotalVertices?.())continue;const keep=shirts.includes(m);m.setEnabled(keep);if(keep){trimAtWaist(B,m,cut-.075,true);await recolorPart(B,scene,p,m,'ivory',cache);changes.push('Peasant_Body:獨立米白襯衣');}}
 for(const m of arms){puffSleeves(B,m,rig);await recolorPart(B,scene,o,m,'ivory',cache);changes.push('Ranger_Arms:原袖網格蓬袖');}
 for(const name of ['Ranger_Bracers','Ranger_Belt_1','Ranger_Belt_2','Ranger_Feet','Ranger_Legs','Ranger_Pauldron']){const parts=partMeshes(clothes,o,name);if(!parts.length)throw Error('缺少 '+name);for(const m of parts){await recolorPart(B,scene,o,m,name==='Ranger_Legs'?'graphite':'leather',cache);if(name==='Ranger_Belt_2')slantBelt(B,m,rig);changes.push(name+':'+(name==='Ranger_Legs'?'graphite':'leather'));}}
 props.push(...kneeGuards(B,scene,head,rig,knee[0]));knee[0].setEnabled(false);changes.push('Ranger_Pauldron:實體網格改為雙側護膝');props.push(...await sourceCapes(B,scene,head,rig));changes.push('KayKit Rogue_Cape:長披風、披肩及側腰布片／米白內襯／不對稱腰布');props.push(await sourceBraid(B,scene,head,rig,braidSource));changes.push('MakeHuman braid01:原始髮辮網格重新蒙皮');return {changes,props,warnings:[]};}

export async function createReferenceLivia(scene,progress=()=>{}){
 const B=globalThis.BABYLON;if(!B.SceneLoader.IsPluginForExtensionAvailable('.glb'))throw Error('Babylon glTF loader 未載入');
 const look=new URLSearchParams(location.search).get('look'),design=look!=='v15'&&look!=='v16',custom=look==='v16';
 progress('下載及驗證 '+(design?'V18':'原版')+' GLB 資產');const [h,o,f,s,p,braid]=await Promise.all(['head','outfit','hair','motion',...(design?['blouse','braid']:[])].map(asset));progress('轉接共用骨架');const rig=retarget(s,h),root=new B.TransformNode('Livia-V18-reference-root',scene),loaded=[];
 try{
  for(const [label,g] of [['臉部',h],['服裝',o],['頭髮',f],...(design?[['襯衣',p]]:[])]){progress('匯入 '+label+' GLB');try{loaded.push(await importModel(B,scene,g,root));}catch(e){throw Error('匯入 '+label+' GLB 失敗：'+e.message);}}
  const [head,clothes,hair,blouse]=loaded;
  for(const [set,g] of [[clothes,o],[hair,f],...(design?[[blouse,p]]:[])]){const names=g.j.skins[0].joints.map(i=>g.j.nodes[i].name),base=h.j.skins[0].joints.map(i=>h.j.nodes[i].name);if(names.length!==base.length||names.some((n,i)=>n!==base[i]))throw Error('服裝骨架順序不相容');
   for(let k=0;k<names.length;k++){const a=h.j.nodes[h.j.skins[0].joints[k]],b=g.j.nodes[g.j.skins[0].joints[k]];for(const [key,fallback] of [['translation',Z],['rotation',I],['scale',[1,1,1]]])if((a[key]||fallback).some((v,i)=>Math.abs(v-(b[key]||fallback)[i])>1e-5))throw Error('服裝綁定姿勢不同 '+names[k]);}}
  for(const set of loaded){for(const i of rig.ids){const name=h.j.nodes[i].name;if(!set.map.has(name))throw Error('Babylon missing linked joint '+name);}for(const m of set.r.meshes){m.isPickable=false;m.alwaysSelectAsActiveMesh=true;}}
  const hidden=new Set(['Ranger_Hood','Hair_SimpleParted','Hair_Buzzed','Hair_BuzzedFemale','Hair_Buns','Hair_Beard']);for(const m of [...clothes.r.meshes,...hair.r.meshes])if([...hidden].some(n=>m.name===n||m.name.startsWith(n+'_primitive')))m.setEnabled(false);
  let appearance={changes:[],warnings:[],props:[]};
  if(design){progress('原始網格裁切、蓬袖、束腰、長辮及雙層披風');appearance=await designAppearance(B,scene,loaded,[h,o,f,p],rig,braid);}
  else if(custom){progress('V16 試驗材質');appearance=await customizeAppearance(B,scene,loaded,[h,o,f]);appearance.props=[];}
  else for(const m of hair.r.meshes){if(m.name==='Hair_Long'&&m.material?.albedoColor)m.material.albedoColor=new B.Color3(.72,.43,.26);}
  progress('掛載既有武器及箭袋');let props;try{props=[...appearance.props,...await accessories(B,scene,root,head,rig,custom||design,design)];}catch(e){throw Error('掛載配件失敗：'+e.message);}let cape=true;
  function sample(name,t){const {out}=rig.sample(name,t);for(const set of loaded)for(const i of rig.ids){const n=set.map.get(h.j.nodes[i].name),l=out[i];n.position.set(...l.p);n.rotationQuaternion??=new B.Quaternion();n.rotationQuaternion.set(...l.q);}for(const p of props)p.mesh.setEnabled(p.cloak?cape:p.drawn?name==='Slash':p.bow||p.sheathed?name!=='Slash':true);}
  function setOutfit(v){cape=v!=='scout';for(const p of props)if(p.cloak)p.mesh.setEnabled(cape);}
  sample('Idle',0);const model=design?'V18 原始網格改造':custom?'V16 莉維亞設計配色':'V15 Quaternius 65-joint reference mesh';
  return {root,clips:rig.clips,sample,setOutfit,motionSource:model,stats:{joints:rig.ids.length,mapped:rig.mapped,triangles:[...loaded.flatMap(set=>set.r.meshes),...props.map(p=>p.mesh)].filter(m=>m.isEnabled()&&m.getTotalIndices).reduce((sum,m)=>sum+m.getTotalIndices()/3,0),source:'CC0',appearance:{changes:appearance.changes,warnings:appearance.warnings}},skeleton:head.r.skeletons[0]};
 }catch(e){for(const set of loaded){for(const a of set.r.animationGroups||[])a.dispose();for(const s of set.r.skeletons||[])s.dispose();}root.dispose(false,true);throw e;}}
// Export pure geometry functions for the isolated regression tests.
export const V18DesignTest=Object.freeze({designPixel,subdivideCape,fitBraid,trimAtWaist});
