import bpy,json
from pathlib import Path
from mathutils.bvhtree import BVHTree
root=Path.cwd();bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(root/'assets/actors/pilot/church_saint-mobile512-rgba.glb'))
staff=bpy.data.objects.get('church_royal_saint_staff');assert staff
weapons=[ob for ob in staff.children_recursive if ob.type=='MESH'];assert len(weapons)==8
# Exclude hands/forearms that deliberately grip the staff. Check actual head,
# body, formal gown, collar and mantle meshes for unintended weapon overlap.
terms=['Head','Peasant_Body','closed ceremonial ivory floor gown','gold-embroidered ivory pilgrimage collar','ivory triple ceremonial mantle','ivory pleated underskirt']
body=[o for o in bpy.data.objects if o.type=='MESH' and any(o.name==s or o.name.startswith(s+'.') for s in terms)];assert len(body)>=5,[(o.name,o.type) for o in bpy.data.objects]
def tree(ob,dg):
 ev=ob.evaluated_get(dg);m=ev.to_mesh();pts=[ev.matrix_world@v.co for v in m.vertices];polys=[tuple(p.vertices) for p in m.polygons];ev.to_mesh_clear();return BVHTree.FromPolygons(pts,polys,all_triangles=False)
out=[]
for clip in ['CT2_Saint_Judgement','CT2_Saint_Sanctuary']:
 f=[]
 for ob in bpy.data.objects:
  ad=ob.animation_data
  if ad:
   for tr in ad.nla_tracks:
    ok=clip in tr.name or any(clip in s.action.name for s in tr.strips if s.action);tr.mute=not ok
    if ok:f.extend([(s.frame_start,s.frame_end) for s in tr.strips])
   if ad.action and clip not in ad.action.name:ad.action=None
 assert f
 f0,f1=min(x[0] for x in f),max(x[1] for x in f)
 rows=[]
 for i in range(21):
  phase=i/20;t=f0+(f1-f0)*phase;bpy.context.scene.frame_set(int(t),subframe=t-int(t));bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
  w=[(ob.name,tree(ob,dg)) for ob in weapons];targets=[(ob.name,tree(ob,dg)) for ob in body]
  overlap=[(wn,bn,len(co)) for wn,a in w for bn,b in targets if (co:=a.overlap(b))]
  rows.append({'phase':phase,'weapons':len(w),'bodyTargets':len(targets),'collisions':overlap})
 print(clip,'overlap',[(r['phase'],r['collisions']) for r in rows if r['collisions']],flush=True);out.append({'clip':clip,'samples':rows})
(root/'handoff'/'saint_ritual_collision.json').write_text(json.dumps(out,indent=2))
