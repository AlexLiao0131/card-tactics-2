"""Author two distinct staff rituals with existing right-hand grip and real crown socket."""
import copy,json,math,struct,runpy,subprocess,sys
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parent.parent;PILOT=ROOT/'assets'/'actors'/'pilot'
BASE_REF=sys.argv[1] if len(sys.argv)>1 else 'dc91494eb0670c147a221c42d19b8d77ebcb7cbc'
H=runpy.run_path(str(ROOT/'scripts'/'bake-elf-bear-maul.py'))
unit,mul,inv,rot,axis,align,read,emit,sample,sha=(H[n] for n in ['unit','mul','inv','rot','axis','align','read','emit','sample','sha'])
def install(path):
 old=subprocess.check_output(['git','-c','safe.directory='+ROOT.as_posix(),'show',BASE_REF+':'+path.relative_to(ROOT).as_posix()],cwd=ROOT);jl=struct.unpack_from('<I',old,12)[0];j=json.loads(old[20:20+jl]);d=bytearray(old[28+jl:]);before=copy.deepcopy(j);prefix=bytes(d);ns=j['nodes'];skin=j['skins'][0];names={ns[i]['name']:i for i in skin['joints']};parents={c:i for i,n in enumerate(ns) for c in n.get('children',[])}
 for name in ['church_royal_saint_staff','staff crown socket']:names[name]=next(i for i,n in enumerate(ns) if n['name']==name)
 assert len(skin['joints'])==65 and not any(a['name'].startswith('CT2_Saint_') for a in j['animations'])
 def acc(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];return np.ndarray((a['count'],w),dtype='<f4',buffer=bytes(d),offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',4*w),4)).astype(float)
 idle=next(a for a in j['animations'] if a['name']=='Idle_Loop');base={(c['target']['node'],c['target']['path']):acc(idle['samplers'][c['sampler']]['output'])[0] for c in idle['channels']}
 pose=copy.deepcopy(base)
 def world(i):
  if i is None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(parents.get(i));n=ns[i];get=lambda k,v:np.asarray(pose.get((i,k),n.get(k,v)));return p+rot(q,s*get('translation',[0]*3)),unit(mul(q,get('rotation',[0,0,0,1]))),s*get('scale',[1]*3)
 def pos(i):return world(i)[0]
 def wrot(i,q):pose[i,'rotation']=unit(mul(inv(world(parents.get(i))[1]),q))
 def turn(i,q):wrot(i,mul(q,world(i)[1]))
 def aim(i,c,target):turn(i,align(pos(c)-pos(i),target-pos(i)))
 r=[names[x] for x in ('upperarm_r','lowerarm_r','hand_r')];l=[names[x] for x in ('upperarm_l','lowerarm_l','hand_l')];staff,crown=map(names.get,['church_royal_saint_staff','staff crown socket']);foot=[names[x] for x in ('foot_l','foot_r')]
 rest={i:pos(i) for i in r+l+[staff,crown]+foot};rq=world(r[2])[1];lq=world(l[2])[1]
 axis0=unit(rest[crown]-rest[staff]);grip=float(np.linalg.norm(rest[staff]-rest[r[2]]))
 assert parents[staff]==r[2]
 def lengths(chain):
  u,e,w=chain;A=np.linalg.norm(rest[e]-rest[u]);B=np.linalg.norm(rest[w]-rest[e]);v=unit(rest[w]-rest[u]);b=rest[e]-rest[u];return A,B,unit(b-v*np.dot(b,v))
 rl,ll=lengths(r),lengths(l)
 def ik(chain,length,target,pole_delta):
  u,e,w=chain;A,B,pole=length;shoulder=pos(u);v=unit(target-shoulder);D=np.linalg.norm(target-shoulder)
  assert abs(A-B)+.012<D<A+B-.012,(chain,D,A+B,target)
  pole=unit(pole+np.asarray(pole_delta));pole=unit(pole-v*np.dot(pole,v));proj=(A*A-B*B+D*D)/(2*D);elbow=shoulder+v*proj+pole*math.sqrt(A*A-proj*proj)
  aim(u,e,elbow);aim(e,w,target);return float(np.linalg.norm(pos(w)-target))
 def add(ar,kind):
  a=np.asarray(ar,dtype='<f4');d.extend(b'\0'*((-len(d))%4));vi=len(j['bufferViews']);raw=a.tobytes();j['bufferViews'].append({'buffer':0,'byteOffset':len(d),'byteLength':len(raw)});d.extend(raw);ac={'bufferView':vi,'componentType':5126,'count':len(a),'type':kind}
  if kind=='SCALAR':ac.update(min=[float(a.min())],max=[float(a.max())])
  j['accessors'].append(ac);return len(j['accessors'])-1
 reports=[]
 for name in ['CT2_Saint_Judgement','CT2_Saint_Sanctuary']:
  area=name.endswith('Sanctuary');duration=1.4 if area else 1.05
  safe_hand=[-.46,1.18,-.13];safe_axis=[.25,.963,.10]
  if area:
   right=[(0,safe_hand),(.18,[-.46,1.31,-.08]),(.36,[-.44,1.52,-.05]),(.56,[-.40,1.65,-.07]),(.75,[-.45,1.40,-.06]),(1,safe_hand)]
   direction=[(0,safe_axis),(.18,[.25,.96,.10]),(.36,[.16,.98,.08]),(.56,[.12,.99,0]),(.75,[.20,.98,.04]),(1,safe_axis)]
   left=[(0,rest[l[2]]),(.18,[.32,1.18,.08]),(.36,[.40,1.37,.18]),(.56,[.38,1.49,.20]),(.75,[.31,1.20,.14]),(1,rest[l[2]])]
  else:
   right=[(0,safe_hand),(.18,[-.48,1.30,-.07]),(.30,[-.48,1.38,-.03]),(.54,[-.43,1.30,.16]),(.76,[-.46,1.26,.06]),(1,safe_hand)]
   direction=[(0,safe_axis),(.18,[.28,.96,.05]),(.30,[.32,.88,.30]),(.54,[.36,.58,.73]),(.76,[.32,.88,.34]),(1,safe_axis)];left=None
  phases=np.linspace(0,1,51);targets=set(base)|{(i,'rotation') for i in r+l};tracks={k:[] for k in targets};metrics=[]
  for phase in phases:
   pose=copy.deepcopy(base);target=sample(right,phase);err=0
   err=ik(r,rl,target,[-.2,0,0]);wrot(r[2],mul(align(axis0,unit(sample(direction,phase))),rq))
   if left and 0<phase<1:
    lt=sample(left,phase);err=max(err,ik(l,ll,lt,[.15,0,0]));wrot(l[2],mul(axis([0,0,1],math.radians(-20)*math.sin(math.pi*phase)),lq))
   for i,k in targets:
    fallback={'rotation':[0,0,0,1],'translation':[0,0,0],'scale':[1,1,1]}[k];tracks[i,k].append(np.asarray(pose.get((i,k),ns[i].get(k,fallback))))
   p,q,s=world(staff);bottom=p+rot(q,s*np.array([0,-.68,0]));metrics.append(dict(phase=float(phase),crown=pos(crown).tolist(),staffBottom=bottom.tolist(),hand=pos(r[2]).tolist(),gripDistance=float(np.linalg.norm(pos(staff)-pos(r[2]))),wristError=err,footDrift=max(float(np.linalg.norm(pos(i)-rest[i])) for i in foot)))
  assert max(m['footDrift'] for m in metrics)<1e-6 and max(m['wristError'] for m in metrics)<1e-5
  assert max(abs(m['gripDistance']-grip) for m in metrics)<1e-6
  assert min(m['staffBottom'][1] for m in metrics)>.05
  hit=max(metrics,key=lambda m:m['crown'][1 if area else 2])
  assert hit['crown'][1 if area else 2]-metrics[0]['crown'][1 if area else 2]>(.30 if area else .48)
  assert metrics[0]['hand']==metrics[-1]['hand']
  full=add(phases*duration,'SCALAR');constant=add([0,duration],'SCALAR');clip={'name':name,'channels':[],'samplers':[]}
  for (idx,k),seq in sorted(tracks.items()):
   arr=np.asarray(seq,dtype=float)
   if k=='rotation':
    arr=np.array([unit(q) for q in arr])
    for i in range(1,len(arr)):
     if np.dot(arr[i],arr[i-1])<0:arr[i]*=-1
   fixed=np.max(abs(arr-arr[0]))<1e-7;oi=add(arr[[0,-1]] if fixed else arr,'VEC4' if k=='rotation' else 'VEC3');si=len(clip['samplers']);clip['samplers'].append({'input':constant if fixed else full,'output':oi,'interpolation':'LINEAR'});clip['channels'].append({'sampler':si,'target':{'node':idx,'path':k}})
  j['animations'].append(clip);reports.append(dict(name=name,channels=len(clip['channels']),duration=duration,rest=metrics[0],contact=hit,maxFootDrift=max(m['footDrift'] for m in metrics),maxWristError=max(m['wristError'] for m in metrics),samples=metrics))
 for key in ('nodes','meshes','skins','textures','materials','images','scenes'):assert j.get(key)==before.get(key),key
 assert bytes(d[:len(prefix)])==prefix
 new=emit(path,j,d)
 return dict(file=path.name,oldBytes=len(old),newBytes=len(new),delta=len(new)-len(old),oldSHA256=sha(old),newSHA256=sha(new),jointCount=65,clips=reports)
if __name__=='__main__':
 rows=[install(PILOT/f'church_saint{s}.glb') for s in ['','-mobile512','-mobile512-rgba','-uastc']]
 (ROOT/'handoff'/'saint_ritual_asset_report.json').write_text(json.dumps(rows,indent=2))
 for row in rows:print(row['file'],row['delta'],[(x['name'],x['contact']['phase'],x['contact']['crown'],x['maxFootDrift'],x['maxWristError']) for x in row['clips']])
