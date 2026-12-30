"""Bake distinct native-skeleton skill gestures; existing geometry/material/rig data is immutable.
Angles in local parent space follow actual GLB bind axes. Root translation remains source-authored.
"""
import json, struct, math, argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/"assets/actors/pilot"
T=[0,.20,.50,.73,1.]
def norm(q):
    m=math.sqrt(sum(x*x for x in q))
    return tuple(x/m for x in q)
def mul(a,b):
    x,y,z,w=a; u,v,t,s=b
    return norm((w*u+x*s+y*t-z*v,w*v-x*t+y*s+z*u,w*t+x*v-y*u+z*s,w*s-x*u-y*v-z*t))
def axis(a,d):
    v=math.radians(d)*.5;q=[0.,0.,0.,math.cos(v)];q[a]=math.sin(v);return q
def rx(*v): return (0,v)
def ry(*v): return (1,v)
def rz(*v): return (2,v)
# Real dragon/giant/seal/treant skeleton axes are +Y up and +Z forward.
# Cheetah front/back limbs have native X-axis swing, evidenced by PouncePass.
SCENES={
 'lava_stone_giant':{
  'CT2_Giant_RockCarry':('Idle',{'Arm_R':rx(-43,-43,-43,-43,-43),'Forearm_R':rx(-55,-55,-55,-55,-55),'Hand_R':rx(16,16,16,16,16)}),
  'CT2_Giant_RockCarryWalk':('Walk',{'Arm_R':rx(-43,-43,-43,-43,-43),'Forearm_R':rx(-55,-55,-55,-55,-55),'Hand_R':rx(16,16,16,16,16)}),
  'CT2_Giant_RockThrow':('Idle',{'Arm_R':rx(-43,-112,-75,-30,0),'Forearm_R':rx(-55,-50,-5,0,0),'Hand_R':rx(16,14,-5,0,0),'Spine':rx(0,-9,9,3,0),'Chest':ry(0,15,-10,-4,0)}),
  'CT2_Giant_RockSmash':('Idle',{'Arm_R':rx(-43,-120,-40,-8,0),'Forearm_R':rx(-55,-35,-20,0,0),'Shoulder_R':rz(0,0,20,5,0),'Hand_R':rx(16,5,-12,0,0),'Arm_L':rx(0,-95,8,-5,0),'Forearm_L':rx(0,-35,12,0,0),'Spine':rx(0,-8,22,7,0),'Chest':rx(0,-10,17,4,0)})
 },
 'ancient_treant':{
  'CT2_Treant_RockCarry':('idle',{'upperarm_r':rx(-20,-20,-20,-20,-20),'lowerarm_r':rx(-35,-35,-35,-35,-35),'hand_r':rx(10,10,10,10,10)}),
  'CT2_Treant_RockCarryWalk':('move',{'upperarm_r':rx(-20,-20,-20,-20,-20),'lowerarm_r':rx(-35,-35,-35,-35,-35),'hand_r':rx(10,10,10,10,10)}),
  'CT2_Treant_RockThrow':('idle',{'upperarm_r':rx(-20,-100,-55,-20,0),'lowerarm_r':rx(-35,-48,-5,3,0),'hand_r':rx(10,10,-6,0,0),'spine_02':rx(0,-6,10,4,0),'spine_03':rx(0,-7,8,2,0),'chest':ry(0,12,-8,-4,0)}),
 }
}
def edit(file,defs,source):
    raw=source.read_bytes()
    n,typ=struct.unpack_from('<I4s',raw,12)
    assert typ==b'JSON'
    j=json.loads(raw[20:20+n]);length,typ=struct.unpack_from('<I4s',raw,20+n)
    assert typ==b'BIN\0'
    data=bytearray(raw[28+n:28+n+length]);old=len(data)
    nodes={node['name']:i for i,node in enumerate(j['nodes']) if 'name' in node}
    cache={}
    def read(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];dim={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
        assert a['componentType']==5126 and 'sparse' not in a
        off=v.get('byteOffset',0)+a.get('byteOffset',0)
        return [struct.unpack_from('<'+'f'*dim,data,off+k*v.get('byteStride',4*dim)) for k in range(a['count'])]
    def append(values,kind,mins=False):
        payload=b''.join(struct.pack('<'+'f'*len(row),*row) for row in values)
        key=(kind,payload)
        if key in cache:return cache[key]
        off=len(data);data.extend(payload);data.extend(b'\0'*(-len(data)%4))
        vi=len(j['bufferViews']);j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(payload)})
        a={'bufferView':vi,'componentType':5126,'count':len(values),'type':kind}
        if mins:a.update(min=[min(x[0] for x in values)],max=[max(x[0] for x in values)])
        ai=len(j['accessors']);j['accessors'].append(a);cache[key]=ai;return ai
    def sample(ts,vs,t,rotation,step=False):
        if t<=ts[0][0]:return vs[0]
        for i in range(1,len(ts)):
            if t<=ts[i][0]:
                if step:return vs[i] if t==ts[i][0] else vs[i-1]
                a,b=vs[i-1],vs[i];u=(t-ts[i-1][0])/(ts[i][0]-ts[i-1][0])
                if rotation and sum(x*y for x,y in zip(a,b))<0:b=tuple(-x for x in b)
                s=tuple(x+(y-x)*u for x,y in zip(a,b));return norm(s) if rotation else s
        return vs[-1]
    for name,(base,offsets) in defs.items():
        assert name not in [x['name'] for x in j['animations']]
        src=next(x for x in j['animations'] if x['name']==base)
        missing=set(offsets)-set(nodes);assert not missing,(file,missing)
        duration=max(read(sp['input'])[-1][0] for sp in src['samplers']);out={'name':name,'channels':[],'samplers':[]}
        seen=set()
        for c in src['channels']:
            target=c['target'];idx=target['node'];path=target['path'];sp=src['samplers'][c['sampler']]
            if path not in ('rotation','translation','scale'):continue
            assert sp.get('interpolation','LINEAR') in ('LINEAR','STEP'),(file,base)
            key=j['nodes'][idx].get('name')
            if path!='rotation' or key not in offsets:
                si=len(out['samplers']);out['samplers'].append(dict(sp))
                out['channels'].append({'sampler':si,'target':dict(target)});continue
            ts=read(sp['input']);vs=read(sp['output'])
            # Original timestamp union preserves every existing flight/swim key.
            times=sorted(set(x[0] for x in ts)|set(p*duration for p in T))
            # Collapse nearly-identical f32 times (glTF input must be strict).
            times=list(dict.fromkeys(struct.unpack('<f',struct.pack('<f',t))[0] for t in times))
            axis_id,values=offsets[key]
            def offset(t):
                return sample([(p*duration,) for p in T],[(v,) for v in values],t,False)[0]
            vals=[mul(axis(axis_id,offset(t)),sample(ts,vs,t,True,sp.get('interpolation')=='STEP')) for t in times];seen.add(key)
            ti=append([(t,) for t in times],'SCALAR',True)
            ai=append(vals,'VEC4');si=len(out['samplers']);out['samplers'].append({'input':ti,'output':ai,'interpolation':'LINEAR'});out['channels'].append({'sampler':si,'target':dict(target)})
        for key in set(offsets)-seen:
            idx=nodes[key];axis_id,v=offsets[key];q=j['nodes'][idx].get('rotation',[0,0,0,1])
            vals=[mul(axis(axis_id,d),q) for d in v]
            ti=append([(p*duration,) for p in T],'SCALAR',True)
            ai=append(vals,'VEC4');si=len(out['samplers']);out['samplers'].append({'input':ti,'output':ai,'interpolation':'LINEAR'});out['channels'].append({'sampler':si,'target':{'node':idx,'path':'rotation'}})
        j['animations'].append(out)
    j['buffers'][0]['byteLength']=len(data)
    js=json.dumps(j,ensure_ascii=False,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
    output=struct.pack('<4sII',b'glTF',2,28+len(js)+len(data))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(data),b'BIN\0')+data
    assert output[-len(data):-len(data)+old]==raw[28+n:28+n+length]
    file.write_bytes(output);print(file.name,len(raw),len(output),len(defs))
parser=argparse.ArgumentParser(); parser.add_argument("--source-dir",type=Path,required=True);args=parser.parse_args()
assert args.source_dir.resolve()!=ROOT.resolve(), "Use immutable source directory"
for actor,defs in SCENES.items():
    for file in sorted(ROOT.glob(actor+'*.glb')):
        if file.stem==actor or file.stem.startswith(actor+'-'):edit(file,defs,args.source_dir/file.name)
