"""Distinct sword-bearing holy guard, support blessing, and holy bolt; preserve real hilt grip."""
import copy,json,math,struct,runpy
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parent.parent;PILOT=ROOT/'assets'/'actors'/'pilot'
H=runpy.run_path(str(ROOT/'scripts'/'bake-elf-bear-maul.py'))
unit,mul,inv,rot,axis,align,read,emit,sample,sha=(H[n] for n in ['unit','mul','inv','rot','axis','align','read','emit','sample','sha'])
def quat(m):
 t=np.trace(m)
 if t>0:
  s=math.sqrt(t+1)*2;v=[(m[2,1]-m[1,2])/s,(m[0,2]-m[2,0])/s,(m[1,0]-m[0,1])/s,s/4]
 else:
  i=int(np.argmax(np.diag(m)));j=(i+1)%3;k=(i+2)%3;s=math.sqrt(max(1e-12,1+m[i,i]-m[j,j]-m[k,k]))*2;v=[0.,0.,0.,(m[k,j]-m[j,k])/s];v[i]=s/4;v[j]=(m[j,i]+m[i,j])/s;v[k]=(m[k,i]+m[i,k])/s
 return unit(v)
def nlerp(a,b,t):
 a,b=np.array(a),np.array(b);b=-b if np.dot(a,b)<0 else b;return unit(a*(1-t)+b*t)
def install(path,id):
 old,j,d=read(path);before=copy.deepcopy(j);prefix=bytes(d);ns=j['nodes'];skin=j['skins'][0];names={ns[i]['name']:i for i in skin['joints']};parents={c:i for i,n in enumerate(ns) for c in n.get('children',[])}
 gear=next(i for i,n in enumerate(ns) if n['name']=='gear-broad')
 assert len(skin['joints'])==65 and not any(a['name'].startswith('CT2_Templar_') for a in j['animations'])
 def acc(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];return np.ndarray((a['count'],w),dtype='<f4',buffer=bytes(d),offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',4*w),4)).astype(float)
 idle=next(a for a in j['animations'] if a['name']==('Melee_2H_Idle' if id.endswith('_hero') else 'CT2_ReadyGround'))
 base={(c['target']['node'],c['target']['path']):acc(idle['samplers'][c['sampler']]['output'])[0] for c in idle['channels']}
 pose=copy.deepcopy(base)
 def world(i):
  if i is None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(parents.get(i));n=ns[i];get=lambda k,v:np.asarray(pose.get((i,k),n.get(k,v)));return p+rot(q,s*get('translation',[0]*3)),unit(mul(q,get('rotation',[0,0,0,1]))),s*get('scale',[1]*3)
 def pos(i):return world(i)[0]
 def wrot(i,q):pose[i,'rotation']=unit(mul(inv(world(parents.get(i))[1]),q))
 def turn(i,q):wrot(i,mul(q,world(i)[1]))
 def aim(i,c,target):turn(i,align(pos(c)-pos(i),target-pos(i)))
 r=[names[x] for x in ('upperarm_r','lowerarm_r','hand_r')];l=[names[x] for x in ('upperarm_l','lowerarm_l','hand_l')];foot=[names[x] for x in ('foot_l','foot_r')];spine=names['spine_03']
 rest={i:pos(i) for i in r+l+[gear]+foot};rq=world(r[2])[1];lq=world(l[2])[1]
 sword_rel=unit(mul(inv(rq),world(gear)[1]));grip=float(np.linalg.norm(rest[gear]-rest[r[2]]));assert parents[gear]==r[2]
 idx,pinky=names['index_01_l'],names['pinky_01_l'];middle=names['middle_03_l'];across=unit(pos(idx)-pos(pinky));forward=unit(pos(middle)-pos(names['middle_01_l']));forward=unit(forward-across*np.dot(across,forward));normal=unit(np.cross(across,forward));base_hand=np.column_stack([across,forward,normal])
 fingers=[i for n,i in names.items() if any(n.startswith(x+'_') for x in ('index','middle','ring','pinky','thumb')) and n.endswith('_l') and not 'leaf' in n]
 def lengths(chain):
  u,e,w=chain;A=np.linalg.norm(rest[e]-rest[u]);B=np.linalg.norm(rest[w]-rest[e]);v=unit(rest[w]-rest[u]);p=rest[e]-rest[u];return A,B,unit(p-v*np.dot(p,v))
 rl,ll=lengths(r),lengths(l)
 def ik(chain,length,target,pole_delta):
  u,e,w=chain;A,B,pole=length;shoulder=pos(u);v=unit(target-shoulder);D=np.linalg.norm(target-shoulder)
  assert abs(A-B)+.012<D<A+B-.02,(id,chain,D,A+B,target)
  pole=unit(pole+np.asarray(pole_delta));pole=unit(pole-v*np.dot(pole,v));proj=(A*A-B*B+D*D)/(2*D);elbow=shoulder+v*proj+pole*math.sqrt(A*A-proj*proj)
  aim(u,e,elbow);aim(e,w,target);return float(np.linalg.norm(pos(w)-target))
 def add(a,kind):
  a=np.asarray(a,dtype='<f4');d.extend(b'\0'*((-len(d))%4));i=len(j['bufferViews']);raw=a.tobytes();j['bufferViews'].append({'buffer':0,'byteOffset':len(d),'byteLength':len(raw)});d.extend(raw);ac={'bufferView':i,'componentType':5126,'count':len(a),'type':kind}
  if kind=='SCALAR':ac.update(min=[float(a.min())],max=[float(a.max())])
  j['accessors'].append(ac);return len(j['accessors'])-1
 reports=[]
 clips=['CT2_Templar_HolyGuard','CT2_Templar_Blessing'] if id.endswith('_hero') else ['CT2_Templar_HolyBolt']
 for name in clips:
  guard=name.endswith('HolyGuard');heal=name.endswith('Blessing');duration=1.2 if guard or heal else 1.05
  rest_r=[-.28,-.25,.18];rest_l=[.23,-.25,.12]
  rkeys=[(0,rest_r),(.20,[-.30,-.18,.18]),(.54,[-.31,-.14 if guard else -.22,.20]),(.78,[-.30,-.20,.18]),(1,rest_r)]
  peak=[.13,-.035,.31] if guard else [.17,-.16,.34] if heal else [.135,-.045,.38]
  lkeys=[(0,rest_l),(.19,[.22,-.15,.18]),(.34,[.18,-.06,.24]),(.54,peak),(.72,[.18,-.10,.28]),(1,rest_l)]
  swordkeys=[(0,[.10,.985,.08]),(.25,[.07,.99,.08]),(.54,[.04,.98,.18] if guard else [.1,.985,.08]),(1,[.10,.985,.08])]
  phases=np.linspace(0,1,51);tracks={k:[] for k in (set(base)|{(i,'rotation') for i in r+l+fingers+[spine]})};metrics=[]
  for phase in phases:
   pose=copy.deepcopy(base);turn(spine,axis([0,1,0],math.radians(4)*math.sin(math.pi*phase)))
   rt=pos(r[0])+sample(rkeys,phase);lt=pos(l[0])+sample(lkeys,phase)
   err=max(ik(r,rl,rt,[-.15,0,0]),ik(l,ll,lt,[.15,0,0]))
   Y=unit(sample(swordkeys,phase));X=unit(np.array([0,0,-1])-Y*np.dot(Y,[0,0,-1]));Z=unit(np.cross(X,Y));sword_q=quat(np.column_stack([X,Y,Z]));wrot(r[2],mul(sword_q,inv(sword_rel)))
   # Actual free left palm points toward target, fingers straighten from the
   # source melee grip rather than borrowing a staff or two-handed swing.
   N=unit([0,.35,.94] if heal else [0,.12,.993]);F=unit(np.array([0,1,0])-N*np.dot(N,[0,1,0]));A=unit(np.cross(F,N));desired=np.column_stack([A,F,N]);q=mul(quat(desired@base_hand.T),lq);wrot(l[2],nlerp(lq,q,.55+.45*math.sin(math.pi*phase)))
   open_strength=.65+.35*math.sin(math.pi*phase)
   for i in fingers:
    a=base.get((i,'rotation'),ns[i].get('rotation',[0,0,0,1]));b=ns[i].get('rotation',[0,0,0,1]);pose[i,'rotation']=nlerp(a,b,open_strength)
   for i,k in tracks:
    default={'rotation':[0,0,0,1],'translation':[0,0,0],'scale':[1,1,1]}[k];tracks[i,k].append(np.asarray(pose.get((i,k),ns[i].get(k,default))))
   gp,gq,gs=world(gear);tip=gp+rot(gq,gs*np.array([0,1.44,0]));bladebase=gp+rot(gq,gs*np.array([0,-.16,0]))
   metrics.append(dict(phase=float(phase),hand=pos(l[2]).tolist(),palmTip=pos(names['middle_03_l']).tolist(),hilt=gp.tolist(),bladeTip=tip.tolist(),bladeBase=bladebase.tolist(),gripDistance=float(np.linalg.norm(gp-pos(r[2]))),footDrift=max(float(np.linalg.norm(pos(i)-rest[i])) for i in foot),wristError=err,verticality=float(unit(tip-bladebase)[1])))
  assert max(m['footDrift'] for m in metrics)<1e-6 and max(m['wristError'] for m in metrics)<1e-5
  assert max(abs(m['gripDistance']-grip) for m in metrics)<1e-6 and min(m['verticality'] for m in metrics)>.96
  hit=metrics[27];assert hit['hand'][2]-metrics[0]['hand'][2]>.13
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
 new=emit(path,j,d);return dict(file=path.name,oldBytes=len(old),newBytes=len(new),delta=len(new)-len(old),oldSHA256=sha(old),newSHA256=sha(new),jointCount=65,clips=reports)
if __name__=='__main__':
 rows=[install(PILOT/f'{id}{s}.glb',id) for id in ['church_templar_hero','church_templar'] for s in ['','-mobile512','-mobile512-rgba','-uastc']]
 (ROOT/'handoff'/'templar_spell_asset_report.json').write_text(json.dumps(rows,indent=2))
 for row in rows:print(row['file'],row['delta'],[(x['name'],x['contact']['hand'],x['contact']['bladeTip'],x['maxFootDrift'],x['maxWristError']) for x in row['clips']])
