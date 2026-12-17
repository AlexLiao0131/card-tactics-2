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
export function capeLayerOffset(quiverFaces,capeFaces,margin){
 if(!quiverFaces.length||!capeFaces.length)return {shift:0,overlapPairs:0,maxDepth:null};
 let lx=Infinity,ly=Infinity,hx=-Infinity,hy=-Infinity;
 for(const f of capeFaces){
  lx=Math.min(lx,f.lo[0]);ly=Math.min(ly,f.lo[1]);
  hx=Math.max(hx,f.hi[0]);hy=Math.max(hy,f.hi[1]);
 }
 const n=Math.max(1,Math.ceil(Math.sqrt(capeFaces.length))),sx=Math.max(1e-9,(hx-lx)/n),sy=Math.max(1e-9,(hy-ly)/n);
 const ix=v=>Math.min(n-1,Math.max(0,Math.floor((v-lx)/sx)));
 const iy=v=>Math.min(n-1,Math.max(0,Math.floor((v-ly)/sy)));
 const bins=new Array(n*n);
 for(let i=0;i<capeFaces.length;i++){
  const f=capeFaces[i],x1=ix(f.hi[0]),y1=iy(f.hi[1]),y0=iy(f.lo[1]);
  for(let x=ix(f.lo[0]);x<=x1;x++)for(let y=y0;y<=y1;y++)(bins[x*n+y]??=[]).push(i);
 }
 const [p,q]=buffers(),seen=new Uint32Array(capeFaces.length);
 let max=-Infinity,overlapPairs=0;
 for(let i=0;i<quiverFaces.length;i++){
  const f=quiverFaces[i];if(f.lo[0]>hx||f.hi[0]<lx||f.lo[1]>hy||f.hi[1]<ly)continue;
  const x1=ix(f.hi[0]),y1=iy(f.hi[1]),y0=iy(f.lo[1]),stamp=i+1;
  for(let x=ix(f.lo[0]);x<=x1;x++)for(let y=y0;y<=y1;y++){
   const bin=bins[x*n+y];if(!bin)continue;
   for(let j=0;j<bin.length;j++){
    const c=bin[j];if(seen[c]===stamp)continue;seen[c]=stamp;
    const depth=clippedDepth(f,capeFaces[c],p,q);
    if(depth!==null){max=Math.max(max,depth);overlapPairs++;}
   }
  }
 }
 return {shift:Math.max(0,max+margin),overlapPairs,maxDepth:Number.isFinite(max)?max:null};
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
   const ox=cape.original[i],oy=cape.original[i+1],oz=cape.original[i+2];let x=ox,y=oy,z=oz;
   for(let pass=0;pass<2;pass++){
    let hit=false;
    for(const b of obstacles){
     const px=b.origin[0]+b.vx[0]*x+b.vy[0]*y+b.vz[0]*z;if(px<=b.low[0]||px>=b.high[0])continue;
     const py=b.origin[1]+b.vx[1]*x+b.vy[1]*y+b.vz[1]*z;if(py<=b.low[1]||py>=b.high[1])continue;
     const pz=b.origin[2]+b.vx[2]*x+b.vy[2]*y+b.vz[2]*z;if(pz<=b.low[2]||pz>=b.high[2])continue;
     let exit=Infinity;
     const [vx,vy,vz]=b.v;
     if(Math.abs(vx)>1e-8){const t=((vx>0?b.high[0]:b.low[0])-px)/vx;if(t>=0)exit=Math.min(exit,t);}
     if(Math.abs(vy)>1e-8){const t=((vy>0?b.high[1]:b.low[1])-py)/vy;if(t>=0)exit=Math.min(exit,t);}
     if(Math.abs(vz)>1e-8){const t=((vz>0?b.high[2]:b.low[2])-pz)/vz;if(t>=0)exit=Math.min(exit,t);}
     if(Number.isFinite(exit)){exit+=1e-6;x+=d[0]*exit;y+=d[1]*exit;z+=d[2]*exit;hit=true;}
    }
    if(!hit)break;
   }
   for(const b of obstacles){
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
