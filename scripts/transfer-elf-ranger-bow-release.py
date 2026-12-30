"""Add a proven identical-rig bow release animation without altering meshes/skins/textures."""
import copy, hashlib, json, struct
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
PILOT=ROOT/'assets'/'actors'/'pilot'
CLIP='Ranged_Bow_Release'
def sha(b): return hashlib.sha256(b).hexdigest()
def read(p):
    b=p.read_bytes()
    magic,v,n,jl,jt=struct.unpack_from('<5I',b)
    assert magic==0x46546c67 and v==2 and n==len(b) and jt==0x4e4f534a
    j=json.loads(b[20:20+jl]);bl,bt=struct.unpack_from('<2I',b,20+jl)
    assert bt==0x004e4942 and len(b)==28+jl+bl
    return b,j,bytearray(b[28+jl:])
def emit(p,j,d):
    j['buffers'][0]['byteLength']=len(d)
    jb=json.dumps(j,ensure_ascii=False,separators=(',',':')).encode()
    jb+=b' '*((-len(jb))%4);d+=b'\0'*((-len(d))%4)
    b=struct.pack('<5I',0x46546c67,2,28+len(jb)+len(d),len(jb),0x4e4f534a)+jb+struct.pack('<2I',len(d),0x004e4942)+d
    p.write_bytes(b);return b
def bytes_view(j,d,i):
    v=j['bufferViews'][i];o=v.get('byteOffset',0);return bytes(d[o:o+v['byteLength']])
def acc_bytes(j,d,i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]
    assert 'byteStride' not in v and a['componentType']==5126 and 'sparse' not in a
    n={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]*4*a['count'];o=a.get('byteOffset',0)
    return bytes_view(j,d,a['bufferView'])[o:o+n]
def parent_map(j):return {c:i for i,n in enumerate(j['nodes']) for c in n.get('children',[])}
def bind(j,i):return {k:j['nodes'][i].get(k) for k in ('translation','rotation','scale','matrix')}
def unique_node(j,name):
    ids=[i for i,n in enumerate(j['nodes']) if n.get('name')==name];assert len(ids)==1,(name,ids);return ids[0]
def install(suffix):
    dp=PILOT/f'elf_ranger{suffix}.glb';sp=PILOT/f'imperial_archer{suffix}.glb'
    old,j,d=read(dp);_,s,sd=read(sp);baseline=copy.deepcopy(j);prefix=bytes(d)
    assert not any(a['name']==CLIP for a in j['animations'])
    joints={s['nodes'][i]['name']:i for i in s['skins'][0]['joints']}
    dst_joints={j['nodes'][i]['name']:i for i in j['skins'][0]['joints']}
    assert set(joints)==set(dst_joints) and len(joints)==65
    p1,p2=parent_map(s),parent_map(j)
    for name,i in joints.items():
        k=dst_joints[name];assert bind(s,i)==bind(j,k),name
        if i in p1 and k in p2:assert s['nodes'][p1[i]]['name']==j['nodes'][p2[k]]['name']
    srcbow=unique_node(s,'gear_imperial_bow');dstbow=unique_node(j,'imperial-bow')
    assert s['nodes'][p1[srcbow]]['name']==j['nodes'][p2[dstbow]]['name']=='hand_l'
    sb=s['meshes'][s['nodes'][srcbow]['mesh']]['primitives'];db=j['meshes'][j['nodes'][dstbow]['mesh']]['primitives']
    assert len(sb)==len(db)==4
    for a,b in zip(sb,db):
        assert acc_bytes(s,sd,a['attributes']['POSITION'])==acc_bytes(j,d,b['attributes']['POSITION'])
    view_map={};acc_map={}
    def new_view(raw,template=None):
        d.extend(b'\0'*((-len(d))%4));v=copy.deepcopy(template or {})
        v.update(buffer=0,byteOffset=len(d),byteLength=len(raw));j['bufferViews'].append(v);d.extend(raw)
        return len(j['bufferViews'])-1
    def copy_accessor(i):
        if i in acc_map:return acc_map[i]
        a=copy.deepcopy(s['accessors'][i]);assert 'sparse' not in a;vi=a['bufferView']
        if vi not in view_map:view_map[vi]=new_view(bytes_view(s,sd,vi),s['bufferViews'][vi])
        a['bufferView']=view_map[vi];j['accessors'].append(a);acc_map[i]=len(j['accessors'])-1;return acc_map[i]
    def new_acc(raw,kind,num,mins=None,maxs=None):
        a={'bufferView':new_view(raw),'componentType':5126,'count':num,'type':kind}
        if mins is not None:a.update(min=mins,max=maxs)
        j['accessors'].append(a);return len(j['accessors'])-1
    donor=next(a for a in s['animations'] if a['name']==CLIP);clip=copy.deepcopy(donor)
    for sa in clip['samplers']:sa['input']=copy_accessor(sa['input']);sa['output']=copy_accessor(sa['output'])
    for c,original in zip(clip['channels'],donor['channels']):
        node=original['target']['node'];name=s['nodes'][node]['name'];assert name in joints or node==srcbow
        c['target']['node']=dstbow if node==srcbow else dst_joints[name]
    # Existing elf bow / sword switching: constant keys matching its approved aiming idle.
    idle=next(a for a in j['animations'] if a['name']=='Ranged_Bow_Aiming_Idle')
    duration=max(s['accessors'][a['input']]['max'][0] for a in donor['samplers'])
    ti=new_acc(struct.pack('<2f',0,duration),'SCALAR',2,[0],[duration])
    sword=unique_node(j,'gear-blessed')
    for n in [dstbow,sword]:
        c=next(c for c in idle['channels'] if c['target']=={'node':n,'path':'scale'})
        sa=idle['samplers'][c['sampler']];raw=acc_bytes(j,d,sa['output'])[:12]
        oi=new_acc(raw*2,'VEC3',2);si=len(clip['samplers'])
        clip['samplers'].append({'input':ti,'output':oi,'interpolation':'LINEAR'})
        clip['channels'].append({'sampler':si,'target':{'node':n,'path':'scale'}})
    j['animations'].append(clip)
    for key in ('nodes','meshes','skins','images','materials','textures','scenes','extensionsUsed'): assert j.get(key)==baseline.get(key),key
    assert d[:len(prefix)]==prefix
    # Validate exact every authored donor motion channel bit-for-bit after retargeting.
    for c,original in zip(clip['channels'],donor['channels']):
        a=clip['samplers'][c['sampler']];b=donor['samplers'][original['sampler']]
        for n in ('input','output'):assert acc_bytes(j,d,a[n])==acc_bytes(s,sd,b[n])
    result=emit(dp,j,d)
    return dict(file=dp.name,source=sp.name,oldBytes=len(old),newBytes=len(result),delta=len(result)-len(old),oldSHA256=sha(old),newSHA256=sha(result),duration=duration,channels=len(clip['channels']),originalDonorChannels=len(donor['channels']),addedBufferBytes=len(d)-len(prefix),jointCount=65,bowPrimitives=4)
if __name__=='__main__':
    report=[install(s) for s in ('','-mobile512','-mobile512-rgba')]
    (ROOT/'handoff'/'elf_ranger_bow_release_asset_report.json').write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2))
