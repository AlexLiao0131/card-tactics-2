"""Lossless offline GLB consolidation. Explicit safe group only; no decimation.
Preserves all vertex attributes, triangle ordering within each original mesh,
materials, skin, authored joint animation, image bytes and node transforms.
"""
import copy, json, struct, hashlib, sys
from pathlib import Path
import numpy as np

DT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
N={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT2':4,'MAT3':9,'MAT4':16}
NAMES=[]

def read(path):
 b=Path(path).read_bytes();magic,ver,total=struct.unpack_from('<4sII',b);assert (magic,ver,total)==(b'glTF',2,len(b))
 n,typ=struct.unpack_from('<I4s',b,12);assert typ==b'JSON';d=json.loads(b[20:20+n]); m,typ=struct.unpack_from('<I4s',b,20+n);assert typ==b'BIN\0';return d,b[28+n:28+n+m]

def array(d,b,i):
 a=d['accessors'][i];v=d['bufferViews'][a['bufferView']];assert 'sparse' not in a and v.get('buffer',0)==0
 c=N[a['type']];t=np.dtype(DT[a['componentType']]);offset=v.get('byteOffset',0)+a.get('byteOffset',0)
 stride=v.get('byteStride',c*t.itemsize);assert stride>=c*t.itemsize and offset+(a['count']-1)*stride+c*t.itemsize<=v.get('byteOffset',0)+v['byteLength']
 return np.ndarray((a['count'],c),dtype=t,buffer=b,offset=offset,strides=(stride,t.itemsize)).copy()

def sig(d,b,i):
 a=d['accessors'][i];return (a['componentType'],a['type'],a.get('normalized',False),hashlib.sha256(array(d,b,i).tobytes()).hexdigest())

def merge(src,out):
 d,b=read(src);old=copy.deepcopy(d);oldb=b;assert not d.get('extensionsUsed') and not d.get('extensionsRequired') and len(d['buffers'])==1
 nodes=d['nodes'];meshes=d['meshes'];parents={c:i for i,n in enumerate(nodes) for c in n.get('children',[])};animated={x['target']['node'] for a in d.get('animations',[]) for x in a['channels']}
 ids=[next(i for i,n in enumerate(nodes) if n.get('name')==name) for name in NAMES];assert len(ids)==len(set(ids))
 def transform(n):return [n.get(x) for x in ['matrix','translation','rotation','scale']]
 owner=nodes[ids[0]];ps=[]
 for i in ids:
  n=nodes[i];assert i not in animated and not n.get('children') and n.get('skin')==owner['skin'] and parents[i]==parents[ids[0]] and transform(n)==transform(owner)
  assert not any(k in n for k in ['weights','extensions']);m=meshes[n['mesh']];assert len(m['primitives'])==1 and not m.get('weights');p=m['primitives'][0];assert p.get('mode',4)==4 and not p.get('targets') and not p.get('extensions');ps.append(p)
 assert all(p.get('material')==ps[0].get('material') and set(p['attributes'])==set(ps[0]['attributes']) for p in ps)
 data=bytearray(b);access=d['accessors'];views=d['bufferViews'];
 def append(acc,a,target):
  while len(data)%4:data.append(0)
  off=len(data);width=a.shape[1]*a.dtype.itemsize;stride=(width+3)//4*4 if target==34962 else width
  if stride!=width:
   padded=np.zeros((len(a),stride),dtype=np.uint8);padded[:,:width]=a.view(np.uint8).reshape(len(a),width);raw=padded.tobytes()
  else:raw=a.tobytes()
  data.extend(raw);vi=len(views);view=dict(buffer=0,byteOffset=off,byteLength=len(raw),target=target)
  if target==34962 and stride!=width:view['byteStride']=stride
  views.append(view);q={k:v for k,v in acc.items() if k in ('componentType','type','normalized')};q.update(bufferView=vi,count=len(a));
  if 'min' in acc:q['min']=a.min(axis=0).tolist()
  if 'max' in acc:q['max']=a.max(axis=0).tolist()
  i=len(access);access.append(q);return i
 sizes=[access[p['attributes']['POSITION']]['count'] for p in ps];newattrs={};merged_arrays={}
 for k in ps[0]['attributes']:
  ix=[p['attributes'][k] for p in ps];a0=access[ix[0]];assert all((access[i]['componentType'],access[i]['type'],access[i].get('normalized',False))==(a0['componentType'],a0['type'],a0.get('normalized',False)) for i in ix)
  aa=np.concatenate([array(d,b,i) for i in ix],axis=0);assert len(aa)==sum(sizes);merged_arrays[k]=aa;newattrs[k]=append(a0,aa,34962)
 offset=0;idx=[]
 for p,size in zip(ps,sizes):
  a=array(d,b,p['indices']).astype(np.uint32);assert len(a)%3==0 and a.max()<size;idx.append(a+offset);offset+=size
 index=np.concatenate(idx);itype=5123 if index.max()<65536 else 5125;index=index.astype(DT[itype]);newidx=append({'componentType':itype,'type':'SCALAR','min':[0],'max':[0]},index,34963)
 # Keep original transforms/nodes and all bones; only change the mesh references.
 meshes.append({'name':'CT2_'+NAMES[0]+'_Joined','primitives':[{'attributes':newattrs,'indices':newidx,'material':ps[0]['material'],'mode':4}]});owner['mesh']=len(meshes)-1
 for i in ids[1:]:nodes[i].pop('mesh');nodes[i].pop('skin')
 # Compact unused mesh, accessor and bufferView definitions and bytes.
 usedm=sorted({n['mesh'] for n in nodes if 'mesh' in n});mm={j:i for i,j in enumerate(usedm)};d['meshes']=[meshes[j] for j in usedm]
 for n in nodes:
  if 'mesh' in n:n['mesh']=mm[n['mesh']]
 prims=[p for m in d['meshes'] for p in m['primitives']];assert all(not p.get('targets') and not p.get('extensions') for p in prims)
 refs=[(p['attributes'],k) for p in prims for k in p['attributes']]+[(p,'indices') for p in prims if 'indices' in p]+[(s,'inverseBindMatrices') for s in d['skins'] if 'inverseBindMatrices' in s]+[(s,k) for a in d.get('animations',[]) for s in a['samplers'] for k in ['input','output']]
 useda=sorted({o[k] for o,k in refs});am={j:i for i,j in enumerate(useda)};d['accessors']=[access[j] for j in useda]
 for o,k in refs:o[k]=am[o[k]]
 viewrefs=[(a,'bufferView') for a in d['accessors'] if 'bufferView' in a]+[(im,'bufferView') for im in d.get('images',[]) if 'bufferView' in im];usedv=sorted({o[k] for o,k in viewrefs});vm={j:i for i,j in enumerate(usedv)};buf=bytearray();newv=[]
 for j in usedv:
  v=copy.deepcopy(views[j]);assert v.get('buffer',0)==0;off=v.get('byteOffset',0);raw=data[off:off+v['byteLength']]
  while len(buf)%4:buf.append(0)
  v['byteOffset']=len(buf);buf.extend(raw);newv.append(v)
 for o,k in viewrefs:o[k]=vm[o[k]]
 d['bufferViews']=newv;d['buffers'][0]['byteLength']=len(buf)
 # Re-read exact values from compact bytes and verify every merged attribute and index.
 pr=d['meshes'][owner['mesh']]['primitives'][0];assert np.array_equal(array(d,buf,pr['indices']),index)
 for k,a in merged_arrays.items():assert np.array_equal(array(d,buf,pr['attributes'][k]),a)
 for a0,a1 in zip(old['animations'],d['animations']):
  assert a0['channels']==a1['channels']
  for s0,s1 in zip(a0['samplers'],a1['samplers']):
   for k in ['input','output']:assert sig(old,oldb,s0[k])==sig(d,buf,s1[k])
 for s0,s1 in zip(old['skins'],d['skins']):
  assert s0['joints']==s1['joints'];assert sig(old,oldb,s0['inverseBindMatrices'])==sig(d,buf,s1['inverseBindMatrices'])
 for im0,im1 in zip(old.get('images',[]),d.get('images',[])):
  if 'bufferView' in im0:
   q=old['bufferViews'][im0['bufferView']];w=d['bufferViews'][im1['bufferView']];assert oldb[q.get('byteOffset',0):q.get('byteOffset',0)+q['byteLength']]==buf[w.get('byteOffset',0):w.get('byteOffset',0)+w['byteLength']]
 assert old.get('materials')==d.get('materials') and old.get('textures')==d.get('textures')
 # Verify all unmerged mesh attributes/index bytes, same node transform and hierarchy.
 for i,(n0,n1) in enumerate(zip(old['nodes'],d['nodes'])):
  assert {k:v for k,v in n0.items() if k not in ('mesh','skin')}=={k:v for k,v in n1.items() if k not in ('mesh','skin')}
  if i in ids or 'mesh' not in n0:continue
  assert n0.get('skin')==n1.get('skin')
  for p0,p1 in zip(old['meshes'][n0['mesh']]['primitives'],d['meshes'][n1['mesh']]['primitives']):
   assert p0.get('material')==p1.get('material')
   for k in p0['attributes']:assert sig(old,oldb,p0['attributes'][k])==sig(d,buf,p1['attributes'][k])
   if 'indices' in p0:assert sig(old,oldb,p0['indices'])==sig(d,buf,p1['indices'])
 j=json.dumps(d,separators=(',',':'),ensure_ascii=False).encode();j+=b' '*(-len(j)%4);buf.extend(b'\0'*(-len(buf)%4));total=12+8+len(j)+8+len(buf);result=struct.pack('<4sII',b'glTF',2,total)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(buf),b'BIN\0')+buf;Path(out).write_bytes(result)
 def counts(z):return sum(len(m['primitives']) for m in z['meshes'])
 print(json.dumps({'originalBytes':len(Path(src).read_bytes()),'candidateBytes':len(result),'originalPrimitives':counts(old),'candidatePrimitives':counts(d),'mergedVertices':sum(sizes),'mergedTriangles':len(index)//3,'animationTracks':sum(len(a['channels']) for a in d['animations']),'allAttributesExact':True,'allUnmergedExact':True,'skinAnimationTexturesExact':True,'sha256':hashlib.sha256(result).hexdigest()},indent=2))

if __name__=='__main__':
 import argparse
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('input');ap.add_argument('output');ap.add_argument('names',nargs='+');args=ap.parse_args();NAMES=args.names;merge(args.input,args.output)

