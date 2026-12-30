"""Align throw at actual spear axis, only adjusting right wrist inside new clip.
Desired forward derives from original approved thrust's measured spear-axis at contact.
"""
import struct,json,math,pathlib
P=pathlib.Path('assets/actors/pilot')
def mul(a,b):
 x,y,z,w=a;X,Y,Z,W=b
 return (w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z)
def inv(q):return (-q[0],-q[1],-q[2],q[3])
def norm(q):
 d=math.sqrt(sum(x*x for x in q));return tuple(x/d for x in q)
def rot(q,p):return mul(mul(q,(*p,0)),inv(q))[:3]
def slerp(a,b,t):
 dot=sum(x*y for x,y in zip(a,b))
 if dot<0:b=tuple(-x for x in b);dot=-dot
 if dot>.9995:return norm(tuple(x+(y-x)*t for x,y in zip(a,b)))
 ang=math.acos(min(1,dot));return norm(tuple((math.sin((1-t)*ang)*x+math.sin(t*ang)*y)/math.sin(ang) for x,y in zip(a,b)))
def between(a,b):
 a,b=norm(a),norm(b);cross=(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
 return norm((*cross,1+sum(x*y for x,y in zip(a,b))))
for f in sorted(P.glob('avreshi*.glb')):
 if f.stem!='avreshi' and not f.stem.startswith('avreshi-'):continue
 raw=f.read_bytes();n=struct.unpack_from('<I',raw,12)[0];j=json.loads(raw[20:20+n]);b=bytearray(raw[28+n:]);ns=j['nodes'];parents={c:i for i,x in enumerate(ns) for c in x.get('children',[])};names={x.get('name'):i for i,x in enumerate(ns)}
 hand,grip=names['hand_r'],names['avreshi_moon_spear_grip']
 def read(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];dim={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0)
  return [struct.unpack_from('<'+'f'*dim,b,o+k*v.get('byteStride',dim*4)) for k in range(a['count'])]
 def tracks(name):
  a=next(a for a in j['animations'] if a['name']==name);ts={}
  for c in a['channels']:
   if c['target']['path']!='rotation':continue
   sp=a['samplers'][c['sampler']];ts[c['target']['node']]=(read(sp['input']),read(sp['output']),sp)
  dur=max(t[-1][0] for t,_,_ in ts.values());return a,ts,dur
 def pose(tr,t,i):
  ts=tr.get(i)
  if not ts:return norm(ns[i].get('rotation',[0,0,0,1]))
  x,y,sp=ts
  if t<=x[0][0]:return norm(y[0])
  for k in range(1,len(x)):
   if t<=x[k][0]:return norm(y[k-1]) if sp.get('interpolation')=='STEP' and t<x[k][0] else slerp(norm(y[k-1]),norm(y[k]),(t-x[k-1][0])/(x[k][0]-x[k-1][0]))
  return norm(y[-1])
 def world(tr,t,i):
  local=pose(tr,t,i)
  return norm(mul(world(tr,t,parents[i]),local)) if i in parents else local
 def append(vals,kind):
  o=len(b);payload=b''.join(struct.pack('<'+'f'*len(x),*x) for x in vals);b.extend(payload);b.extend(bytes(-len(b)%4));vi=len(j['bufferViews']);j['bufferViews'].append(dict(buffer=0,byteOffset=o,byteLength=len(payload)))
  ac=dict(bufferView=vi,componentType=5126,count=len(vals),type=kind)
  if kind=='SCALAR':ac.update(min=[min(x[0] for x in vals)],max=[max(x[0] for x in vals)])
  i=len(j['accessors']);j['accessors'].append(ac);return i
 # +X is the actual shaft axis (flint tip max x=1.049, rear x=-.95).
 axis=norm((1.999,.002,-.04));_,ref,rd=tracks('CT2_Avreshi_MoonSpear_Thrust')
 target=rot(world(ref,rd*.5,grip),axis);target=norm((target[0],.10,target[2]))
 a,ts,dur=tracks('CT2_Avreshi_SpearThrow');oldtime,_,sampler=ts[hand]
 times=sorted(set(x[0] for x in oldtime)|set(dur*i for i in (.30,.35,.40,.45,.5,.55,.60,.65,.70)))
 times=list(dict.fromkeys(struct.unpack('<f',struct.pack('<f',t))[0] for t in times));vals=[]
 angles=[]
 for t in times:
  phase=t/dur;q=pose(ts,t,hand);weight=max(0,min(1,(phase-.30)/.20,(.70-phase)/.20))
  current=rot(world(ts,t,grip),axis);delta=between(current,target)
  if weight:
   correction=slerp((0,0,0,1),delta,weight);parent=world(ts,t,parents[hand]);q=norm(mul(mul(mul(inv(parent),correction),parent),q));angles.append(2*math.acos(min(1,abs(correction[3])))*180/math.pi)
  if vals and sum(x*y for x,y in zip(vals[-1],q))<0:q=tuple(-x for x in q)
  vals.append(q)
 sampler['input']=append([(t,) for t in times],'SCALAR');sampler['output']=append(vals,'VEC4');sampler['interpolation']='LINEAR'
 _,fixed,dd=tracks('CT2_Avreshi_SpearThrow');actual=rot(world(fixed,dd*.5,grip),axis);dot=sum(x*y for x,y in zip(actual,target));assert dot>.9999,(f,dot)
 print(f.name,'release-axis dot',round(dot,8),'maximum wrist correction deg',round(max(angles),2))
 j['buffers'][0]['byteLength']=len(b);js=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();js+=b' '*(-len(js)%4);f.write_bytes(struct.pack('<4sII I4s',b'glTF',2,28+len(js)+len(b),len(js),b'JSON')+js+struct.pack('<I4s',len(b),b'BIN\0')+b)
