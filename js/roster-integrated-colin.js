// Colin shield-assist pose correction, sampled only during validated three-point paths.
// The stock clip supplies the rest of the pose; the height uses the original
// geometrical two-bone reach. No runtime GLB-part assembly.
export function bindIntegratedColin(slot){
 const B=globalThis.BABYLON;
 const find=key=>slot.getDescendants(false).filter(n=>n.name?.endsWith('-'+key)&&n.rotationQuaternion);
 const chain=['upperarm_l','lowerarm_l','hand_l'].map(find),[shield]=find('colin-tower-shield'),[standoff]=find('colin-shield-plate-standoff');
 if(chain.some(s=>!s.length)||!shield||!standoff)return null;
 const [upper,fore,hand]=chain.map(nodes=>nodes[0]);
 const m=n=>n.computeWorldMatrix(true);
 const p=(n,inverse)=>B.Vector3.TransformCoordinates(m(n).getTranslation(),inverse);
 const rotate=(n,from,to,space)=>{
  const toLocal=space.multiply(m(n).clone().invert());
  const f=B.Vector3.TransformNormal(from,toLocal).normalize();
  const t=B.Vector3.TransformNormal(to,toLocal).normalize();
  const delta=B.Quaternion.Identity();B.Quaternion.FromUnitVectorsToRef(f,t,delta);
  n.rotationQuaternion.multiplyInPlace(delta).normalize();
 };
 const restoreRotation=(n,target)=>{
  const local=target.multiply(m(n.parent).clone().invert());
  const q=B.Quaternion.Identity(), scale=B.Vector3.One();
  if(local.decompose(scale,q))n.rotationQuaternion.copyFrom(q);
 };
 const correct=(height,phase)=>{
  if(!Number.isFinite(height))return;
  const space=m(slot).clone(), inv=space.clone().invert();
  const a=p(upper,inv),b=p(fore,inv),c=p(hand,inv), plate=p(shield,inv);
  // The bundle also contains detached source bind-only nodes bearing the same
  // names. Only coincident animated palettes receive corrections.
  const twins=chain.map(nodes=>nodes.slice(1).filter(n=>B.Vector3.DistanceSquared(p(n,inv),p(nodes[0],inv))<1e-8));
  const handBind=m(hand).clone();
  // The already sampled plate origin is the left grip, and the stock clip
  // and height-specific clip have exactly the same hand orientation.
  const grip=plate.subtract(c);
  const rise=phase<.5?phase*2:(1-phase)*2;
  const weight=Math.min(1,rise*1.6)**2;
  const requested=B.Vector3.Lerp(c,new B.Vector3(0,height-standoff.position.z-.143,.21).subtract(grip),weight);
  const inRay=requested.subtract(a),ab=b.subtract(a),bc=c.subtract(b);
  const l1=ab.length(),l2=bc.length(),ray=inRay.length();
  if(l1<.02||l2<.02||ray<.02||weight<=0)return;
  const direction=inRay.scale(1/ray);
  const d=Math.min(l1+l2-.002,Math.max(Math.abs(l1-l2)+.002,ray));
  const end=a.add(direction.scale(d));
  let bend=ab.subtract(direction.scale(B.Vector3.Dot(ab,direction)));
  if(bend.length()<.01)bend=B.Vector3.Cross(direction,B.Axis.Z);
  if(bend.length()<.01)bend=B.Vector3.Cross(direction,B.Axis.Y);
  const along=(l1*l1+d*d-l2*l2)/(2*d),offset=Math.sqrt(Math.max(0,l1*l1-along*along));
  const elbow=a.add(direction.scale(along)).add(bend.normalize().scale(offset));
  rotate(upper,ab,elbow.subtract(a),space);
  const b2=p(fore,inv),c2=p(hand,inv);
  rotate(fore,c2.subtract(b2),end.subtract(b2),space);
  restoreRotation(hand,handBind);
  for(const [i,nodes] of twins.entries())for(const n of nodes)n.rotationQuaternion.copyFrom(chain[i][0].rotationQuaternion);
  const next=p(hand,inv).add(grip);
  const inverseParent=m(shield.parent).clone().invert();
  shield.position.copyFrom(B.Vector3.TransformCoordinates(next,space.multiply(inverseParent)));
  const yawAt=delta=>Math.atan2(delta.x,Math.max(.21,Math.abs(delta.z)))*.35;
  const change=yawAt(next.subtract(a))-yawAt(plate.subtract(a));
  if(Math.abs(change)>1e-7){
   const authored=m(shield).multiply(inv).multiply(B.Matrix.RotationY(change)).multiply(space);
   restoreRotation(shield,authored);
  }
 };
 correct.supportPoint=()=>B.Vector3.TransformCoordinates(new B.Vector3(0,0,standoff.position.z+.143),m(shield));
 return correct;
}
