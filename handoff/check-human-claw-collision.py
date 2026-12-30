import bpy,json,re
from pathlib import Path
from mathutils.bvhtree import BVHTree
root=Path.cwd();bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(root/'assets/actors/pilot/elf_shapeshifter-mobile512-rgba.glb'))
clip='CT2_Elf_HumanClaw';f=[]
for ob in bpy.data.objects:
 ad=ob.animation_data
 if ad:
  for tr in ad.nla_tracks:
   ok=clip in tr.name or any(clip in s.action.name for s in tr.strips if s.action);tr.mute=not ok
   if ok:f.extend([(s.frame_start,s.frame_end) for s in tr.strips])
  if ad.action and clip not in ad.action.name:ad.action=None
assert f
f0,f1=min(x[0] for x in f),max(x[1] for x in f)
arm=next(o for o in bpy.data.objects if o.type=='MESH' and 'Ranger_Arms' in o.name)
right={v.index for v in arm.vertex_groups if re.search(r'(hand_r|(?:index|middle|ring|pinky|thumb)_\d+(?:_leaf)?_r)$',v.name)}
left={v.index for v in arm.vertex_groups if re.search(r'(upperarm_l|lowerarm_l|hand_l|(?:index|middle|ring|pinky|thumb)_\d+(?:_leaf)?_l)$',v.name)}
assert right and left
def mask(ids):return {v.index for v in arm.data.vertices if sum(g.weight for g in v.groups if g.group in ids)>.6}
rm,lm=mask(right),mask(left);assert rm and lm
def tree(ob,dg,subset=None):
 ev=ob.evaluated_get(dg);me=ev.to_mesh();pts=[ev.matrix_world@v.co for v in me.vertices];polys=[tuple(p.vertices) for p in me.polygons if subset is None or all(i in subset for i in p.vertices)];ev.to_mesh_clear();assert polys
 return BVHTree.FromPolygons(pts,polys,all_triangles=False),len(polys)
targets=[o for o in bpy.data.objects if o.type=='MESH' and ('Ranger_Body' in o.name or o.name=='Head')]
assert len(targets)>=2
rows=[]
for i in range(21):
 phase=i/20;t=f0+(f1-f0)*phase;bpy.context.scene.frame_set(int(t),subframe=t-int(t));bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
 r,n=tree(arm,dg,rm);l,m=tree(arm,dg,lm);over={o.name:len(r.overlap(tree(o,dg)[0])) for o in targets};over['opposite_arm']=len(r.overlap(l));rows.append({'phase':phase,'handFaces':n,'oppositeArmFaces':m,'collisions':over})
print('hand',len(rm),'opposite',len(lm),'actual collisions',[(x['phase'],x['collisions']) for x in rows if any(x['collisions'].values())],flush=True)
(root/'handoff'/'elf_human_claw_collision.json').write_text(json.dumps(rows,indent=2))
