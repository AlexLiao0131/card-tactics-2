import bpy, json, math, re, struct
from pathlib import Path
from mathutils.bvhtree import BVHTree
root=Path.cwd();report=[]
for id,names in [('ophi',['Cast','CT2_Ophi_BackstepJump']),('reina',['CT2_Reina_CommandAura'])]:
 for ob in list(bpy.data.objects):bpy.data.objects.remove(ob,do_unlink=True)
 fglb=root/'assets'/'actors'/'pilot'/(id+'-integrated-mobile512-rgba.glb');blob=fglb.read_bytes();jl=struct.unpack_from('<I',blob,12)[0];gltf=json.loads(blob[20:20+jl]);head_indices=[n['mesh'] for n in gltf['nodes'] if n.get('mesh') is not None and n['name'].endswith('-Head')];assert len(head_indices)==1;head_mesh='Mesh_'+str(head_indices[0]);bpy.ops.import_scene.gltf(filepath=str(fglb))
 for clip in names:
  f=[]
  for ob in bpy.data.objects:
   ad=ob.animation_data
   if not ad:continue
   for tr in ad.nla_tracks:
    ok=clip==tr.name or any(clip==strip.action.name or strip.action.name.endswith('_'+clip) for strip in tr.strips if strip.action)
    # Exact clip name or suffix prefixed by animated object name.
    if not ok:ok=any(clip in strip.action.name for strip in tr.strips if strip.action) or clip in tr.name
    tr.mute=not ok
    if ok:f.extend([(s.frame_start,s.frame_end) for s in tr.strips])
   if ad.action and clip not in ad.action.name:ad.action=None
  assert f
  f0,f1=min(x[0] for x in f),max(x[1] for x in f)
  results=[]
  for phase in [i/20 for i in range(21)]:
   t=f0+(f1-f0)*phase;bpy.context.scene.frame_set(int(t),subframe=t-int(t));bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
   heads=[];bows=[]
   for ob in bpy.data.objects:
    if ob.type!='MESH':continue
    h=ob.name==head_mesh or ob.name.startswith(head_mesh+'.') or ob.data.name==head_mesh or ob.data.name.startswith(head_mesh+'.')
    bow='Livia-ranger_bow' in ob.name or 'Livia-bow-string' in ob.name
    if not (h or bow):continue
    ev=ob.evaluated_get(dg);mesh=ev.to_mesh();pts=[ev.matrix_world@v.co for v in mesh.vertices]
    if pts:
     extent=max((max(p[k] for p in pts)-min(p[k] for p in pts)) for k in range(3))
     if extent>.005:
      tree=BVHTree.FromPolygons(pts,[tuple(p.vertices) for p in mesh.polygons],all_triangles=False)
      (heads if h else bows).append((ob.name,tree,pts))
    ev.to_mesh_clear()
   assert heads and bows,(id,clip,phase,[x.name for x in bpy.data.objects if x.type=='MESH'])
   overlap=[]
   for hn,h,_ in heads:
    for bn,b,_ in bows:
     collisions=h.overlap(b)
     if collisions:overlap.append((hn,bn,len(collisions)))
   results.append({'phase':phase,'heads':[x[0] for x in heads],'bows':[x[0] for x in bows],'intersections':overlap})
  row={'id':id,'clip':clip,'samples':results};report.append(row)
  print(id,clip,'sample intersections',sum(bool(x['intersections']) for x in results),'max',max(sum(z[2] for z in x['intersections']) for x in results),flush=True)
(root/'handoff'/'native_bow_head_collision.json').write_text(json.dumps(report,indent=2))
