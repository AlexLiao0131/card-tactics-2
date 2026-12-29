"""Offline Blender 5.2 authoring. Run from repository root, factory settings."""
import bpy, math, json, struct, pathlib
from mathutils import Vector
root=pathlib.Path.cwd()
pilot=root/'assets/actors/pilot'
out=root/'handoff/darkelf-local'
out.mkdir(exist_ok=True,parents=True)
roles=['oathblade','wayfarer','hexarcher','veilweaver','bondbreaker']
bases=['imperial_swordsman','imperial_swordsman','imperial_archer','imperial_mage','imperial_mage']
accents=[(.67,.30,.11),(.13,.53,.46),(.44,.24,.78),(.15,.48,.71),(.84,.58,.19)]
def mat(name,rgb,m=0):
 a=bpy.data.materials.new(name);a.diffuse_color=(*rgb,1);a.use_nodes=True
 bs=a.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*rgb,1);bs.inputs['Metallic'].default_value=m
 return a
def loft(ob,bone,rings,material,n=12,open=False):
 # Segmented pointed crests, tailored cowls and scale armor in rig coordinates.
 mesh=bpy.data.meshes.new(ob);verts=[];faces=[]
 for x,y,z,w,d in rings:
  for i in range(n):
   a=(i/(n-1)*4.65-.755) if open else 2*math.pi*i/n
   verts.append((x+w*math.cos(a),y+d*math.sin(a),z))
 for j in range(len(rings)-1):
  for i in range(n-int(open)):
   a=j*n+i;b=j*n+(i+1)%n;faces.append((a,b,b+n,a+n))
 if not open:faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
 mesh.from_pydata(verts,[],faces);mesh.update()
 obj=bpy.data.objects.new(ob,mesh);bpy.context.collection.objects.link(obj);mesh.materials.append(material)
 if isinstance(bone,str):
  assert arm.data.bones.get(bone),bone
  obj.parent=arm;obj.vertex_groups.new(name=bone).add(list(range(len(verts))),1,'REPLACE')
  obj.modifiers.new('Bind','ARMATURE').object=arm
 else:obj.parent=bone
 return obj
def pack(dest,mobile):
 # Keep the original shared texture cache. Drop redundant constant rest channels.
 with dest.open('rb') as f:
  f.seek(12);n=struct.unpack('<I',f.read(4))[0];f.read(4);d=json.loads(f.read(n));f.read(8);blob=f.read()
 for img in d.get('images',[]):
  path='shared-512-rgba/'+img['name']+'.png'
  assert (pilot/path).exists()
  img.pop('bufferView');img['uri']=path
 def keep(ch,a):
  sampler=a['samplers'][ch['sampler']];ac=d['accessors'][sampler['output']]
  if ac['count']>2:return True
  t=ch['target'];key=t['path'];dim=4 if key=='rotation' else 3
  base=d['nodes'][t['node']].get(key,{'scale':[1]*3,'translation':[0]*3,'rotation':[0,0,0,1]}[key])
  off=d['bufferViews'][ac['bufferView']].get('byteOffset',0)+ac.get('byteOffset',0)
  return any(abs(v-base[k%dim])>1e-5 for k,v in enumerate(struct.unpack_from('<'+'f'*(dim*ac['count']),blob,off)))
 for a in d['animations']:
  channels=[];samplers=[]
  for c in a['channels']:
   if not keep(c,a):continue
   samplers.append(a['samplers'][c['sampler']]);c['sampler']=len(samplers)-1;channels.append(c)
  a['channels']=channels;a['samplers']=samplers
 # Compact accessor and buffer tables after removing redundant animation samples.
 access=[];views=[];ai={};vi={};data=bytearray()
 def use(owner,key):
  idx=owner[key]
  if idx not in ai:
   ac=d['accessors'][idx];ai[idx]=len(access);access.append(ac)
   j=ac['bufferView']
   if j not in vi:
    view=d['bufferViews'][j];start=view.get('byteOffset',0)
    vi[j]=len(views);views.append(view);view['byteOffset']=len(data)
    data.extend(blob[start:start+view['byteLength']]);data.extend(bytes(-len(data)%4))
   ac['bufferView']=vi[j]
  owner[key]=ai[idx]
 for m in d['meshes']:
  for p in m['primitives']:
   use(p,'indices')
   for k in p['attributes']:use(p['attributes'],k)
   assert not p.get('targets')
 for sk in d['skins']:use(sk,'inverseBindMatrices')
 for a in d['animations']:
  for s in a['samplers']:
   use(s,'input');use(s,'output')
 d.update(accessors=access,bufferViews=views,buffers=[{'byteLength':len(data)}])
 meta=json.dumps(d,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
 dest.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(data),len(meta),b'JSON')+meta+struct.pack('<I4s',len(data),b'BIN\0')+data)
def build(i):
 global arm
 id='darkelf_'+roles[i]
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.ops.import_scene.gltf(filepath=str(pilot/(bases[i]+'-mobile512-rgba.glb')))
 scene=bpy.context.scene;arm=next(o for o in scene.objects if o.type=='ARMATURE')
 arm.data.pose_position='REST';bpy.context.view_layer.update()
 skin=mat('Ash lilac',(.29,.20,.32));steel=mat('Burnished slate',(.09,.12,.18),.48)
 accent=mat('Enamel',accents[i],.33);cloth=mat('Woven ink',(.049,.032,.097));bronze=mat('Pale brass',(.63,.43,.22),.72)
 # Keep authored hands, face and gait. Build a new hood instead of soldier hair.
 for o in list(scene.objects):
  if o.type!='MESH':continue
  if o.name.startswith(('Hair','Ranger_Pauldron')):bpy.data.objects.remove(o,do_unlink=True);continue
  if not o.data.materials:continue
  for j,m in enumerate(o.data.materials):
   if not m:continue
   if 'skin' in m.name.lower():o.data.materials[j]=skin
   elif 'Eyes' in o.name or 'brows' in o.name:continue
   elif o.name.startswith('sword'):o.data.materials[j]=[steel,bronze,cloth][j]
   elif 'bow' in o.name:o.data.materials[j]=[steel,bronze,accent,accent][j]
   else:o.data.materials[j]=steel if any(t in o.name for t in ['Feet','Bracer','staff']) else cloth
  if o.name.startswith('sword'):
   assert o.parent_bone=='hand_r'
   for v in o.data.vertices:
    if v.co.z>.098:
     t=(v.co.z-.098)/.862
     v.co.z=.098+t*(.58 if i==0 else .255)
     v.co.x=v.co.x*(1 if i==0 else .78)+t*t*(.105 if i==0 else -.043)
    elif i==1 and abs(v.co.x)>.04:v.co.x*=.54
  if o.name.startswith('staff'):
   print('STAFF',o.name,o.parent.name if o.parent else None, o.parent_type, o.parent_bone,flush=True)
   for side in [-1,1]:
    if i==3:
     loft('Incense fins',o,[(0,0,.82,.023,.02),(.085*side,0,.96,.033,.021),(.054*side,0,1.14,.004,.003)],bronze,6)
    else:
     loft('Unsealed fork',o,[(0,0,.91,.021,.021),(.14*side,0,1.02,.024,.017),(.06*side,0,1.16,.009,.006)],bronze,4)
   loft('Focus',o,[(0,-.04,.9,.003,.003),(0,-.04,1.02,.057,.057),(0,-.04,1.12,.003,.003)],accent,6)
  if o.name.startswith('gear_imperial_bow'):
   assert o.parent_bone=='hand_l'
   for v in o.data.vertices:
    if abs(v.co.y)>.4:v.co.z+=.05*((abs(v.co.y)-.4)/.124)**2
 for side in [-1,1]:
  loft('Leaf ear','Head',[(.077*side,.015,1.61,.018,.025),(.105*side,.018,1.67,.025,.024),(.195*side,.044,1.734,.002,.002)],skin,8)
  loft('Temple cuff','Head',[(.117*side,.022,1.671,.019,.024),(.13*side,.025,1.684,.016,.021)],bronze,8)
  for j in range([4,1,2,3,2][i] if side<0 or i!=2 else 0):
   z=1.32+j*.046
   x=(.207-.009*j)*side
   loft('Overlapping scale','spine_03',[(x,0,z,.102,.136),(x,0,z+.012,.106,.14),(x*.93,0,z+.081,.067,.101)],steel if j%2==0 else accent,8)
 # Hood leaves the face open toward -Y. Separate broken diadem for the adjudicator.
 peak=[1.842,1.89,1.835,1.951,1.86][i]
 loft('Split hood','Head',[(0,.022,1.538,.144,.136),(0,.008,1.7,.117,.151),(0,.003,1.784,.112,.148),(0,.064,peak,.008,.008)],cloth,22,True)
 loft('Crown','Head',[(0,0,1.735,.106,.134),(0,0,1.758,.113,.14),(0,.035,peak,.012,.011)],steel if i==0 else cloth,18)
 loft('Brow trim','Head',[(0,0,1.735,.108,.137),(0,0,1.75,.115,.142)],accent,18)
 if i in (0,2,4):
  for side in [-1,1]:
   for k in range([1,0,3,0,2][i]):
    loft('Split crest','Head',[(.082*side,-.058+.047*k,1.747,.026,.035),((.114+.015*k)*side,-.02+.047*k,1.804,.016,.024),((.14+.027*k)*side,.02+.07*k,1.91-.038*k,.002,.001)],bronze if i!=2 else accent,5)
 if i in (1,3):
  loft('Dust scarf','Head',[(0,-.005,1.52,.105,.129),(0,-.009,1.606,.106,.133),(0,-.011,1.637,.1,.127)],accent,18)
 for j in range(3):
  loft('Collar','spine_03',[(0,-.02,1.385+j*.035,.202-j*.016,.169-j*.014),(0,-.02,1.425+j*.035,.188-j*.016,.154-j*.014)],bronze if j==1 else cloth,16)
 for j in range(i+1):
  x=(j-i/2)*.046
  loft('Oath shard','spine_03',[(x,-.174,1.20+.032*abs(j-i/2),.001,.002),(x,-.181,1.313,.023,.013),(x,-.171,1.384,.006,.006)],accent,4)
 # Split waist panels follow the belt, leaving the leading knee free.
 for k in range([7,3,5,10,12][i]):
  count=[7,3,5,10,12][i]
  a=math.tau*k/count+.125
  x,y=math.sin(a),math.cos(a)
  length=[.22,.145,.165,.32,.4][i]*(.85+.15*math.cos(3*a))
  if i==1 and y<0:continue
  for j in range(2 if i>=3 else 1):
   z=1.04-.09*j
   w=(.082 if i!=1 else .06)
   r=.184+.025*(1-j)
   loft('Torn sash','pelvis',[(r*x,r*y,z-length,.006,.008),(.196*x,.196*y,z-length*.56,w,.061),(.177*x,.177*y,z-.045,w,.054),(.163*x,.163*y,z,w*.7,.042)],accent if (k+j)%4==0 else steel if i==0 else cloth,10)
   loft('Hem clasp','pelvis',[(r*x,r*y,z-length-.019,.001,.001),(r*x,r*y,z-length,.014,.014),(r*x,r*y,z-length+.019,.005,.005)],bronze,6)
 if i>=3:
  # Crimped brass incense tubes or linked seal hoops at the hip and chest.
  for side in (-1,1):
   for j in range(5):
    a=.42+j*.24
    x,y=side*.193*math.sin(a),-.172*math.cos(a)
    z=1.05+.036*math.cos(a*3)
    if i==3:
     for offset,col,w in [(0,steel,.021),(-.08,bronze,.024),(.07,bronze,.024)]:
      h=.073 if not offset else .012
      loft('Incense cylinder','pelvis',[(x,y,z+offset-h,w*.87,w*.87),(x,y,z+offset,w,w),(x,y,z+offset+h,w*.87,w*.87)],col,14)
    else:
     for offset in (0,.065):
      loft('Wax seal','pelvis',[(x,y,z+offset-.042,.004,.004),(x,y,z+offset-.024,.022,.022),(x,y,z+offset,.03,.03),(x,y,z+offset+.024,.022,.022),(x,y,z+offset+.042,.004,.004)],bronze if offset else accent,12)
   for k in range(6):
    x=side*(.076+.019*k);z=1.37-.018*k
    loft('Mantle fringe','spine_03',[(x,-.169,z-(.27 if i==3 else .14),.001,.001),(x,-.169,z-.045,.021,.014),(x,-.141,z,.018,.009)],steel if k%2 else accent,10)
 # Join only meshes bound to the same armature; keep attachment node hierarchies.
 objs=[o for o in scene.objects if o.type=='MESH' and o.parent==arm and o.parent_type=='OBJECT' and len(o.vertex_groups) and not o.data.shape_keys]
 bpy.ops.object.select_all(action='DESELECT')
 for o in objs:o.select_set(True)
 bpy.context.view_layer.objects.active=max(objs,key=lambda o:len(o.vertex_groups))
 bpy.ops.object.join();body=bpy.context.object;body.name='Exile body'
 arm.data.pose_position='POSE'
 for o in scene.objects:
  if o.animation_data:
   for tr in list(o.animation_data.nla_tracks):
    if 'Stab' in tr.name:o.animation_data.nla_tracks.remove(tr)
    else:tr.mute=False
 bpy.context.view_layer.update()
 bpy.ops.wm.save_as_mainfile(filepath=str(out/(id+'.blend')),compress=True)
 for suffix,limit in [('',21800),('-mobile512-rgba',18800)]:
  body.data.calc_loop_triangles();total=sum(max(1,len(p.vertices)-2) for o in scene.objects if o.type=='MESH' for p in o.data.polygons)
  if total>limit:
   bpy.ops.object.select_all(action='DESELECT');body.select_set(True);bpy.context.view_layer.objects.active=body
   mod=body.modifiers.new('Budget','DECIMATE');mod.ratio=max(.55,1-(total-limit)/len(body.data.loop_triangles))
   bpy.ops.object.modifier_move_to_index(modifier=mod.name,index=0);bpy.ops.object.modifier_apply(modifier=mod.name)
  dest=pilot/(id+suffix+'.glb')
  bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_animation_mode='NLA_TRACKS',export_frame_step=2 if suffix else 1,export_animations=True,export_yup=True,export_materials='EXPORT',export_image_format='AUTO')
  pack(dest,bool(suffix))
  with dest.open('rb') as f:
   f.seek(12);n=struct.unpack('<I',f.read(4))[0];f.read(4);d=json.loads(f.read(n))
  prim=[p for m in d['meshes'] for p in m['primitives']]
  print('METRIC',dest.name,sum(d['accessors'][p['indices']]['count']//3 for p in prim),len(d['materials']),len(prim),[a['name'] for a in d['animations']],flush=True)
for i in range(5):build(i)
