import glob,json,struct,numpy as np
def read(p):
 h=open(p,'rb');h.seek(12);n=struct.unpack('<I',h.read(4))[0];h.read(4);j=json.loads(h.read(n));h.read(8);return j,h.read()
def acc(k):
 a=j['accessors'][k];v=j['bufferViews'][a['bufferView']];return np.frombuffer(b,dtype={5126:'<f4',5123:'<u2',5121:'u1',5125:'<u4'}[a['componentType']],offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*{'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']]).reshape(a['count'],-1)
import copy,subprocess,pathlib,sys
def norm(v):return v/np.linalg.norm(v)
def axis(i,degrees):
 t=np.radians(degrees)/2;return np.r_[np.eye(3)[i]*np.sin(t),np.cos(t)]
def align(a,b):
 a=norm(a);b=norm(b);return norm(np.r_[np.cross(a,b),1+np.dot(a,b)])
def bake(path):
 global j,b
 src=subprocess.check_output(['git','-c','safe.directory='+pathlib.Path.cwd().as_posix(),'show','e271c6c:'+path]);h=struct.unpack_from('<I',src,12)[0];j=json.loads(src[20:20+h]);b=src[28+h:];ns=j['nodes'];f=path.split('/')[-1].split('.')[0].split('-')[0]
 def mul(a,c):
  x,y,z,w=a;X,Y,Z,W=c;return np.array([w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z])
 def inv(q):return q*[-1,-1,-1,1]
 def rot(q,x):return mul(mul(q,[*x,0]),inv(q))[:3]
 par={c:i for i,n in enumerate(ns) for c in n.get('children',[])}
 def world(i):
  if i==None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(par.get(i));n=ns[i];get=lambda k,d:pose.get((i,k),n.get(k,d))
  return p+rot(q,s*get('translation',[0,0,0])),mul(q,get('rotation',[0,0,0,1])),s*get('scale',[1,1,1])
 def getpose(a):
  return {(c['target']['node'],c['target']['path']):acc(a['samplers'][c['sampler']]['output'])[0] for c in a['channels']}
 pose=getpose(next(a for a in j['animations'] if a['name'].startswith('Idle')))
 def sample(a,t):
  out={}
  for c in a['channels']:
   s=a['samplers'][c['sampler']];ts=acc(s['input'])[:,0];vs=acc(s['output']);idx=np.abs(ts-t*ts[-1]).argmin();out[c['target']['node'],c['target']['path']]=vs[idx]
  return out
 base=pose.copy()
 def pos(i):return world(i)[0]
 def turn(i,q):
  w=world(par[i])[1]
  pose[i,'rotation']=norm(mul(mul(mul(inv(w),q),w),pose.get((i,'rotation'),ns[i].get('rotation',[0,0,0,1]))))
 def aim(i,c,v):turn(i,align(pos(c)-pos(i),v))
 def blade(i,node,v):
  p,q,s=world(node);turn(i,align(rot(q,[0,1,0]),v))
 def joint(i,k):return ns[i].get(k,dict(rotation=[0,0,0,1],scale=[1,1,1],translation=[0]*3)[k])
 cache={}
 def store(arr):
  global b
  v=np.array(arr,dtype='<f4').reshape(len(arr),-1);raw=v.tobytes();key=(v.shape,raw)
  if key in cache:return cache[key]
  a=dict(bufferView=len(j['bufferViews']),componentType=5126,count=len(v),type={1:'SCALAR',3:'VEC3',4:'VEC4'}[v.shape[1]])
  if v.shape[1]==1:a.update(min=v.min(0).tolist(),max=v.max(0).tolist())
  j['bufferViews'].append(dict(buffer=0,byteOffset=len(b),byteLength=len(raw)));b+=raw
  j['accessors'].append(a);cache[key]=len(j['accessors'])-1;return cache[key]
 def track(a,i,k,ts,vs):
  vals=np.array(vs,dtype=float)
  if k=='rotation':
   for r in range(1,len(vals)):
    if np.dot(vals[r],vals[r-1])<0:vals[r]*=-1
  if np.ptp(vals,axis=0).max()<1e-7:ts=[ts[0],ts[-1]];vals=vals[[0,-1]]
  a['channels'].append(dict(sampler=len(a['samplers']),target=dict(node=i,path=k)))
  a['samplers'].append(dict(input=store(ts),output=store(vals)))
 def emit(name,frames):
  a=dict(name=name,channels=[],samplers=[]);ts=[t for t,v in frames]
  for i,k in sorted(set.union(*(set(v) for t,v in frames))):
   vs=[v.get((i,k),joint(i,k)) for t,v in frames]
   track(a,i,k,ts,vs)
  j['animations'].append(a)
 if f=='imperial_cavalry':
  frames=[]
  for t,yaw,upper,fore,edge in [
    (0,0,None,None,None),(.13,12,[-.7,-.65,.1],[-.5,.35,.75],[-.12,1,.12]),
    (.33,25,[-1,.2,-.2],[-.55,.78,.3],[-.44,.8,-.45]),
    (.42,9,[-1,.08,.38],[-.6,-.05,.85],[-.85,.07,.55]),
    (.5,-14,[-.68,-.46,.7],[-.12,-.48,1],[.09,-.69,1]),
    (.64,-27,[-.7,-.95,.64],[.38,-.92,.84],[.2,-1,.38]),
    (.82,-9,[-.65,-1,.4],[-.2,-.3,1],[-.3,-.46,1]),(1,0,None,None,None)]:
   pose=base.copy()
   if upper:
    turn(103,axis(1,yaw));turn(102,axis(0,11*np.sin(np.pi*t)));turn(53,axis(1,-yaw*.7))
    aim(100,99,upper);aim(99,98,fore);blade(98,130,edge)
   frames.append((t,pose))
  for a in j['animations']:
   for i in (103,102,53,100,99,98):
    track(a,i,'rotation',[0,float(acc(a['samplers'][0]['input'])[-1,0])],[joint(i,'rotation')]*2)
  emit('MountedCut',frames)
 if f=='colin':
  frames=[]
  for t,reach,dx in [(0,0,0),(.15,-.26,.01),(.25,1,.03),(.30,.92,.02),(.43,.18,0),(.5,0,0),(.63,.32,-.08),(.75,.67,-.16),(.94,.67,-.16),(1,0,0)]:
   pose=base.copy();pose[1,'rotation']=[0,0,0,1];pose[1,'scale']=[1,1,1]
   start=pos(21);a=pos(19);d=norm(start-a+[-dx,-.09*reach,.29*reach]);length=min(.485,np.linalg.norm(start-a)+.13*reach)
   end=a+length*d;v=pos(20)-a;side=norm(v-np.dot(v,d)*d)
   u=(np.linalg.norm(v)**2-np.linalg.norm(pos(21)-pos(20))**2+length**2)/(2*length)
   elbow=a+u*d+side*np.sqrt(max(0,np.dot(v,v)-u*u));q=world(21)[1]
   aim(19,20,elbow-a);aim(20,21,end-pos(20));turn(21,mul(q,inv(world(21)[1])))
   for i in (116,191,267):
    for k in range(3):
     if np.allclose(base[i+k,'rotation'],base[19+k,'rotation'],atol=.001):pose[i+k,'rotation']=pose[19+k,'rotation']
   pose[325,'translation']=base[325,'translation']+(pos(21)-start)*[-1,1,1]
   pose[1,'rotation']=base[1,'rotation'];pose[1,'scale']=base[1,'scale']
   frames.append((t,pose))
  emit('TowerShield',frames)
 if f=='safiya':
  frames=[]
  for t,yaw,r,l in [(0,0,None,None),(.18,-33,[-.4,-1,.3],[.6,-.5,1]),(.35,-16,[-1,-.2,.5],[.7,.3,1]),(.5,12,[-1,.45,.4],[1,.72,.3]),(.65,35,[-1,.28,.12],[.25,.9,1]),(.83,16,[-1,-.45,.3],[.5,-.45,1]),(1,0,None,None)]:
   pose=base.copy()
   if r:
    turn(52,axis(1,yaw));turn(50,axis(2,10*np.sin(t*np.pi*2)));turn(1,axis(1,-yaw*.66))
    aim(48,47,r);aim(47,46,[r[0],r[1]+.32,r[2]+.24]);blade(46,85,[-1,r[1]+.28,.1])
    aim(24,23,l);aim(23,22,[l[0]*.45,l[1]+.55,l[2]+.2])
   frames.append((t,pose))
  emit('VeilFlourish',frames)
 if f=='magda':
  # Preserve the approved sword's real two-handed grip socket. Solve both arm
  # chains against the animated weapon rather than rotating only the whole torso.
  def ik(shoulder,elbow,hand,target):
   p=pos(shoulder);v=pos(elbow)-p;l=np.linalg.norm(v);m=np.linalg.norm(pos(hand)-pos(elbow))
   d=target-p;dist=np.linalg.norm(d);d=norm(d);dist=np.clip(dist,abs(l-m)+1e-4,l+m-1e-4)
   bend=v-np.dot(v,d)*d
   if np.linalg.norm(bend)<1e-5:bend=np.cross(d,[0,1,0])
   bend=norm(bend)
   u=(l*l-m*m+dist*dist)/(2*dist)
   newelbow=p+u*d+bend*np.sqrt(max(0,l*l-u*u))
   aim(shoulder,elbow,newelbow-p);aim(elbow,hand,p+dist*d-pos(elbow))
  frames=[]
  for t,a,bend,raiseHand,reach,tipDirection in [
   (0,0,0,0,0,[.113,.485,.867]),(.19,-14,7,.20,.04,[.1,.94,.33]),
   (.34,-22,13,.26,.02,[.08,.99,-.10]),(.42,-10,12,.15,.12,[.09,.75,.65]),
   (.5,17,25,-.05,.16,[.08,-.50,.862]),(.56,20,25,-.07,.15,[.08,-.45,.889]),
   (.71,16,18,-.04,.11,[.08,-.24,.967]),(.88,7,8,0,.04,[.1,.23,.97]),
   (1,0,0,0,0,[.113,.485,.867])]:
   pose=sample(j['animations'][-1],0)
   for i in (57,62):
    turn(i,axis(0,-bend));turn(i-1,axis(0,2*bend));turn(i-2,axis(0,-bend))
   pose[63,'translation']=pose[63,'translation']+[0,0,-.88*(1-np.cos(np.radians(bend)))]
   turn(52,axis(0,a*.45));turn(50,axis(0,a*.55));turn(1,axis(0,-a*.7))
   target=pos(46)+[.06,raiseHand,reach-.025]
   if t in (0,1):target=pos(46)
   ik(48,47,46,target);blade(46,85,tipDirection)
   grip=pos(87);ik(24,23,22,grip)
   assert np.linalg.norm(pos(22)-grip)<.015, (t,pos(22),grip)
   frames.append((t,pose))
  emit('GroundSmash',frames)
 if f=='cat_thief_hero':
  frames=[]
  for t,way in [(0,None),(.12,'draw'),(.25,'stab'),(.31,'extend'),(.40,'draw'),(.5,None),(.62,'up'),(.75,'drop'),(.78,'drop'),(.90,'draw'),(1,None)]:
   pose=base.copy()
   if way:
    yaw,u,v,d={'draw':(25,[-.6,-1,-.6],[.4,.3,1],[.1,.22,1]),'stab':(-32,[-.06,-.25,1],[.22,.03,1],[.15,.01,1]),'extend':(-29,[-.14,-.38,1],[.24,-.02,1],[.1,-.1,1]),'up':(18,[-1,.42,.12],[.24,.95,.36],[-.2,.65,.62]),'drop':(-25,[-.22,-.6,.84],[.22,-.94,.68],[-.14,-.82,.5])}[way]
    turn(52,axis(1,yaw));turn(50,axis(0,19 if way=='drop' else 8));turn(1,axis(1,-yaw*.75))
    aim(48,47,u);aim(47,46,v);blade(46,97,d)
   frames.append((t,pose))
  # Separate the hand-down smoke canister release from the actual dagger thrust.
  # The existing surface canister effect owns its geometry; do not throw a dagger.
  thrust=[(t*2,v) for t,v in frames if t<=.5]
  smoke=[]
  for t,v in frames:
   if t<.5:continue
   pose=v.copy()
   if t>.5 and t<1:pose[97,'scale']=[.0001]*3
   else:pose[97,'scale']=joint(97,'scale')
   smoke.append(((t-.5)*2,pose))
  emit('KnifeThrustAndDrop',thrust)
  emit('SmokeRelease',smoke)
  frames=[]
  for t,u,v,d in [(0,None,None,None),(.12,[-.55,-1,.2],[.55,-.32,1],[.24,.95,.2]),(.3,[-1,.44,-.2],[.25,1,-.1],[.04,.6,-.8]),(.42,[-.74,.24,.8],[.4,.72,.66],[0,1,.1]),(.5,[-.2,.1,1],[.24,.08,1],[.04,.1,1]),(.54,[-.2,-.12,1],[.26,-.2,1],None),(.75,[-.45,-.71,.67],[.45,-.3,.9],None),(.89,[-.55,-1,.2],[.55,-.32,1],None),(1,None,None,None)]:
   pose=base.copy()
   if u:
    turn(52,axis(1,24 if t<.42 else -22));aim(48,47,u);aim(47,46,v)
    pose[97,'scale']=[.0001]*3
    if d:
     blade(46,97,d)
     q=world(63)[1];target=world(81)[1]
     local=mul(inv(q),target)
     pose[98,'rotation']=local;pose[98,'translation']=rot(inv(q),pos(81)-pos(63))-rot(local,[.129,-.017,.166])
    else:pose[98,'scale']=[.0001]*3
    if t>=.5:pose[98,'scale']=[.0001]*3
   frames.append((t,pose))
  emit('KnifeRelease',frames)
  for a in j['animations'][:-1]:
   for i,k in [(97,'scale'),(98,'scale'),(98,'rotation'),(98,'translation')]:
    if not any(c['target']==dict(node=i,path=k) for c in a['channels']):track(a,i,k,[0,float(acc(a['samplers'][0]['input'])[-1,0])],[joint(i,k)]*2)
 if f=='colin':
  # Exclude paths that are exactly the bind transform throughout every take.
  dynamic=set()
  for a in j['animations']:
   for c in a['channels']:
    i,k=c['target']['node'],c['target']['path']
    if not np.all(acc(a['samplers'][c['sampler']]['output'])==np.array(joint(i,k),dtype='f')):dynamic.add((i,k))
  for a in j['animations']:
   ss=[];cc=[]
   for c in a['channels']:
    if (c['target']['node'],c['target']['path']) not in dynamic:continue
    ss.append(a['samplers'][c['sampler']]);c['sampler']=len(ss)-1;cc.append(c)
   a.update(samplers=ss,channels=cc)
 # Preserve binary mesh/image payloads and drop duplicate byte-identical buffer views.
 out=bytearray();locations={}
 for v in j['bufferViews']:
  off=v.get('byteOffset',0);raw=b[off:off+v['byteLength']]
  if raw not in locations:
   locations[raw]=len(out);out.extend(raw);out.extend(b'\0'*(-len(out)%4))
  v['byteOffset']=locations[raw]
 j['buffers'][0]['byteLength']=len(out)
 data=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();data+=b' '*(-len(data)%4)
 glb=struct.pack('<4s4I',b'glTF',2,28+len(data)+len(out),len(data),0x4e4f534a)+data+struct.pack('<II',len(out),0x004e4942)+out
 print(path,len(glb)-len(src),flush=True)
 (output/pathlib.Path(path).name).write_bytes(glb)
if len(sys.argv)!=2:raise SystemExit('Usage: python handoff/melee-motion-bake.py OUTPUT_DIRECTORY')
output=pathlib.Path(sys.argv[1]);output.mkdir(parents=True,exist_ok=True)
for actor in ['imperial_cavalry','colin-integrated','cat_thief_hero','magda','safiya']:
 for path in glob.glob('assets/actors/pilot/'+actor+'*.glb'):bake(path.replace(chr(92),'/'))


