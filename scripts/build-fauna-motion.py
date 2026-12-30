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
 'avreshi_cheetah':{
  'CT2_Cheetah_Bite':('idle',{'neck':rx(0,-12,20,7,0),'head':rx(0,12,-16,-8,0),'body':rx(0,-4,5,2,0)}),
  'CT2_Cheetah_Claw':('idle',{'leg_f_r':rx(0,-18,42,17,0),'body':rz(0,8,-9,-2,0),'neck':rx(0,-8,8,3,0),'tail_1':ry(0,8,-15,-5,0)}),
  'CT2_Cheetah_Shred':('idle',{'leg_f_r':rx(0,38,-18,5,0),'leg_f_l':rx(0,-14,40,20,0),'body':rz(0,-9,9,3,0),'tail_1':ry(0,-12,15,4,0)}),
  'CT2_Cheetah_Swipe':('idle',{'leg_f_r':rz(0,-24,30,8,0),'leg_f_l':rx(0,-8,16,0,0),'body':ry(0,-12,24,8,0),'tail_1':ry(0,15,-18,-5,0)}),
 },
 'avreshi_seal':{
  'CT2_Seal_Press':('Swim',{'Head':rx(0,-12,28,18,0),'Fore_L':rz(0,12,-22,-8,0),'Fore_R':rz(0,-12,22,8,0),'Hind_Flippers':rx(0,7,-13,-5,0)}),
  'CT2_Seal_Whirlpool':('Swim',{'Head':ry(0,-16,20,6,0),'Fore_L':rz(0,16,-20,-6,0),'Fore_R':rz(0,12,-17,-3,0),'Hind_Flippers':ry(0,-18,22,7,0)}),
 },
 'avreshi_raven':{
  'CT2_Raven_VisionCall':('Fly',{'Jaw':rx(0,5,24,8,0),'Head':rx(0,-10,-4,0,0),'Neck2':rx(0,-5,4,0,0)}),
 },
 'ancient_red_dragon':{
  'CT2_Dragon_Breath':('Idle',{'Neck1':rx(0,-13,17,10,0),'Neck2':rx(0,-8,12,6,0),'Neck3':rx(0,-6,5,3,0),'Neck4':rx(0,3,-6,-3,0),'Head':rx(0,-9,-16,-9,0),'Jaw':rx(0,8,39,35,0)}),
  'CT2_Dragon_AerialBreath':('Fly',{'Neck1':rx(0,-7,12,8,0),'Neck2':rx(0,-7,9,5,0),'Head':rx(0,-6,-8,-4,0),'Jaw':rx(0,8,38,34,0)}),
  'CT2_Dragon_Claw':('Idle',{'Chest':rz(0,4,-5,-2,0),'Fore_Thigh_R':rx(0,20,-46,-12,0),'Fore_Shin_R':rx(0,35,-18,8,0),'Fore_Ankle_R':rx(0,-16,17,4,0),'Fore_Foot_R':rx(0,-10,20,5,0),'Neck1':rx(0,-5,8,3,0)}),
  'CT2_Dragon_WingBlast':('Idle',{'Wing_Arm_L':rz(0,27,-18,-9,0),'Wing_Arm_R':rz(0,-27,18,9,0),'Wing_Fore_L':rz(0,12,-10,-4,0),'Wing_Fore_R':rz(0,-12,10,4,0),'Chest':rx(0,-8,9,3,0),'Head':rx(0,5,-5,0,0)}),
  'CT2_Dragon_TailSweep':('Idle',{'Hips':ry(0,-7,9,3,0),**{f'Tail{i}':ry(0,-15-i*2,20+i*2,8+i,0) for i in range(1,8)},'Chest':ry(0,8,-9,-2,0)}),
 },
 'lava_stone_giant':{
  'CT2_Giant_Quake':('Idle',{'Arm_L':rx(0,-100,-5,-18,0),'Arm_R':rx(0,-100,-5,-18,0),'Forearm_L':rx(0,-40,15,6,0),'Forearm_R':rx(0,-40,15,6,0),'Spine':rx(0,-10,27,10,0),'Chest':rx(0,-8,15,5,0),'Head':rx(0,10,-20,-8,0)}),
  'CT2_Giant_Toss':('Idle',{'Arm_R':rx(0,-15,-100,-45,0),'Arm_L':rx(0,-12,-85,-33,0),'Forearm_R':rx(0,-65,-18,-35,0),'Forearm_L':rx(0,-40,-12,-16,0),'Chest':rx(0,16,-19,-7,0),'Spine':rx(0,10,-11,-5,0),'Head':rx(0,6,9,4,0)}),
 },
 'ancient_treant':{
  'CT2_Treant_RootSnare':('idle',{'upperarm_l':rx(0,-42,-25,-10,0),'upperarm_r':rx(0,-42,-25,-10,0),'lowerarm_l':rx(0,-30,30,8,0),'lowerarm_r':rx(0,-30,30,8,0),'spine_02':rx(0,-6,8,3,0),'spine_03':rx(0,-7,8,4,0),'head':rx(0,5,-8,-4,0)}),
 },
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
