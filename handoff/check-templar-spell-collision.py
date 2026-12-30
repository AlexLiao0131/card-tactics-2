import bpy,json
from pathlib import Path
from mathutils.bvhtree import BVHTree
root=Path.cwd();out=[]
def tree(ob,dg):
 ev=ob.evaluated_get(dg);m=ev.to_mesh();pts=[ev.matrix_world@v.co for v in m.vertices];polys=[tuple(p.vertices) for p in m.polygons];ev.to_mesh_clear();return BVHTree.FromPolygons(pts,polys,all_triangles=False)
for id,clips in [('church_templar_hero',['CT2_Templar_HolyGuard','CT2_Templar_Blessing']),('church_templar',['CT2_Templar_HolyBolt'])]:
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(root/'assets/actors/pilot'/(id+'-mobile512-rgba.glb')))
 sword=next(o for o in bpy.data.objects if o.type=='MESH' and 'broad-broad_greatsword' in o.name)
 terms=['Head','Ranger_Body','Ranger_Pauldron','Ranger_Legs','articulated-cuirass','weight-bound-shoulder','gold-upper-plate','shoulder-gold','royal-tail','ivory-front-drape','Ornamented_Great_Helm']
 body=[o for o in bpy.data.objects if o.type=='MESH' and any(o.name==s or o.name.startswith(s+'-') or o.name.startswith(s+'.') for s in terms)];assert len(body)>=4
 for clip in clips:
  f=[]
  for ob in bpy.data.objects:
   ad=ob.animation_data
   if ad:
    for tr in ad.nla_tracks:
     ok=clip in tr.name or any(clip in s.action.name for s in tr.strips if s.action);tr.mute=not ok
     if ok:f.extend([(s.frame_start,s.frame_end) for s in tr.strips])
    if ad.action and clip not in ad.action.name:ad.action=None
  assert f
  f0,f1=min(x[0] for x in f),max(x[1] for x in f);rows=[]
  for i in range(21):
   phase=i/20;t=f0+(f1-f0)*phase;bpy.context.scene.frame_set(int(t),subframe=t-int(t));bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();w=tree(sword,dg)
   overlap=[(ob.name,len(co)) for ob in body if (co:=w.overlap(tree(ob,dg)))]
   rows.append({'phase':phase,'bodyTargets':len(body),'collisions':overlap})
  print(id,clip,'sword overlap',[(r['phase'],r['collisions']) for r in rows if r['collisions']],flush=True);out.append({'id':id,'clip':clip,'samples':rows})
(root/'handoff'/'templar_spell_collision.json').write_text(json.dumps(out,indent=2))
