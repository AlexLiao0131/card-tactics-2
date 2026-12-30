"""Bake existing native rig motions into matching integrated GLBs, exact solver samples."""
from pathlib import Path
import json,struct,collections,math,hashlib,copy,subprocess,re,sys
root=Path(__file__).resolve().parent.parent
pilot=root/'assets'/'actors'/'pilot'
BASE_REF=sys.argv[1] if len(sys.argv)>1 else 'd409eaed1a7cf00c6d8041de7df80cf4b338be1c'
def paths(parents,names):
 counts=collections.Counter();keys={}
 for i,p in enumerate(parents):
  key=(keys[p] if p is not None else (),names[i]);k=counts[key];counts[key]+=1;keys[i]=key[0]+((names[i],k),)
 return keys
def vec(fr,i,p):
 v=fr['pose'][i]
 if p=='translation':return [-v['p'][0],*v['p'][1:]]
 if p=='rotation':return [v['q'][0],-v['q'][1],-v['q'][2],v['q'][3]]
 return v['s'] if v['enabled'] else [0,0,0]
def distance(a,b,p):
 return min(max(abs(x-y) for x,y in zip(a,b)),max(abs(x+y) for x,y in zip(a,b))) if p=='rotation' else max(abs(x-y) for x,y in zip(a,b))
def extract(b):
 n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n]);bn,kind=struct.unpack_from('<II',b,20+n);assert kind==0x004e4942
 return g,b[28+n:28+n+bn]
def sha(b):return hashlib.sha256(b).hexdigest()
def gitsha(b):return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
def bake(id,f,d):
 old=subprocess.check_output(['git','-c','safe.directory='+root.as_posix(),'show',BASE_REF+':'+f.relative_to(root).as_posix()],cwd=root);g,data=extract(old);original=copy.deepcopy(g);buf=bytearray(data[:g['buffers'][0]['byteLength']]);assert len(g['buffers'])==1
 native=paths([n['parent'] for n in d['nodes']],[n['name'] for n in d['nodes']]);rev={v:k for k,v in native.items()}
 parent=[None]*len(g['nodes'])
 for i,n in enumerate(g['nodes']):
  for c in n.get('children',[]):parent[c]=i
 keys=paths(parent,[n['name'].split('-',3)[-1] for n in g['nodes']]);mapping={k:rev[v] for k,v in keys.items()}
 shot=next(a for a in g['animations'] if a['name']=='Shot')
 def readacc(i):
  a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];size={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
  off=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',size*4);assert a['componentType']==5126
  return [struct.unpack_from('<'+'f'*size,buf,off+k*stride) for k in range(a['count'])]
 cache={}
 def key_for(kind,values):return kind,b''.join(struct.pack('<'+'f'*len(v),*v) for v in values)
 for a in g['animations']:
  for s in a['samplers']:
   for i in [s['input'],s['output']]:
    ac=g['accessors'][i];cache.setdefault(key_for(ac['type'],readacc(i)),i)
 def add(kind,values,timestamp=False):
  assert values and all(math.isfinite(x) for v in values for x in v)
  key=key_for(kind,values)
  if key in cache:return cache[key]
  while len(buf)%4:buf.append(0)
  off=len(buf);buf.extend(key[1]);v=len(g['bufferViews']);g['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(key[1])})
  a={'bufferView':v,'componentType':5126,'count':len(values),'type':kind,'byteOffset':0}
  if timestamp:a.update({'min':[values[0][0]],'max':[values[-1][0]]})
  i=len(g['accessors']);g['accessors'].append(a);cache[key]=i;return i
 reports=[]
 for source_name,clip in d['clips'].items():
  name={'Jump':'CT2_Ophi_BackstepJump','CastTwo':'CT2_Reina_CommandAura'}.get(source_name,source_name)
  carry=source_name in ('Jump','CastTwo');carry_overrides=0
  idle=next(x for x in g['animations'] if x['name']=='Idle')
  assert not any(a['name']==name for a in g['animations'])
  frames=clip['frames'];times=[f['t'] for f in frames];full=add('SCALAR',[[t] for t in times],True);const=add('SCALAR',[[0],[times[-1]]],True)
  anim={'name':name,'channels':[],'samplers':[]};samplers={};max_error=0
  for c in shot['channels']:
   target=c['target'];i=target['node'];p=target['path']
   if p=='weights':
    idle=next(x for x in g['animations'] if x['name']=='Idle');ic=next(x for x in idle['channels'] if x['target']==target);s=idle['samplers'][ic['sampler']];assert all(v==(0.,) for v in readacc(s['output']));ti=const;oi=s['output'];assert g['accessors'][s['input']]['count']==2
   else:
    node_name=g['nodes'][i]['name']
    # Existing Jump/CastTwo are weaponless motions. Keep actual existing
    # left-arm bow carry local pose while retaining native torso/right arm/legs.
    # This prevents bow/head contact without making the weapon disappear.
    carry_node=bool(re.search(r'-(clavicle_l|upperarm_l|lowerarm_l|hand_l|(?:index|middle|ring|pinky|thumb)_\d+(?:_leaf)?_l)$',node_name)) or 'Livia-ranger_bow' in node_name or node_name.endswith('Livia-bow-string')
    if carry and carry_node:
     ic=next(c for c in idle['channels'] if c['target']==target);sa=idle['samplers'][ic['sampler']];v=list(readacc(sa['output'])[0]);values=[v.copy() for _ in frames];carry_overrides+=1
    else:values=[vec(fr,mapping[i],p) for fr in frames]
    if p=='rotation':
     for k,v in enumerate(values):
      assert abs(sum(x*x for x in v)-1)<1e-4
      if k and sum(x*y for x,y in zip(values[k-1],v))<0:values[k]=[-x for x in v]
    fixed=max(distance(values[0],v,p) for v in values)<1e-7
    ti=const if fixed else full;oi=add('VEC4' if p=='rotation' else 'VEC3',[values[0],values[-1]] if fixed else values)
    decoded=readacc(oi)
    if fixed:decoded=[decoded[0]]*len(values)
    max_error=max(max_error,max(distance(a,b,p) for a,b in zip(decoded,values)))
   pair=(ti,oi)
   if pair not in samplers:samplers[pair]=len(anim['samplers']);anim['samplers'].append({'input':ti,'output':oi,'interpolation':'LINEAR'})
   anim['channels'].append({'sampler':samplers[pair],'target':dict(target)})
  assert max_error<1e-5
  omitted=set(range(len(g['nodes'])))-{c['target']['node'] for c in shot['channels']}
  for i in omitted:
   for p,default in [('translation',[0,0,0]),('rotation',[0,0,0,1]),('scale',[1,1,1])]:
    expected=g['nodes'][i].get(p,default)
    assert all(distance(expected,vec(fr,mapping[i],p),p)<1e-5 for fr in frames),(f,name,i,p,g['nodes'][i]['name'])
  g['animations'].append(anim);reports.append({'name':name,'sourceMotion':source_name,'carryOverrides':carry_overrides,'channels':len(anim['channels']),'samplers':len(anim['samplers']),'maxSampleError':max_error,'duration':times[-1]})
 g['buffers'][0]['byteLength']=len(buf);js=json.dumps(g,ensure_ascii=False,separators=(',',':')).encode();js+=b' '*((-len(js))%4);buf+=b'\0'*((-len(buf))%4)
 new=struct.pack('<5I',0x46546c67,2,28+len(js)+len(buf),len(js),0x4e4f534a)+js+struct.pack('<2I',len(buf),0x004e4942)+buf
 check,newdata=extract(new);assert newdata[:original['buffers'][0]['byteLength']]==data[:original['buffers'][0]['byteLength']]
 for key in original:
  if key in ('bufferViews','accessors','animations'):assert check[key][:len(original[key])]==original[key]
  elif key!='buffers':assert check[key]==original[key],key
 print(f.name,len(new)-len(old),reports,flush=True)
 return new,dict(file=f.name,oldBytes=len(old),newBytes=len(new),delta=len(new)-len(old),oldSHA256=sha(old),newSHA256=sha(new),oldSha1=gitsha(old),newSha1=gitsha(new),oldChannels=sum(len(a['channels']) for a in original['animations']),newChannels=sum(len(a['channels']) for a in g['animations']),clips=reports,meshCount=len(g['meshes']),skinCount=len(g['skins']),materialCount=len(g['materials']),textureCount=len(g.get('textures',[])))
if __name__=='__main__':
 results=[]
 for id in ['ophi','reina']:
  d=json.loads((root/'handoff'/f'{id}-native-support-samples.json').read_text())
  for f in sorted(pilot.glob(id+'-integrated*.glb')):
   data,report=bake(id,f,d);results.append((f,data,report))
 # Gate all variants together. Nothing written on a partial failure.
 for f,data,report in results:f.write_bytes(data)
 (root/'handoff'/'native_support_motion_asset_report.json').write_text(json.dumps([r for _,_,r in results],indent=2))
