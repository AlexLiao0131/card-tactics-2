import json,struct,pathlib,collections,subprocess,numpy as np
root=pathlib.Path.cwd()
def parse(b):
 n=struct.unpack_from('<I',b,12)[0];return json.loads(b[20:20+n]),b[28+n:]
def raw(g,b,i):
 v=g['bufferViews'][i];return b[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
def acc(g,b,i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];size={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16,'MAT3':9}[a['type']]
 return np.frombuffer(b,dtype={5126:'<f4',5123:'<u2',5121:'u1',5125:'<u4',5120:'i1',5122:'<i2'}[a['componentType']],offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*size).reshape(a['count'],-1)
def tracks(a):return {(int(c['target']['node']),c['target']['path']):a['samplers'][c['sampler']] for c in a['channels']}
def nodevalue(n,k):return n.get(k,dict(rotation=[0,0,0,1],scale=[1,1,1],translation=[0,0,0])[k])
def mul(a,c):
 x,y,z,w=a;X,Y,Z,W=c
 return np.array([w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z])
def rot(q,x):return mul(mul(q,[*x,0]),q*[-1,-1,-1,1])[:3]
def fk(g,b,a,t):
 poses={}
 for (i,k),s in tracks(a).items():
  z=acc(g,b,s['input'])[:,0];v=acc(g,b,s['output']);idx=np.abs(z-t*z[-1]).argmin();poses[i,k]=v[idx]
 par={c:i for i,n in enumerate(g['nodes']) for c in n.get('children',[])}
 def world(i):
  if i is None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(par.get(i));n=g['nodes'][i];get=lambda k:poses.get((i,k),nodevalue(n,k))
  return p+rot(q,s*get('translation')),mul(q,get('rotation')),s*get('scale')
 return world,par
reports=[]
for report in json.loads((root/'handoff/melee-motion-assets.json').read_text()):
 f='assets/actors/pilot/'+report['file']
 old,ob=parse(subprocess.check_output(['git','-c','safe.directory='+root.as_posix(),'show','e271c6c:'+f]));new,nb=parse(pathlib.Path(f).read_bytes())
 for key in old:
  if key not in ['accessors','bufferViews','buffers','animations']:assert old[key]==new[key],(f,key)
 assert old['accessors']==new['accessors'][:len(old['accessors'])]
 assert all(raw(old,ob,i)==raw(new,nb,i) for i in range(len(old['bufferViews'])))
 nodes=new['nodes'];oldTracks=removed=added=existing=0
 for a in old['animations']:
  z=next(x for x in new['animations'] if x['name']==a['name']);at=tracks(a);zt=tracks(z);assert len(zt)==len(z['channels'])
  for key,s in at.items():
   oldTracks+=1
   if key in zt:
    for val in ['input','output']:assert np.array_equal(acc(old,ob,s[val]),acc(new,nb,zt[key][val]))
   else:
    assert np.all(acc(old,ob,s['output'])==np.array(nodevalue(nodes[key[0]],key[1]),dtype='f'));removed+=1
  for key,s in zt.items():
   if key not in at:
    assert np.all(acc(new,nb,s['output'])==np.array(nodevalue(nodes[key[0]],key[1]),dtype='f'));added+=1
 for name in report['clips']:
  a=next(x for x in new['animations'] if x['name']==name);at=tracks(a)
  assert len(at)==len(a['channels'])
  dynamic=[]
  for (i,k),s in at.items():
   ts=acc(new,nb,s['input']);vs=acc(new,nb,s['output'])
   assert len(ts)==len(vs) and np.all(np.diff(ts[:,0])>0) and np.all(np.isfinite(vs))
   if k=='rotation':assert np.max(np.abs(np.linalg.norm(vs,axis=1)-1))<1e-4
   if np.max(np.ptp(vs,axis=0))>1e-5:dynamic.append((i,nodes[i]['name'],k))
  print(report['file'],name,'dynamic',len(dynamic),'existing unchanged',oldTracks-removed,'bind removed',removed,'bind restored',added,flush=True)
  if not any(s in f for s in ['mobile512','uastc']):
   print('dynamic names',dynamic)
   if name=='MountedCut': picks=[98,130,74,103,53]
   elif name=='TowerShield':picks=[21,325,327,45]
   elif name=='GroundSmash':picks=[46,22,85,63]
   elif name=='VeilFlourish':picks=[22,46,85,82]
   elif name=='KnifeThrustAndDrop':picks=[22,46,96,97]
   elif name=='KnifeRelease':picks=[46,97,98]
   else:picks=[]
   for t in [0,.25,.5,.75,1]:
    w,par=fk(new,nb,a,t);print('pose',t,[(i, np.round(w(i)[0],3).tolist(),np.round(w(i)[2],3).tolist()) for i in picks])
 reports.append(dict(file=report['file'],unchangedOldChannels=oldTracks-removed,removedBindChannels=removed,addedBindChannels=added,physicalAssetFieldsAndBuffersUnchanged=True))
(root/'handoff/melee-motion-audit.json').write_text(json.dumps(reports,indent=2),encoding='utf8')
