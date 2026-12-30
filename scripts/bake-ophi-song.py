"""Author Ophi silent singing-gesture initiation and held channel body loop, keeping carried bow.
The project model has no lip morphs, so this does not claim lip-sync or generate audio."""
import copy,json,math,struct,runpy,hashlib,collections,subprocess,sys
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parent.parent;PILOT=ROOT/'assets'/'actors'/'pilot'
BASE_REF=sys.argv[1] if len(sys.argv)>1 else '62296817fa96ddbfeeada2e58e5bca40f3d3f2e4'
H=runpy.run_path(str(ROOT/'scripts'/'bake-elf-bear-maul.py'))
unit,mul,inv,rot,axis,align,read,emit,sample,sha=(H[n] for n in ['unit','mul','inv','rot','axis','align','read','emit','sample','sha'])
T=runpy.run_path(str(ROOT/'scripts'/'bake-templar-spells.py'));quat,nlerp=T['quat'],T['nlerp']
def gitsha(b):return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
def install(path):
 old=subprocess.check_output(['git','-c','safe.directory='+ROOT.as_posix(),'show',BASE_REF+':'+path.relative_to(ROOT).as_posix()],cwd=ROOT);jl=struct.unpack_from('<I',old,12)[0];j=json.loads(old[20:20+jl]);d=bytearray(old[28+jl:]);before=copy.deepcopy(j);prefix=bytes(d);ns=j['nodes'];skin=j['skins'][0];suffix=lambda i:ns[i]['name'].split('-',3)[-1];names={suffix(i):i for i in skin['joints']};parents={c:i for i,n in enumerate(ns) for c in n.get('children',[])}
 assert not any(a['name'].startswith('CT2_Ophi_Song') for a in j['animations'])
 def acc(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];off=v.get('byteOffset',0)+a.get('byteOffset',0);return np.ndarray((a['count'],w),dtype='<f4',buffer=d,offset=off,strides=(v.get('byteStride',4*w),4)).astype(float)
 idle=next(a for a in j['animations'] if a['name']=='Idle');shot=next(a for a in j['animations'] if a['name']=='Shot')
 base={(c['target']['node'],c['target']['path']):acc(idle['samplers'][c['sampler']]['output'])[0] for c in idle['channels'] if c['target']['path']!='weights'}
 pose=copy.deepcopy(base)
 def world(i):
  if i is None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(parents.get(i));n=ns[i];get=lambda k,v:np.asarray(pose.get((i,k),n.get(k,v)));return p+rot(q,s*get('translation',[0]*3)),unit(mul(q,get('rotation',[0,0,0,1]))),s*get('scale',[1]*3)
 def pos(i):return world(i)[0]
 def wrot(i,q):pose[i,'rotation']=unit(mul(inv(world(parents.get(i))[1]),q))
 def turn(i,q):wrot(i,mul(q,world(i)[1]))
 def aim(i,c,target):turn(i,align(pos(c)-pos(i),target-pos(i)))
 u,e,w,head,neck,spine=map(names.get,['upperarm_r','lowerarm_r','hand_r','Head','neck_01','spine_03'])
 foot=[names[x] for x in ('foot_l','foot_r')];left=names['hand_l']
 rest={i:pos(i) for i in [u,e,w,head,left,*foot]};rq=world(w)[1]
 A=np.linalg.norm(rest[e]-rest[u]);B=np.linalg.norm(rest[w]-rest[e]);v=unit(rest[w]-rest[u]);bend=rest[e]-rest[u];bend=unit(bend-v*np.dot(bend,v))
 fingers=[i for n,i in names.items() if any(n.startswith(x+'_') for x in ('index','middle','ring','pinky','thumb')) and n.endswith('_r') and 'leaf' not in n]
 idx,pinky=names['index_01_r'],names['pinky_01_r'];middle=names['middle_03_r'];across=unit(pos(idx)-pos(pinky));forward=unit(pos(middle)-pos(names['middle_01_r']));forward=unit(forward-across*np.dot(across,forward));normal=unit(np.cross(across,forward));base_hand=np.column_stack([across,forward,normal])
 def opened(i):
  c=next(c for c in shot['channels'] if c['target']=={'node':i,'path':'rotation'});s=shot['samplers'][c['sampler']];t=acc(s['input'])[:,0];v=acc(s['output']);return v[np.argmin(abs(t-.76*t[-1]))]
 def getbase(i,k):return np.asarray(base.get((i,k),ns[i].get(k,{'rotation':[0,0,0,1],'translation':[0,0,0],'scale':[1,1,1]}[k])))
 selected=[u,e,w,head,neck,spine]+fingers
 duplicate={}
 # Several exact skeleton copies support attached clothing/hair in the baked
 # native export. Apply the SAME local quaternion delta to their matching joint.
 for i in selected:
  n=suffix(i);ps=suffix(parents[i]) if i in parents else None
  duplicate[i]=[k for k in range(len(ns)) if suffix(k)==n and k in parents and suffix(parents[k])==ps and (k,'rotation') in base]
  assert i in duplicate[i] and len(duplicate[i])>=2,(n,duplicate[i])
 def ik(target):
  shoulder=pos(u);vec=target-shoulder;D=np.linalg.norm(vec);v=unit(vec);assert abs(A-B)+.02<D<A+B-.02,(D,A+B,target)
  pole=unit(bend+np.array([-.30,-.05,-.20]));pole=unit(pole-v*np.dot(pole,v));proj=(A*A-B*B+D*D)/(2*D);elbow=shoulder+v*proj+pole*math.sqrt(A*A-proj*proj)
  aim(u,e,elbow);aim(e,w,target);return float(np.linalg.norm(pos(w)-target))
 heart=np.array([.07,-.15,-.405]);openhand=np.array([-.12,-.14,-.405]);restOffset=rest[w]-rest[u];startKeys=[(0,restOffset),(.22,[-.25,-.28,.02]),(.55,[-.25,-.18,-.25]),(.85,heart),(1,heart)]
 cache={}
 def key(kind,values):return kind,np.asarray(values,dtype='<f4').tobytes()
 for a in j['animations']:
  for s in a['samplers']:
   for i in (s['input'],s['output']):
    t=j['accessors'][i]['type'];cache.setdefault(key(t,acc(i)),i)
 def add(vals,kind):
  a=np.asarray(vals,dtype='<f4');k=key(kind,a)
  if k in cache:return cache[k]
  d.extend(b'\0'*((-len(d))%4));vi=len(j['bufferViews']);raw=a.tobytes();j['bufferViews'].append({'buffer':0,'byteOffset':len(d),'byteLength':len(raw)});d.extend(raw);ac={'bufferView':vi,'componentType':5126,'count':len(a),'type':kind}
  if kind=='SCALAR':ac.update(min=[float(a.min())],max=[float(a.max())])
  j['accessors'].append(ac);cache[k]=len(j['accessors'])-1;return cache[k]
 reports=[]
 for name,duration in [('CT2_Ophi_SongStart',1.15),('CT2_Ophi_SongLoop',2.2)]:
  loop=name.endswith('Loop');count=66 if loop else 36;phases=np.linspace(0,1,count+1);metrics=[]
  tracks={k:[] for k in base}
  for phase in phases:
   pose=copy.deepcopy(base)
   breathe=math.sin(2*math.pi*phase) if loop else 0
   active=1 if loop else phase*phase*(3-2*phase)
   opening=(.5-.5*math.cos(2*math.pi*phase)) if loop else 0
   if active:
    # Gentle upper-chest inhale and upturned head convey singing posture.
    turn(spine,axis([1,0,0],math.radians(-1.5)*breathe))
    turn(neck,axis([1,0,0],math.radians(5)*active))
    turn(head,mul(axis([0,1,0],math.radians(3)*breathe),axis([1,0,0],math.radians(4)*active)))
    target=pos(u)+(heart*(1-opening)+openhand*opening if loop else sample(startKeys,phase))
    err=ik(target)
    N=unit([0,.55-.40*opening,.835-1.72*opening]);F=unit(np.array([0,1,0])-N*np.dot(N,[0,1,0]));Aaxis=unit(np.cross(F,N));desired=np.column_stack([Aaxis,F,N])
    wrot(w,nlerp(rq,mul(quat(desired@base_hand.T),rq),active))
    for i in fingers:pose[i,'rotation']=nlerp(getbase(i,'rotation'),opened(i),active*(.75+.15*opening))
    # Copy the local delta onto matching exact duplicate armature joints, not
    # independently retargeting equipment/mesh roots.
    for i,dups in duplicate.items():
     delta=mul(pose.get((i,'rotation'),getbase(i,'rotation')),inv(getbase(i,'rotation')))
     for k in dups:
      if k!=i:pose[k,'rotation']=unit(mul(delta,getbase(k,'rotation')))
   else:err=0
   for i,k in tracks:tracks[i,k].append(np.asarray(pose.get((i,k),getbase(i,k))))
   metrics.append(dict(phase=float(phase),hand=pos(w).tolist(),head=pos(head).tolist(),bowHand=pos(left).tolist(),wristError=err,footDrift=max(float(np.linalg.norm(pos(i)-rest[i])) for i in foot)))
  assert max(m['wristError'] for m in metrics)<1e-5 and max(m['footDrift'] for m in metrics)<1e-6
  if loop:assert np.linalg.norm(np.asarray(metrics[0]['hand'])-metrics[-1]['hand'])<1e-6
  full=add(phases*duration,'SCALAR');constant=add([0,duration],'SCALAR');a={'name':name,'channels':[],'samplers':[]};samplers={}
  for ic in idle['channels']:
   target=ic['target'];node=target['node'];k=target['path']
   if k=='weights':
    sa=idle['samplers'][ic['sampler']];assert j['accessors'][sa['input']]['count']==2 and np.max(abs(acc(sa['output'])))<1e-8;ti=constant;oi=sa['output']
   else:
    arr=np.asarray(tracks[node,k],dtype=float)
    if k=='rotation':
     arr=np.array([unit(q) for q in arr])
     for i in range(1,len(arr)):
      if np.dot(arr[i],arr[i-1])<0:arr[i]*=-1
    fixed=np.max(abs(arr-arr[0]))<1e-7;ti=constant if fixed else full;oi=add(arr[[0,-1]] if fixed else arr,'VEC4' if k=='rotation' else 'VEC3')
   pair=ti,oi
   if pair not in samplers:samplers[pair]=len(a['samplers']);a['samplers'].append({'input':ti,'output':oi,'interpolation':'LINEAR'})
   a['channels'].append({'sampler':samplers[pair],'target':dict(target)})
  j['animations'].append(a);reports.append(dict(name=name,channels=len(a['channels']),samplers=len(a['samplers']),duration=duration,maxFootDrift=max(m['footDrift'] for m in metrics),maxWristError=max(m['wristError'] for m in metrics),samples=metrics))
 for key in ('nodes','meshes','skins','textures','materials','images','scenes'):assert j.get(key)==before.get(key),key
 assert bytes(d[:len(prefix)])==prefix
 new=emit(path,j,d);return dict(file=path.name,oldBytes=len(old),newBytes=len(new),delta=len(new)-len(old),oldSHA256=sha(old),newSHA256=sha(new),oldSha1=gitsha(old),newSha1=gitsha(new),oldChannels=sum(len(a['channels']) for a in before['animations']),newChannels=sum(len(a['channels']) for a in j['animations']),meshCount=len(j['meshes']),skinCount=len(j['skins']),materialCount=len(j['materials']),textureCount=len(j['textures']),clips=reports)
if __name__=='__main__':
 rows=[install(p) for p in sorted(PILOT.glob('ophi-integrated*.glb'))];(ROOT/'handoff'/'elf_song_asset_report.json').write_text(json.dumps(rows,indent=2))
 for r in rows:print(r['file'],r['delta'],[(c['name'],c['channels'],c['maxFootDrift'],c['maxWristError']) for c in r['clips']])
