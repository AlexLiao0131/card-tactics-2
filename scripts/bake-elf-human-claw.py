"""Author the human shapeshifter's open-finger claw rake, on its existing bare hands."""
import copy, hashlib, json, math, struct, runpy
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parent.parent
PILOT=ROOT/'assets'/'actors'/'pilot'
H=runpy.run_path(str(ROOT/'scripts'/'bake-elf-bear-maul.py'))
unit,mul,inv,rot,axis,align,read,emit,sample,sha=(H[n] for n in ['unit','mul','inv','rot','axis','align','read','emit','sample','sha'])
CLIP='CT2_Elf_HumanClaw'
def install(path):
 old,j,d=read(path);before=copy.deepcopy(j);prefix=bytes(d);ns=j['nodes'];skin=j['skins'][0];names={ns[i]['name']:i for i in skin['joints']};parents={c:i for i,n in enumerate(ns) for c in n.get('children',[])}
 assert len(names)==65 and not any(a['name']==CLIP for a in j['animations'])
 def acc(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']];dtype=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]);width=dtype.itemsize*w
  ar=np.ndarray((a['count'],w),dtype=dtype,buffer=bytes(d),offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',width),dtype.itemsize)).astype(float)
  if a.get('normalized'):ar/=np.iinfo(dtype).max
  return ar
 idle=next(a for a in j['animations'] if a['name']=='Melee_Unarmed_Idle')
 base={(c['target']['node'],c['target']['path']):acc(idle['samplers'][c['sampler']]['output'])[0] for c in idle['channels']}
 pose=copy.deepcopy(base)
 def world(i):
  if i is None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(parents.get(i));n=ns[i];g=lambda k,v:np.asarray(pose.get((i,k),n.get(k,v)))
  return p+rot(q,s*g('translation',[0,0,0])),unit(mul(q,g('rotation',[0,0,0,1]))),s*g('scale',[1,1,1])
 def wrot(i,q):pose[i,'rotation']=unit(mul(inv(world(parents.get(i))[1]),q))
 def turn(i,q):wrot(i,mul(q,world(i)[1]))
 def pos(i):return world(i)[0]
 def aim(i,c,target):turn(i,align(pos(c)-pos(i),target-pos(i)))
 u,l,w,spine,head=map(names.get,['upperarm_r','lowerarm_r','hand_r','spine_03','Head'])
 support=[names['foot_l'],names['foot_r']]
 rest={i:pos(i) for i in [u,l,w,*support]};wq=world(w)[1]
 finger_names=['index','middle','ring','pinky']
 fingers=[[names[f'{name}_{n}_r'] for n in ('01','02','03')]+[names[f'{name}_04_leaf_r']] for name in finger_names]
 index,pinky=fingers[0],fingers[-1]
 finger_dir=unit(pos(index[2])-pos(index[0]))
 A=np.linalg.norm(rest[l]-rest[u]);B=np.linalg.norm(rest[w]-rest[l]);assert .47<A+B<.52
 bend=rest[l]-rest[u];direction=unit(rest[w]-rest[u]);bend=unit(bend-direction*np.dot(bend,direction))
 # Human-form standing elf reaches with open hooked fingers, rakes down/across,
 # and recovers to its own unarmed starting pose. No fist-punch source clip.
 hand_keys=[(0,rest[w]),(.16,[-.44,1.27,-.05]),(.32,[-.54,1.32,.12]),(.54,[-.06,1.24,.44]),(.69,[.08,1.08,.28]),(.86,[-.35,1.10,.23]),(1,rest[w])]
 dir_keys=[(0,finger_dir),(.16,[-.4,.15,.9]),(.32,[-.6,.1,.8]),(.54,[.18,-.20,.96]),(.69,[.48,-.55,.65]),(.86,[.15,-.15,.9]),(1,finger_dir)]
 bend_keys=[(0,[0]),(.16,[.6]),(.32,[.85]),(.54,[1]),(.69,[.8]),(.86,[.3]),(1,[0])]
 frames=np.linspace(0,1,51);duration=1.1
 targets=set(base)|{(i,'rotation') for i in [u,l,w,spine,head,*[x for ff in fingers for x in ff[:-1]]]}
 tracks={k:[] for k in targets};metrics=[]
 ibm=acc(skin['inverseBindMatrices']);fids=set([w]+[i for f in fingers for i in f]);fjoint=[skin['joints'].index(i) for i in fids];handsets=[]
 for node in ns:
  if node.get('skin')!=0:continue
  for prim in j['meshes'][node['mesh']]['primitives']:
   at=prim['attributes'];v=acc(at['POSITION']);joints=acc(at['JOINTS_0']).astype(int);wt=acc(at['WEIGHTS_0']);mask=np.sum(wt*np.isin(joints,fjoint),axis=1)>.75
   if np.any(mask):handsets.append((v[mask],joints[mask],wt[mask]))
 assert handsets
 def mat(i):
  p,q,s=world(i);m=np.eye(4);m[:3,:3]=np.column_stack([rot(q,np.eye(3)[k])*s[k] for k in range(3)]);m[:3,3]=p;return m
 def hand_mesh():
  ms=np.array([mat(k)@ibm[i].reshape(4,4).T for i,k in enumerate(skin['joints'])]);out=[]
  for v,idx,wt in handsets:
   hv=np.c_[v,np.ones(len(v))];out.extend(np.sum(np.einsum('nvij,nj->nvi',ms[idx],hv)*wt[:,:,None],axis=1)[:,:3])
  return np.asarray(out)
 for phase in frames:
  pose=copy.deepcopy(base)
  target=sample(hand_keys,phase)
  if 0<phase<1:
   wind=math.sin(math.pi*phase);turn(spine,axis([0,1,0],math.radians(12)*wind));turn(head,axis([0,1,0],math.radians(-6)*wind))
   shoulder=pos(u);target+=shoulder-rest[u];D=np.linalg.norm(target-shoulder)
   assert abs(A-B)+.02<D<A+B-.015,(phase,D,A+B)
   v=unit(target-shoulder);pole=unit(bend+np.array([-.20,-.12,0])*wind);pole=unit(pole-v*np.dot(pole,v));proj=(A*A-B*B+D*D)/(2*D);elbow=shoulder+v*proj+pole*math.sqrt(A*A-proj*proj)
   aim(u,l,elbow);aim(l,w,target);wanted=unit(sample(dir_keys,phase));wrot(w,mul(align(finger_dir,wanted),wq))
   strength=sample(bend_keys,phase)[0]
   # Palm normal toward thumb/palm interior; each real knuckle bends to hook,
   # never closing the hand into the pre-existing Punch_A clenched fist.
   across=unit(pos(index[0])-pos(pinky[0]));forward=unit(pos(index[2])-pos(index[0]));normal=unit(np.cross(across,forward))
   for f in fingers:
    for i,(jnt,child) in enumerate(zip(f,f[1:])):
     delta=unit(pos(child)-pos(jnt));hinge=np.cross(delta,normal)
     if np.linalg.norm(hinge)>1e-6:turn(jnt,axis(hinge,math.radians([15,27,20][i])*strength))
  for i,k in targets:
   fallback={'rotation':[0,0,0,1],'translation':[0,0,0],'scale':[1,1,1]}[k];tracks[i,k].append(np.asarray(pose.get((i,k),ns[i].get(k,fallback))))
  tip=hand_mesh();tipbone=[pos(f[-1]) for f in fingers];angles=[]
  for f in fingers:angles.append(math.degrees(math.acos(np.clip(np.dot(unit(pos(f[1])-pos(f[0])),unit(pos(f[2])-pos(f[1]))),-1,1))))
  metrics.append(dict(phase=float(phase),hand=pos(w).tolist(),frontTip=tip[np.argmax(tip[:,2])].tolist(),fingerTips=[x.tolist() for x in tipbone],fingerBends=angles,supportDrift=max(float(np.linalg.norm(pos(i)-rest[i])) for i in support),wristError=float(np.linalg.norm(pos(w)-target)),handMinY=float(tip[:,1].min())))
 assert max(m['supportDrift'] for m in metrics)<1e-6
 assert max(m['wristError'] for m in metrics)<1e-5
 assert min(m['handMinY'] for m in metrics)>.75
 hit=max(metrics,key=lambda m:m['frontTip'][2]);assert hit['frontTip'][2]-metrics[0]['frontTip'][2]>.25
 assert max(hit['fingerBends'])>18
 assert np.linalg.norm(np.asarray(hit['fingerTips'][0])-np.asarray(hit['fingerTips'][-1]))>.04
 assert metrics[-1]['hand']==metrics[0]['hand']
 def add(ar,kind):
  a=np.asarray(ar,dtype='<f4');d.extend(b'\0'*((-len(d))%4));vi=len(j['bufferViews']);raw=a.tobytes();j['bufferViews'].append({'buffer':0,'byteOffset':len(d),'byteLength':len(raw)});d.extend(raw);ac={'bufferView':vi,'componentType':5126,'count':len(a),'type':kind}
  if kind=='SCALAR':ac.update(min=[float(a.min())],max=[float(a.max())])
  j['accessors'].append(ac);return len(j['accessors'])-1
 full=add(frames*duration,'SCALAR');constant=add([0,duration],'SCALAR')
 clip={'name':CLIP,'channels':[],'samplers':[]}
 for (idx,kind),seq in sorted(tracks.items()):
  arr=np.asarray(seq,dtype=float)
  if kind=='rotation':
   arr=np.array([unit(q) for q in arr])
   for k in range(1,len(arr)):
    if np.dot(arr[k],arr[k-1])<0:arr[k]*=-1
  is_const=np.max(abs(arr-arr[0]))<1e-7
  ci=add(arr[[0,-1]] if is_const else arr,'VEC4' if kind=='rotation' else 'VEC3')
  si=len(clip['samplers']);clip['samplers'].append({'input':constant if is_const else full,'output':ci,'interpolation':'LINEAR'})
  clip['channels'].append({'sampler':si,'target':{'node':idx,'path':kind}})
 j['animations'].append(clip)
 for key in ('nodes','meshes','skins','materials','textures','images','scenes'):assert j.get(key)==before.get(key),key
 assert bytes(d[:len(prefix)])==prefix
 result=emit(path,j,d)
 return dict(file=path.name,oldBytes=len(old),newBytes=len(result),delta=len(result)-len(old),oldSHA256=sha(old),newSHA256=sha(result),joints=65,channels=len(clip['channels']),duration=duration,sampleCount=len(frames),rest=metrics[0],contact=hit,maxSupportDrift=max(m['supportDrift'] for m in metrics),maxWristError=max(m['wristError'] for m in metrics),samples=metrics)
if __name__=='__main__':
 rows=[install(PILOT/f'elf_shapeshifter{s}.glb') for s in ['','-mobile512','-mobile512-rgba','-uastc']]
 (ROOT/'handoff'/'elf_human_claw_asset_report.json').write_text(json.dumps(rows,indent=2));print(json.dumps([{k:v for k,v in x.items() if k!='samples'} for x in rows],indent=2))
