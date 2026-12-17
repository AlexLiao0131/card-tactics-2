// Newly authored campaign roster geometry. Bind-space positions are measured
// against the original skinned head, garment seams and exported skeleton.
export function fitReina(B,scene,{head,rig,loaded,props,batchRigidDecorations=false,math}){
 const {boundsOf,centerOf,verticesOf,setGeometry,worldJoint,smooth,add,sub,rot,inv}=math;
 const H=head.map.get('Head'), headMesh=head.r.meshes.find(m=>m.name==='Head'), eyes=head.r.meshes.find(m=>m.name==='Eyes');
 if(!H||!headMesh||!eyes)throw Error('Reina facial joints absent');
 const points=a=>Array.from({length:a.length/3},(_,i)=>Array.from(a.slice(3*i,3*i+3)));
 const row=verticesOf(B,headMesh),hb=boundsOf(points(row.p)),eye=boundsOf(points(verticesOf(B,eyes).p)),e=centerOf(eye),ew=eye.hi[0]-eye.lo[0],changed=[0,0];
 for(let i=0;i<row.p.length;i+=3){
  const [x,y,z]=row.p.slice(i,i+3),side=x<e[0]?-1:1,dx=Math.abs(x-e[0])/ew,v=(y-e[1])/ew,depth=(z-e[2])/ew;
  const w=smooth(.701,.885,dx)*smooth(-.475,-.095,v)*smooth(.236,.061,v)*smooth(-1.42,-1.05,depth)*smooth(-.48,-.74,depth);
  if(w>.001){row.p.set(add([x,y,z],[side*ew*.57*w,ew*.43*w,-ew*.18*w]),i);changed[side===-1?0:1]++;}
 }
 if(changed.some(n=>n<3))throw Error('Reina pinna fit failed');
 setGeometry(B,headMesh,row.p,row.idx,true);
 const hex=c=>B.Color3.FromHexString(c),mat=(tag,c,m=.0,r=.7)=>{const a=new B.PBRMaterial('Reina-'+tag,scene);a.albedoColor=hex(c);a.roughness=r;a.metallic=m;a.backFaceCulling=false;a.twoSidedLighting=true;return a;};
 const blond=['#8a643a','#b28b54','#c8a569','#d8b97f','#ebd19b'].map((c,i)=>mat('ponytail-strand-'+i,c,0,.69));
 const gold=mat('antique-gold','#a5864e',.5,.35), leafMat=mat('olive-leaf','#354c36',.1,.65), jewel=mat('green-crystal','#39694b',.3,.29);
 const w=worldJoint(rig,'Head'),xyz=(p,w)=>new B.Vector3(...rot(inv(w.q),sub(p,w.p)));
 const bind=(joint,p)=>(xyz(p,worldJoint(rig,joint)));
 // Crown attachment starts at the upper back of the measured original scalp.
 const top=[e[0]-.028,hb.hi[1]-.008,hb.lo[2]+.021];
 const spline=(a,b,c,d)=>t=>a.map((v,k)=>v*(1-t)**3+3*b[k]*t*(1-t)**2+3*c[k]*t*t*(1-t)+d[k]*t**3);
 const bulk=spline(top,[top[0]-.078,top[1]+.18,top[2]-.23],[top[0]-.19,top[1]-.29,top[2]-.26],[top[0]-.27,top[1]-.73,top[2]-.18]);
 for(let j=0;j<15;j++){
  const ang=j*Math.PI*(3-Math.sqrt(5)),rad=.012+(j%4)*.010;
  const path=Array.from({length:23},(_,i)=>{
   const t=i/22,p=bulk(t),offset=rad*(.22+Math.sin(Math.PI*t)**.7);return xyz([p[0]+Math.cos(ang+t*.8)*offset+(j%3-1)*.039*t,p[1]+Math.sin(ang)*.012*t,p[2]+Math.sin(ang+t)*offset],w);
  });
  const m=B.MeshBuilder.CreateTube('Reina-Ponytail-'+j,{path,radiusFunction:i=>.0015+.023*Math.sin(Math.PI*Math.min(.999,(i+1)/24))**.65,tessellation:7,cap:B.Mesh.CAP_END},scene);
  m.parent=H;m.material=blond[j%blond.length];m.isPickable=false;
 }
 const leafBatches=new Map();
 function leaf(name,root,end,width,material,node){
  const delta=end.subtract(root),normal=new B.Vector3(.03,0,1),side=B.Vector3.Cross(delta,normal).normalize().scale(width),mid=root.add(delta.scale(.39)),tip=mid.add(normal.scale(width*.43));
  const positions=[root,mid.add(side),end,mid.subtract(side),tip].flatMap(v=>v.asArray());
  const indices=[0,1,4,1,2,4,2,3,4,3,0,4],normals=[];
  B.VertexData.ComputeNormals(positions,indices,normals);
  if(batchRigidDecorations){
   const key=node.uniqueId+':'+material.uniqueId;
   let batch=leafBatches.get(key);
   if(!batch){batch={name,node,material,positions:[],indices:[],normals:[]};leafBatches.set(key,batch);}
   const offset=batch.positions.length/3;
   batch.positions.push(...positions);batch.normals.push(...normals);
   batch.indices.push(...indices.map(i=>i+offset));
   return;
  }
  const m=new B.Mesh(name,scene),vd=new B.VertexData();
  vd.positions=positions;vd.indices=indices;vd.normals=normals;vd.applyToMesh(m);
  m.parent=node;m.material=material;m.isPickable=false;
 }
 for(let i=0;i<10;i++){
  const a=i*Math.PI*2/10,root=xyz([top[0]+Math.cos(a)*.028,top[1]+Math.sin(a)*.026,top[2]-.018],w),
   tip=xyz([top[0]+Math.cos(a+.16)*.094,top[1]+Math.sin(a+.16)*.075,top[2]-.075],w);
  leaf('Reina-ivy-hair-clasp-'+i,root,tip,.014,i%3===0?gold:leafMat,H);
 }
 const chest='spine_03', C=head.map.get(chest), cb=worldJoint(rig,chest).p;
 for(const [index,side] of [-1,1].entries()){
  const root=bind(chest,[side*.127,cb[1]+.04,.113]);
  for(let i=0;i<9;i++){
   const a=i*Math.PI*2/9, tip=bind(chest,[side*.127+Math.cos(a)*.064,cb[1]+.04+Math.sin(a)*.062,.118]);
   leaf('Reina-cape-brooch-'+index+'-'+i,root,tip,.016,i%2?gold:leafMat,C);
  }
 }
 // Vertices already use their attachment frame. Keep each joint/material
 // separate and preserve the original positions, normals and triangles.
 for(const batch of leafBatches.values()){
  const m=new B.Mesh(batch.name+'-batch',scene),vd=new B.VertexData();
  vd.positions=batch.positions;vd.indices=batch.indices;vd.normals=batch.normals;vd.applyToMesh(m);
  m.parent=batch.node;m.material=batch.material;m.isPickable=false;
 }
 const pendant=B.MeshBuilder.CreatePolyhedron('Reina-pendant-green-crystal',{type:1,size:.023,sizeY:.037},scene);
 pendant.parent=C;pendant.position.copyFrom(bind(chest,[0,cb[1]+.102,.153]));pendant.material=jewel;
 // Chainmail UV repeat: staggered manually drawn rings on a fitted short
 // skirt over the hip and under the proven sword belt / cloth attachments.
 const chain=new B.DynamicTexture('Reina-chainmail-rings',128,scene,true);
 const c=chain.getContext();c.fillStyle='#3d4035';c.fillRect(0,0,128,128);
 for(let y=-4;y<134;y+=9)for(let x=-4;x<134;x+=12){let at=x+((y+4)/9%2)*6;c.lineWidth=2.2;c.strokeStyle='#262b25';c.beginPath();c.ellipse(at,y,4.7,3,.18,0,Math.PI*2);c.stroke();c.lineWidth=1.15;c.strokeStyle='#999480';c.beginPath();c.ellipse(at,y-1,4.5,2.9,.18,Math.PI*.88,Math.PI*1.94);c.stroke();}
 chain.uScale=3.5;chain.vScale=1.25;chain.update(false);
 const mail=mat('chainmail-steel-links','#aaa693',.24,.68);mail.albedoTexture=chain;mail.backFaceCulling=false;
 const hip='pelvis',P=head.map.get(hip), hp=worldJoint(rig,hip).p;
 for(const side of [-1,1]){
  const verts=[],uv=[],ix=[];
  for(let row=0;row<=12;row++)for(let col=0;col<=15;col++){
   let u=col/15,v=row/12;const a=.30+u*1.05,
    p=[side*Math.sin(a)*(.173+v*.017),hp[1]+.11-v*(.16+.04*Math.sin(Math.PI*u)),Math.cos(a)*(.147+v*.015)+.013];
   verts.push(...bind(hip,p).asArray());uv.push(u,v);
   if(col>0&&row>0){let x=verts.length/3-1;ix.push(x-17,x-16,x,x-17,x,x-1);}
  }
  const m=new B.Mesh('Reina-chainmail-panel-'+side,scene),vd=new B.VertexData();vd.positions=verts;vd.uvs=uv;vd.indices=ix;vd.normals=[];B.VertexData.ComputeNormals(verts,ix,vd.normals);vd.applyToMesh(m);m.parent=P;m.material=mail;
 }
 const sword=props.filter(p=>p.drawn), bow=props.filter(p=>p.bow);
 // Keep measured bow geometry, draw string and the calibrated sword grip.
 for(const p of sword){if(p.sourceMaterial==='gold')p.mesh.material.diffuseColor=hex('#cfb77b');if(['steel','darksteel'].includes(p.sourceMaterial))p.mesh.material.diffuseColor=hex('#e2dfc6');}
 for(const p of bow){if(p.sourceMaterial==='darkleather')p.mesh.material.diffuseColor=hex('#b39a6d');}
 return {pinnaModified:changed,ponyStrands:15,chainmailPanels:2};
}
