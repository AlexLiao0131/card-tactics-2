import bpy,json,re,struct
from pathlib import Path
from mathutils.bvhtree import BVHTree
root=Path.cwd();f=root/'assets/actors/pilot/ophi-integrated-mobile512-rgba.glb';b=f.read_bytes();n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n]);bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(f))
def meshes(match):
 idx=[n['mesh'] for n in g['nodes'] if n.get('mesh') is not None and match(n['name'])]
 return [o for o in bpy.data.objects if o.type=='MESH' and any(o.name=='Mesh_'+str(x) or o.name.startswith('Mesh_'+str(x)+'.') for x in idx)]
head=meshes(lambda n:n.endswith('-Head'));body=meshes(lambda n:n.endswith('-Ranger_Body'));arms=meshes(lambda n:'Ranger_Arms_primitive' in n);bows=[o for o in bpy.data.objects if o.type=='MESH' and ('Livia-ranger_bow' in o.name or 'Livia-bow-string' in o.name)]
assert len(head)==len(body)==1 and len(arms)==2 and len(bows)==4,(head,body,arms,bows)
def mask(ob,pattern):
 ids={v.index for v in ob.vertex_groups if re.search(pattern,v.name)}
 return {v.index for v in ob.data.vertices if sum(x.weight for x in v.groups if x.group in ids)>.6}
right=[(o,mask(o,r'-(hand_r|(?:index|middle|ring|pinky|thumb)_\d+(?:_leaf)?_r)$')) for o in arms];left=[(o,mask(o,r'-(upperarm_l|lowerarm_l|hand_l|(?:index|middle|ring|pinky|thumb)_\d+(?:_leaf)?_l)$')) for o in arms]
right=[(o,m) for o,m in right if m];left=[(o,m) for o,m in left if m];assert right and left
def tree(ob,dg,subset=None):
 ev=ob.evaluated_get(dg);m=ev.to_mesh();pts=[ev.matrix_world@v.co for v in m.vertices];polys=[tuple(p.vertices) for p in m.polygons if subset is None or all(i in subset for i in p.vertices)];ev.to_mesh_clear()
 return (BVHTree.FromPolygons(pts,polys,all_triangles=False),len(polys)) if polys else (None,0)
out=[]
for clip in ['CT2_Ophi_SongStart','CT2_Ophi_SongLoop']:
 frames=[]
 for ob in bpy.data.objects:
  ad=ob.animation_data
  if ad:
   for tr in ad.nla_tracks:
    ok=clip in tr.name or any(clip in s.action.name for s in tr.strips if s.action);tr.mute=not ok
    if ok:frames.extend([(s.frame_start,s.frame_end) for s in tr.strips])
   if ad.action and clip not in ad.action.name:ad.action=None
 assert frames
 start,end=min(x[0] for x in frames),max(x[1] for x in frames);rows=[]
 for i in range(21):
  phase=i/20;t=start+(end-start)*phase;bpy.context.scene.frame_set(int(t),subframe=t-int(t));bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
  rt=[(o.name,*tree(o,dg,m)) for o,m in right];lt=[(o.name,*tree(o,dg,m)) for o,m in left];ht=[(o.name,*tree(o,dg)) for o in head+body];bt=[(o.name,*tree(o,dg)) for o in bows]
  rt=[x for x in rt if x[1]];lt=[x for x in lt if x[1]];assert rt and lt
  co=[(rn,bn,len(c)) for rn,r,_ in rt for bn,b,_ in lt+ht+bt if (c:=r.overlap(b))]
  bow_head=[(rn,bn,len(c)) for rn,r,_ in bt for bn,b,_ in ht if (c:=r.overlap(b))]
  rows.append({'phase':phase,'handFaces':sum(t[2] for t in rt),'oppositeArmFaces':sum(t[2] for t in lt),'collisions':co,'bowBodyCollisions':bow_head})
 print(clip,'hand',[(r['phase'],r['collisions']) for r in rows if r['collisions']],'bow',[(r['phase'],r['bowBodyCollisions']) for r in rows if r['bowBodyCollisions']],flush=True);out.append({'clip':clip,'samples':rows})
(root/'handoff'/'elf_song_collision.json').write_text(json.dumps(out,indent=2))
