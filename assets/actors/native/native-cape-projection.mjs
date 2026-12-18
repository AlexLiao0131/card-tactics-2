// This is q * [x,y,z,0] * conjugate(q), with the same arithmetic order
// as the authored rigs' quaternion products. Do not compose the two
// rotations: different rounding could move an exact XY contact boundary.
function rotatePointInto(out,q,qi,x,y,z){
 const [a,b,c,d]=q,[e,f,g,h]=qi;
 const tx=d*x+a*0+b*z-c*y,ty=d*y-a*z+b*0+c*x;
 const tz=d*z+a*y-b*x+c*0,tw=d*0-a*x-b*y-c*z;
 out[0]=tw*e+tx*h+ty*g-tz*f;
 out[1]=tw*f-tx*g+ty*h+tz*e;
 out[2]=tw*g+tx*f-ty*e+tz*h;
}
const conjugate=q=>[-q[0],-q[1],-q[2],q[3]];
export function projectCapeVertices(positions,world,frame){
 const out=new Array(positions.length/3),q=world.q,qi=conjugate(q),fq=frame.q,fi=conjugate(fq);
 const [wx,wy,wz]=world.p,[fx,fy,fz]=frame.p;
 for(let i=0,j=0;i<positions.length;i+=3,j++){
  const point=[0,0,0];
  rotatePointInto(point,q,qi,positions[i],positions[i+1],positions[i+2]);
  rotatePointInto(point,fi,fq,wx+point[0]-fx,wy+point[1]-fy,wz+point[2]-fz);
  out[j]=point;
 }
 return out;
}

// Exact projected-triangle contact for native capes and equipment.
// Fractional Z separation is unchanged; reuse clipping buffers across pairs.
export function projectedFaces(points,indices,bounds=null){
 const faces=[];
 for(let i=0;i<indices.length;i+=3){
  const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]];
  const lx=Math.min(a[0],b[0],c[0]),hx=Math.max(a[0],b[0],c[0]);
  const ly=Math.min(a[1],b[1],c[1]),hy=Math.max(a[1],b[1],c[1]);
  if(bounds&&(lx>bounds.hi[0]||hx<bounds.lo[0]||ly>bounds.hi[1]||hy<bounds.lo[1]))continue;
  const dx1=b[0]-a[0],dy1=b[1]-a[1],dx2=c[0]-a[0],dy2=c[1]-a[1],dz1=b[2]-a[2],dz2=c[2]-a[2];
  const den=dx1*dy2-dy1*dx2;
  if(Math.abs(den)<1e-12)continue;
  const zx=(dz1*dy2-dz2*dy1)/den,zy=(dx1*dz2-dx2*dz1)/den;
  faces.push({p:[a,b,c],sign:Math.sign(den),
   lo:[lx,ly],hi:[hx,hy],zx,zy,z0:a[2]-zx*a[0]-zy*a[1]});
 }
 return faces;
}
// A Z-only clearance cannot create XY overlap. Use the equipment's projected
// box to reject disjoint cloth triangles, keeping edge touches inclusive.
export function projectedFaceBounds(faces){
 let lx=Infinity,ly=Infinity,hx=-Infinity,hy=-Infinity;
 for(const f of faces){
  lx=Math.min(lx,f.lo[0]);ly=Math.min(ly,f.lo[1]);
  hx=Math.max(hx,f.hi[0]);hy=Math.max(hy,f.hi[1]);
 }
 return {lo:[lx,ly],hi:[hx,hy]};
}

const outside=(q,c)=>q.lo[0]>c.hi[0]||q.hi[0]<c.lo[0]||q.lo[1]>c.hi[1]||q.hi[1]<c.lo[1];
const buffers=()=>[new Float64Array(16),new Float64Array(16)];
function clippedDepth(q,c,x,y){
 if(outside(q,c))return null;
 let count=3;
 for(let i=0;i<3;i++){x[i*2]=q.p[i][0];x[i*2+1]=q.p[i][1];}
 for(let k=0;k<3&&count;k++){
  const a=c.p[k],b=c.p[(k+1)%3],ax=a[0],ay=a[1],dx=b[0]-ax,dy=b[1]-ay;
  let ux=x[(count-1)*2],uy=x[(count-1)*2+1],du=c.sign*(dx*(uy-ay)-dy*(ux-ax)),n=0;
  for(let j=0;j<count*2;j+=2){
   const vx=x[j],vy=x[j+1],dv=c.sign*(dx*(vy-ay)-dy*(vx-ax));
   if((du>=0)!==(dv>=0)){
    const t=du/(du-dv);
    y[n++]=ux+(vx-ux)*t;y[n++]=uy+(vy-uy)*t;
   }
   if(dv>=0){y[n++]=vx;y[n++]=vy;}
   ux=vx;uy=vy;du=dv;
  }
  count=n/2;
  const tmp=x;x=y;y=tmp;
 }
 if(!count)return null;
 const dx=q.zx-c.zx,dy=q.zy-c.zy;
 let max=-Infinity;
 for(let i=0;i<count*2;i+=2)max=Math.max(max,dx*x[i]+dy*x[i+1]+q.z0-c.z0);
 return max;
}
export function overlapDepth(q,c){
 const [x,y]=buffers();return clippedDepth(q,c,x,y);
}
// Prefix maxima let a narrow quiver interval skip every cloth prefix
// that ends strictly to its left, even when a long triangle spans shorter
// ones. Touching bounds remain eligible; exact clipping is unchanged.
export function capeLayerOffset(qFaces,cFaces,margin,{measurePairs=true}={}){
 if(!qFaces.length||!cFaces.length)return {shift:0,overlapPairs:0,maxDepth:null};
 const order=cFaces.slice().sort((a,b)=>a.lo[0]-b.lo[0]),upper=new Float64Array(order.length);
 let largest=-Infinity;
 for(let i=0;i<order.length;i++){largest=Math.max(largest,order[i].hi[0]);upper[i]=largest;}
 const [p,q]=buffers();
 let max=-Infinity,overlapPairs=0;
 for(const f of qFaces){
  let a=0,b=upper.length;
  while(a<b){const m=(a+b)>>>1;if(upper[m]<f.lo[0])a=m+1;else b=m;}
  for(let i=a;i<order.length;i++){
   const c=order[i];if(c.lo[0]>f.hi[0])break;
   if(!measurePairs){
    if(outside(f,c))continue;
    // Difference of two depth planes is affine. Its maximum over the
    // intersection cannot exceed its maximum at the overlap rectangle corner.
    // Leave a roundoff guard for the clipped vertices and depth evaluation;
    // near the bound, always run the original exact clip.
    const dx=f.zx-c.zx,dy=f.zy-c.zy;
    const x=dx>=0?Math.min(f.hi[0],c.hi[0]):Math.max(f.lo[0],c.lo[0]);
    const y=dy>=0?Math.min(f.hi[1],c.hi[1]):Math.max(f.lo[1],c.lo[1]);
    const bound=dx*x+dy*y+f.z0-c.z0;
    const guard=64*Number.EPSILON*((Math.abs(dx)+Math.abs(dy))*(1+Math.abs(x)+Math.abs(y))+Math.abs(f.z0)+Math.abs(c.z0));
    if(bound+guard<max)continue;
   }
   const depth=clippedDepth(f,c,p,q);
   if(depth!==null){max=Math.max(max,depth);overlapPairs++;}
  }
 }
 const result={shift:Math.max(0,max+margin),maxDepth:Number.isFinite(max)?max:null};
 if(measurePairs)return {...result,overlapPairs};
 // Only the explicit rig inspector needs an exact count of the clipped pairs.
 // It must not force those intersections during production animation.
 return {...result,get overlapPairs(){return capeLayerOffset(qFaces,cFaces,margin).overlapPairs;}};

}


// Same two passes and box boundaries as the original cloth solver. Work in
// scalar coordinates so there is no point-array allocation for each vertex × box.
export function solveCapeBodyContact(B,capes,world,body,back,side,margin,{mul,inv,rot,toLocal,visible}){
 const result=[];
 for(const cape of capes){
  if(!visible(cape.outer)){cape.changed=0;cape.unresolved=0;continue;}
  const w=world[cape.joint],d=rot(inv(w.q),cape.hip?side:back),groups=new Map();
  const obstacles=body.filter(b=>!/^hand_|^foot_/.test(b.name)).map(b=>{
   const q=mul(inv(b.w.q),w.q),origin=toLocal(b.w,w.p);
   return {lo:b.lo,hi:b.hi,origin,vx:rot(q,[1,0,0]),vy:rot(q,[0,1,0]),vz:rot(q,[0,0,1]),v:rot(q,d),
    low:b.lo.map(x=>x-margin),high:b.hi.map(x=>x+margin),
    strictLo:b.lo.map(x=>x+1e-6),strictHi:b.hi.map(x=>x-1e-6)};
  });
  let changed=0,unresolved=0,dirty=false;
  for(let i=0;i<cape.original.length;i+=3){
   const ox=cape.original[i],oy=cape.original[i+1],oz=cape.original[i+2];let x=ox,y=oy,z=oz,hadContact=false;
   for(let pass=0;pass<2;pass++){
    let hit=false;
    for(const b of obstacles){
     const px=b.origin[0]+b.vx[0]*x+b.vy[0]*y+b.vz[0]*z;if(px<=b.low[0]||px>=b.high[0])continue;
     const py=b.origin[1]+b.vx[1]*x+b.vy[1]*y+b.vz[1]*z;if(py<=b.low[1]||py>=b.high[1])continue;
     const pz=b.origin[2]+b.vx[2]*x+b.vy[2]*y+b.vz[2]*z;if(pz<=b.low[2]||pz>=b.high[2])continue;
     hadContact=true;
     let exit=Infinity;
     const [vx,vy,vz]=b.v;
     if(Math.abs(vx)>1e-8){const t=((vx>0?b.high[0]:b.low[0])-px)/vx;if(t>=0)exit=Math.min(exit,t);}
     if(Math.abs(vy)>1e-8){const t=((vy>0?b.high[1]:b.low[1])-py)/vy;if(t>=0)exit=Math.min(exit,t);}
     if(Math.abs(vz)>1e-8){const t=((vz>0?b.high[2]:b.low[2])-pz)/vz;if(t>=0)exit=Math.min(exit,t);}
     if(Number.isFinite(exit)){exit+=1e-6;x+=d[0]*exit;y+=d[1]*exit;z+=d[2]*exit;hit=true;}
    }
    if(!hit)break;
   }
   // Strict bounds are a subset of the expanded bounds. A vertex that
   // never contacted an expanded box did not move and cannot be unresolved.
   if(hadContact||margin<0)for(const b of obstacles){
    const px=b.origin[0]+b.vx[0]*x+b.vy[0]*y+b.vz[0]*z;if(!(px>b.strictLo[0]&&px<b.strictHi[0]))continue;
    const py=b.origin[1]+b.vx[1]*x+b.vy[1]*y+b.vz[1]*z;if(!(py>b.strictLo[1]&&py<b.strictHi[1]))continue;
    const pz=b.origin[2]+b.vx[2]*x+b.vy[2]*y+b.vz[2]*z;if(pz>b.strictLo[2]&&pz<b.strictHi[2]){unresolved++;break;}
   }
   const dx=x-ox,dy=y-oy,dz=z-oz;
   if(Math.hypot(dx,dy,dz)>1e-5)changed++;
   if(!dirty&&Math.hypot(cape.pos[i]-x,cape.pos[i+1]-y,cape.pos[i+2]-z)>1e-6)dirty=true;
   cape.pos[i]=x;cape.pos[i+1]=y;cape.pos[i+2]=z;
   cape.ip[i]=cape.lining[i]+dx;cape.ip[i+1]=cape.lining[i+1]+dy;cape.ip[i+2]=cape.lining[i+2]+dz;
   const key=cape.cells[i/3],bounds=groups.get(key);
   if(!bounds)groups.set(key,{lo:[x,y,z],hi:[x,y,z],count:1});
   else{
    const {lo,hi}=bounds;
    lo[0]=Math.min(lo[0],x);lo[1]=Math.min(lo[1],y);lo[2]=Math.min(lo[2],z);
    hi[0]=Math.max(hi[0],x);hi[1]=Math.max(hi[1],y);hi[2]=Math.max(hi[2],z);
    bounds.count++;
   }
  }
  if(dirty){
   cape.outer.updateVerticesData(B.VertexBuffer.PositionKind,cape.pos,false);
   cape.inner.updateVerticesData(B.VertexBuffer.PositionKind,cape.ip,false);
   B.VertexData.ComputeNormals(cape.pos,cape.outerIndices,cape.on);
   B.VertexData.ComputeNormals(cape.ip,cape.innerIndices,cape.inn);
   cape.outer.updateVerticesData(B.VertexBuffer.NormalKind,cape.on,false);
   cape.inner.updateVerticesData(B.VertexBuffer.NormalKind,cape.inn,false);
  }
  for(const [key,b] of groups)if(b.count>2)result.push({name:'cape:'+cape.outer.name+':'+key,w,lo:b.lo,hi:b.hi});
  cape.changed=changed;cape.unresolved=unresolved;
 }
 return result;
}

// One backpiece owner for the cape (outer/lining) and its mounted quiver.
// Each actor passes its bind-fit geometry, material meshes, and joint adapters.
export function createBackpiece({B,capes,quiver,profile,leather,indices,chest,margin,math,solvePinnedQuiver,setMount,profileScore,baked=null}){
 const {mul,inv,rot,toLocal,visible,add,scale}=math;
 if(baked){
  const parts=new Map(baked.parts.map(part=>[part.name,part]));
  // This battle rig uses pre-authored static geometry. No triangle solve,
  // cape projection, skin clearance or normal calculation during playback.
  for(const c of capes)for(const m of [c.outer,c.inner]){
   const part=parts.get(m.name);
   if(!part||part.positions.length!==m.getTotalVertices()*3||part.normals.length!==part.positions.length)throw Error('Fixed backpiece topology '+m.name);
   m.setVerticesData(B.VertexBuffer.PositionKind,part.positions,false);
   m.setVerticesData(B.VertexBuffer.NormalKind,part.normals,false);
   m.refreshBoundingInfo();
  }
  setMount(quiver,baked.q.q,baked.q.t);
  return {update:(world)=>{
   const w=world[chest],pose=fit=>({...fit,transform:p=>add(w.p,rot(w.q,add(rot(fit.q,p),fit.t)))});
   return {baseQ:pose(baked.baseQ),q:pose(baked.q),capeBoxes:baked.boxes.map(({box,joint})=>({...box,w:world[joint]}))};
  }};
 }
 function facesFor(world,frame,bounds){
  const faces=[];
  for(const c of capes){
   if(c.hip||!visible(c.outer))continue;
   const w=world[c.joint];
   for(const [pos,idx] of [[c.pos,c.outerIndices],[c.ip,c.innerIndices]]){
    faces.push(...projectedFaces(projectCapeVertices(pos,w,frame),idx,bounds));
   }
  }
  return faces;
 }
 function update(world,body,frame,back,side){
  const capeBoxes=solveCapeBodyContact(B,capes,world,body,back,side,margin,math);
  const w=world[chest],baseQ=solvePinnedQuiver(quiver,profile,w,body,back,world,margin);
  const qFaces=projectedFaces(leather.map(p=>toLocal(frame,baseQ.transform(p))),indices);
  const layer=capeLayerOffset(qFaces,qFaces.length?facesFor(world,frame,projectedFaceBounds(qFaces)):[],margin,{measurePairs:false});
  const delta=scale(back,layer.shift),t=add(baseQ.t,rot(inv(w.q),delta)),transform=p=>add(baseQ.transform(p),delta);
  const q={...baseQ,t,transform,collision:profileScore(profile,transform,body,margin),
   capeShift:layer.shift,get capeOverlapPairs(){return layer.overlapPairs;},capeContactGap:layer.maxDepth===null?null:layer.shift-layer.maxDepth,
   bodyContactGap:baseQ.gap+layer.shift};
  setMount(quiver,q.q,q.t);
  return {capeBoxes,baseQ,q};
 }
 return {update};
}

// The frozen braid already has a rigid chest-relative shape; only its pose
// changes. Keep the original import-space transform as a parent, and express
// the moving head socket + chest rotation as an ordinary mesh transform.
export function bindFrozenBraid(B,mesh,shape){
 const basis=new B.TransformNode(mesh.name+'_bind_space',mesh.getScene());
 basis.parent=mesh.parent;
 basis.position.copyFrom(mesh.position);
 basis.scaling.copyFrom(mesh.scaling);
 if(mesh.rotationQuaternion)basis.rotationQuaternion=mesh.rotationQuaternion.clone();
 else basis.rotation.copyFrom(mesh.rotation);
 mesh.parent=basis;
 mesh.scaling.set(1,1,1);
 mesh.rotation.set(0,0,0);
 mesh.rotationQuaternion=new B.Quaternion();
 mesh.setVerticesData(B.VertexBuffer.PositionKind,shape.pos,false);
 mesh.setVerticesData(B.VertexBuffer.NormalKind,shape.norm,false);
 return (start,rotation)=>{
  mesh.position.set(...start);
  mesh.rotationQuaternion.set(...rotation);
 };
}
