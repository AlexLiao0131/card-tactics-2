/* V16 appearance pass, based on V15 isolated test: existing CC0 skinned meshes, no generated body geometry.
 * Source metadata checked against Git blob SHA. No production engine changes. */
const BASE='https://raw.githubusercontent.com/marginsystems/the-lost-storm/main/public/models/';
const FILES={head:['characters/woman.glb','eeab0d9c5687d33438ff32807d7c5f830bd636e1'],outfit:['wear/woman/ranger.glb','f744776fe020bd8794efba74e18609ce57eb9a72'],hair:['wear/woman/hair.glb','68d6e15651c8ee15932f10d6bc0605e7199566d8'],motion:['animations/humanoid.glb','df5899e6b28f427b3f08968ba33e68ef7a568f62']};
const I=[0,0,0,1],Z=[0,0,0],add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),unit=a=>scale(a,1/Math.max(1e-12,Math.hypot(...a))),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]],inv=q=>[-q[0],-q[1],-q[2],q[3]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
function align(a,b){a=unit(a);b=unit(b);const d=dot(a,b);if(d<-.999999)return [...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0];return unit([...cross(a,b),1+d]);}
function slerp(a,b,t){let d=dot(a,b);if(d<0){b=scale(b,-1);d=-d;}if(d>.9995)return unit(a.map((x,i)=>x+(b[i]-x)*t));const w=Math.acos(Math.max(-1,Math.min(1,d))),s=Math.sin(w);return a.map((x,i)=>(Math.sin((1-t)*w)*x+Math.sin(t*w)*b[i])/s);}
export function parseGLB(buf){const d=new DataView(buf);if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==buf.byteLength)throw Error('GLB header invalid');const len=d.getUint32(12,true);return {j:JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len))),buf,bin:28+len};}
async function asset(key){const [path,sha]=FILES[key];const response=await fetch(BASE+path,{cache:'force-cache'});if(!response.ok)throw Error('資產下載失敗 '+path+' HTTP '+response.status);const buf=await response.arrayBuffer();const head=new TextEncoder().encode('blob '+buf.byteLength+'\0'),bytes=new Uint8Array(head.length+buf.byteLength);bytes.set(head);bytes.set(new Uint8Array(buf),head.length);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',bytes)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==sha)throw Error('來源資產版本變更：'+path);return parseGLB(buf);}
function rest(j){return j.nodes.map(n=>({p:n.translation||Z,q:n.rotation||I}));}
function hierarchy(j){const parents=j.nodes.map(()=>-1),order=[];function visit(i){order.push(i);for(const c of j.nodes[i].children||[]){parents[c]=i;visit(c);}}for(const i of j.scenes[j.scene||0].nodes)visit(i);return {parents,order};}
function fk(loc,h){const w=[];for(const i of h.order){const p=h.parents[i],l=loc[i];w[i]=p<0?l:{p:add(w[p].p,rot(w[p].q,l.p)),q:unit(mul(w[p].q,l.q))};}return w;}
function accessor(g,i){const a=g.j.accessors[i],v=g.j.bufferViews[a.bufferView],n={SCALAR:1,VEC3:3,VEC4:4}[a.type];if(!n||a.componentType!==5126||v.extensions?.EXT_meshopt_compression)throw Error('Unsupported raw animation accessor');const d=new DataView(g.buf),off=g.bin+(v.byteOffset||0)+(a.byteOffset||0);return Array.from({length:a.count},(_,k)=>Array.from({length:n},(_,l)=>d.getFloat32(off+k*(v.byteStride||n*4)+l*4,true)));}
function readClip(g,name){const a=g.j.animations.find(x=>x.name===name);if(!a)throw Error('Missing clip '+name);const tracks=a.channels.filter(x=>['rotation','translation'].includes(x.target.path)).map(c=>{const s=a.samplers[c.sampler];return {i:c.target.node,q:c.target.path==='rotation',t:accessor(g,s.input).flat(),v:accessor(g,s.output)};});return {duration:Math.max(...tracks.map(t=>t.t.at(-1))),tracks};}
function srcName(n){if(n==='pelvis')return 'DEF-hips';if(n==='Head')return 'DEF-head';if(n==='neck_01')return 'DEF-neck';if(/^spine_0[123]$/.test(n))return 'DEF-spine.00'+n.at(-1);const m=n.match(/^(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_([lr])$/);if(m)return 'DEF-'+({clavicle:'shoulder',upperarm:'upper_arm',lowerarm:'forearm',hand:'hand',thigh:'thigh',calf:'shin',foot:'foot',ball:'toe'}[m[1]])+'.'+m[2].toUpperCase();const f=n.match(/^(index|middle|ring|pinky|thumb)_0([123])_([lr])$/);if(f)return 'DEF-'+(f[1]==='thumb'?'':'f_')+f[1]+'.0'+f[2]+'.'+f[3].toUpperCase();return null;}
const opposite=n=>n.endsWith('.L')?n.slice(0,-2)+'.R':n.endsWith('.R')?n.slice(0,-2)+'.L':n;
export function retarget(source,target){const sj=source.j,tj=target.j,sh=hierarchy(sj),th=hierarchy(tj),sl=rest(sj),tl=rest(tj),sw=fk(sl,sh),tw=fk(tl,th),sn=new Map(sj.nodes.map((n,i)=>[n.name,i])),tn=new Map(tj.nodes.map((n,i)=>[n.name,i]));const ids=tj.skins[0].joints, mapping=new Map();for(const i of ids){const n=srcName(tj.nodes[i].name);if(n&&sn.has(n))mapping.set(i,sn.get(n));}if(mapping.size<50)throw Error('映射不足 '+mapping.size);const sm=new Set(mapping.values()),tm=new Set(mapping.keys());function direction(j,w,i,set){const c=(j.nodes[i].children||[]).filter(k=>set.has(k));return c.length===1?sub(w[c[0]].p,w[i].p):null;}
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
async function paletteTexture(B,scene,g,source,kind,original){
 const im=await decodeImage(embeddedImage(g,source)),canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);im.close?.();const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),d=pixels.data;
 for(let i=0;i<d.length;i+=4){const k=i/4,x=(k%canvas.width+.5)/canvas.width,y=(Math.floor(k/canvas.width)+.5)/canvas.height;const p=recolorPixel(d[i],d[i+1],d[i+2],kind,x,y);d[i]=clamp(p[0]);d[i+1]=clamp(p[1]);d[i+2]=clamp(p[2]);}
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

async function accessories(B,scene,root,head,rig,custom){const [a,b]=await Promise.all([fetch(new URL('./native-assets/model.json',import.meta.url)),fetch(new URL('./native-assets/model.bin',import.meta.url))]);if(!a.ok||!b.ok)throw Error('V12 配件資料不存在');const data=await a.json(),bin=await b.arrayBuffer(),read=v=>v.type==='u32'?new Uint32Array(bin,v.offset,v.length):new Float32Array(bin,v.offset,v.length),old=[];for(let i=0;i<data.joints.length;i++){const j=data.joints[i];old[i]=j.parent<0?j.rest:add(old[j.parent],j.rest);}
 const name='hand_l',hand=rig.tn.get(name),chest=rig.tn.get('spine_03'),hw=rig.tw[hand],cw=rig.tw[chest],hip=rig.tn.get('pelvis'),pw=rig.tw[hip],anchor=head.map.get(name),chestAnchor=head.map.get('spine_03'),hipAnchor=head.map.get('pelvis');if(!anchor||!chestAnchor)throw Error('模型武器掛點缺失');const finger=rig.tw[rig.tn.get('middle_01_l')].p,idx=rig.tw[rig.tn.get('index_01_l')].p,pinky=rig.tw[rig.tn.get('pinky_01_l')].p,y=scale(unit(sub(finger,hw.p)),-1),z0=sub(idx,pinky),z=unit(sub(z0,scale(y,dot(y,z0)))),x=unit(cross(y,z));const mapGrip=v=>add(add(scale(x,v[0]),scale(y,v[1])),scale(z,v[2]));const mats=new Map(),meshes=[];
 for(const p of data.parts){const drawn=p.group==='ranger_sword'&&p.mode===2,bow=p.group==='ranger_bow',cloak=p.group==='ranger_cloak',quiver=p.group==='ranger_quiver';const scabbard=custom&&p.group==='ranger_sword'&&p.mode!==2,sheathed=scabbard&&p.mode===1;
 const braid=custom&&p.group==='base'&&['hair','hairlight','hairdark'].includes(data.materials[p.material]?.name);
 if(!(drawn||bow||cloak||quiver||scabbard||braid))continue;
 const held=drawn||bow,anchorNode=held?anchor:scabbard?hipAnchor:chestAnchor,w=held?hw:scabbard?pw:cw,oldOrigin=held?old[9]:scabbard?old[0]:old[2],v=read(p.position).slice(),n=read(p.normal).slice();let ind=read(p.indices).slice();
 if(braid){const joints=read(p.joints),weights=read(p.weights),keep=i=>{let sum=0;for(let k=0;k<4;k++)if(joints[i*4+k]===2)sum+=weights[i*4+k];return sum>.99;};const selected=[];for(let k=0;k<ind.length;k+=3)if(keep(ind[k])&&keep(ind[k+1])&&keep(ind[k+2]))selected.push(ind[k],ind[k+1],ind[k+2]);if(!selected.length)continue;ind=new Uint32Array(selected);}
for(let k=0;k<v.length;k+=3){let vv=Array.from(v.slice(k,k+3)),nn=Array.from(n.slice(k,k+3));if(drawn){vv[0]*=-1;nn[0]*=-1;}const d=sub(vv,oldOrigin);let local,norm;if(held){local=rot(inv(w.q),mapGrip(d));norm=rot(inv(w.q),mapGrip(nn));}else{let offset=[0,0,-.075];if(scabbard)offset=[-.035,0,0];if(braid){const desiredTop=rig.tw[rig.tn.get('Head')].p[1]-.035;offset=[.01,desiredTop-(cw.p[1]+1.58038-old[2][1]),mix(.025,.085,clamp((1.58038-vv[1])/.40,0,1))];}if(custom&&cloak)offset=[0,.025,-.095];local=rot(inv(w.q),add(d,offset));norm=rot(inv(w.q),nn);}v.set(local,k);n.set(norm,k);}if(drawn)for(let i=0;i<ind.length;i+=3){const t=ind[i+1];ind[i+1]=ind[i+2];ind[i+2]=t;}
  const mesh=new B.Mesh('Livia-'+(braid?'braid':p.group)+'-'+p.mode,scene),vd=new B.VertexData();vd.positions=v;vd.normals=n;vd.uvs=read(p.uv);vd.indices=ind;vd.applyToMesh(mesh);mesh.parent=anchorNode;mesh.isPickable=false;const m=data.materials[p.material];if(!mats.has(p.material)){const mat=new B.StandardMaterial('V15-accessory-'+m.name,scene);mat.diffuseTexture=new B.Texture(new URL('./native-assets/'+m.texture,import.meta.url).href,scene);mat.backFaceCulling=false;mat.specularColor=new B.Color3(.12,.12,.12);mats.set(p.material,mat);}mesh.material=mats.get(p.material);meshes.push({mesh,drawn,bow,cloak,sheathed,braid});}
 return meshes;}
export async function createReferenceLivia(scene){const B=globalThis.BABYLON;if(!B.SceneLoader.IsPluginForExtensionAvailable('.glb'))throw Error('Babylon glTF loader 未載入');const [h,o,f,s]=await Promise.all(['head','outfit','hair','motion'].map(asset));const rig=retarget(s,h),root=new B.TransformNode('Livia-V15-reference-root',scene),loaded=[];try{for(const g of [h,o,f])loaded.push(await importModel(B,scene,g,root));const [head,clothes,hair]=loaded;for(const [set,g] of [[clothes,o],[hair,f]]){const names=g.j.skins[0].joints.map(i=>g.j.nodes[i].name),base=h.j.skins[0].joints.map(i=>h.j.nodes[i].name);if(names.length!==base.length||names.some((n,i)=>n!==base[i]))throw Error('服裝骨架順序不相容');}for(const set of loaded){for(const i of rig.ids){const name=h.j.nodes[i].name;if(!set.map.has(name))throw Error('Babylon missing linked joint '+name);}for(const m of set.r.meshes){m.isPickable=false;m.alwaysSelectAsActiveMesh=true;}}
 const hidden=new Set(['Ranger_Hood','Hair_SimpleParted','Hair_Buzzed','Hair_BuzzedFemale','Hair_Buns','Hair_Beard']);for(const m of [...clothes.r.meshes,...hair.r.meshes])if([...hidden].some(n=>m.name===n||m.name.startsWith(n+'_primitive')))m.setEnabled(false);
 // Original V15 remains available for direct comparison.
 const custom=new URLSearchParams(location.search).get('look')!=='v15';
 let appearance={changes:[],warnings:[]};
 if(custom)appearance=await customizeAppearance(B,scene,loaded,[h,o,f]);
 else for(const m of hair.r.meshes){if(m.name==='Hair_Long'&&m.material?.albedoColor)m.material.albedoColor=new B.Color3(.72,.43,.26);}
 const props=await accessories(B,scene,root,head,rig,custom);let cape=true;
 function sample(name,t){const {out}=rig.sample(name,t);for(const set of loaded)for(const i of rig.ids){const n=set.map.get(h.j.nodes[i].name),l=out[i];n.position.set(...l.p);n.rotationQuaternion??=new B.Quaternion();n.rotationQuaternion.set(...l.q);}for(const p of props)p.mesh.setEnabled(p.cloak?cape:p.drawn?name==='Slash':p.bow||p.sheathed?name!=='Slash':true);}
 function setOutfit(v){cape=v!=='scout';for(const p of props)if(p.cloak)p.mesh.setEnabled(cape);}
 sample('Idle',0);return {root,clips:rig.clips,sample,setOutfit,motionSource:custom?'V16 莉維亞設計配色':'V15 Quaternius 65-joint reference mesh',stats:{joints:rig.ids.length,mapped:rig.mapped,triangles:[...head.r.meshes,...clothes.r.meshes,...hair.r.meshes].filter(m=>m.isEnabled()&&m.getTotalIndices).reduce((sum,m)=>sum+m.getTotalIndices()/3,0),source:'CC0',appearance},skeleton:head.r.skeletons[0]};
 }catch(e){for(const set of loaded){for(const a of set.r.animationGroups||[])a.dispose();for(const s of set.r.skeletons||[])s.dispose();}root.dispose(false,true);throw e;}}
