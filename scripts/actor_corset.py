"""Canonical offline CT2 fitted waist garment. No runtime code or gameplay changes.
Import make_corset in existing Blender authoring scripts. Reuse fixed sculpted mesh;
fit by measured rig landmarks, preserve style via the three supplied materials.
"""
import json, math
from pathlib import Path
PROFILE=Path(__file__).with_name('actor-corset-profile.json')
def make_corset(*,name,rig,lower_center,upper_center,half_width,half_depth,materials,bone_map=None,profile_kind="waistOnly",allow_unapproved_full_bodice=False):
    """Build a fitted corset from the existing shared authored shape.
    Centers are Blender-space xyz of the measured lower & upper torso landmarks;
    half_width/depth are measured torso half-extents + clothing clearance, NOT arbitrary model height.
    Caller must fit and render idle/walk/cast/hurt on actual rig, and prevent skin poke-through.
    materials maps the template slot label to the existing character's material.
    """
    import bpy
    from mathutils import Vector
    assert rig.type=='ARMATURE' and len(lower_center)==len(upper_center)==3
    assert all(math.isfinite(float(x)) for x in (*lower_center,*upper_center,half_width,half_depth))
    assert upper_center[2]>lower_center[2] and half_width>0 and half_depth>0
    profile=json.loads(PROFILE.read_text(encoding='utf-8'))
    bone_map=bone_map or {}; verts=[]; faces=[]; face_mats=[];weights=[];slots=[];seen={}
    assert profile_kind in ('waistOnly','fullBodice')
    source=profile[profile_kind]
    if profile_kind=='fullBodice':
        assert source['status']=='approved' or allow_unapproved_full_bodice,'candidate bodice requires actual visual gate'
        source=source['mesh']
    for part in source:
        slot=part['slot'];assert slot in materials, 'Missing authored material '+slot
        index=len(slots);slots.append(materials[slot]);mapping=[]
        for (x,y,z),binding in zip(part['points'],part['binding']):
            center=Vector(lower_center).lerp(Vector(upper_center),z)
            point=(center.x+x*half_width,center.y+y*half_depth,center.z)
            bind=tuple((bone_map.get(b,b),w) for b,w in binding)
            assert all(rig.data.bones.get(b) for b,w in bind), 'Rig mapping incomplete'
            key=(tuple(round(v,8) for v in point),bind)
            if key not in seen:seen[key]=len(verts);verts.append(point);weights.append(bind)
            mapping.append(seen[key])
        for tri in part['triangles']:faces.append(tuple(mapping[i] for i in tri));face_mats.append(index)
    data=bpy.data.meshes.new(name+' • canonical fitted corset');data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj);obj.parent=rig
    for slot in slots:data.materials.append(slot)
    for p,i in zip(data.polygons,face_mats):p.material_index=i;p.use_smooth=True
    for b in sorted({b for row in weights for b,w in row}):obj.vertex_groups.new(name=b)
    for i,row in enumerate(weights):
        for b,w in row:obj.vertex_groups[b].add([i],w,'REPLACE')
    obj.modifiers.new('Existing shared rig','ARMATURE').object=rig
    obj['ct2_asset_profile']='actor-corset-profile/v1 '+profile_kind;return obj

