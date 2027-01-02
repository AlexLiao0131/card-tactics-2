import { TILE_SIZE,ELEVATION_HEIGHT } from "./coordinate-system.js";

// Pick proxies are static between snapshots, so retain exact world matrices
// and update only when an authoritative position or footprint changes.
function updatePickProxy(mesh,x,y,z,sx=1,sy=1,sz=1){
  const p=mesh.position,s=mesh.scaling;
  const move=p.x!==x||p.y!==y||p.z!==z,scale=s.x!==sx||s.y!==sy||s.z!==sz;
  if(!move&&!scale&&mesh.isWorldMatrixFrozen===true)return;
  if(move||scale)mesh.unfreezeWorldMatrix?.();
  if(move)p.set(x,y,z);
  if(scale)s.set(sx,sy,sz);
  mesh.freezeWorldMatrix?.();
}
const keyOf=tile=>`${tile.x},${tile.y}`;
const surfaceOf=tile=>tile.waterSurfaceZ==null
  ?Number(tile.elevation||0)
  :Math.max(Number(tile.elevation||0),Number(tile.waterSurfaceZ));

export class GridPicker{
  constructor(scene,canvas,{getMoltenMesh=()=>null,getTerrainMeshes=()=>null}={}){
    this.scene=scene;this.canvas=canvas;
    this.getMoltenMesh=getMoltenMesh;this.getTerrainMeshes=getTerrainMeshes;this.hitMeshes=new Map();this.unitHits=new Map();
    this.pickOnlyMeshes=new WeakSet();
    // Babylon's public render candidate provider is independent of scene.pick.
    // These owned, zero-visibility boxes have no render work; keep the exact
    // meshes, geometry, world matrices and ray metadata in the scene for picks.
    const previous=scene.getActiveMeshCandidates;
    if(typeof previous==="function"){
      const view={data:[],length:0},owned=this.pickOnlyMeshes;
      const renderCandidates=()=>{
        const source=previous.call(scene);
        let n=0;
        for(let i=0;i<source.length;i++){
          const mesh=source.data[i];
          // A visible debug proxy or a mesh with intersection actions must
          // follow Babylon's ordinary active-evaluation path.
          if(mesh.visibility===0&&owned.has(mesh)&&!mesh.actionManager)continue;
          view.data[n++]=mesh;
        }
        view.data.length=n;view.length=n;
        return view;
      };
      scene.getActiveMeshCandidates=renderCandidates;
      scene.onDisposeObservable?.addOnce?.(()=>{
        if(scene.getActiveMeshCandidates===renderCandidates)scene.getActiveMeshCandidates=previous;
        view.data.length=0;view.length=0;
      });
    }
  }

  makePickProxy(registry,name,options){
    // Every tile box shares identical vertices/indices. The independent mesh
    // still owns its metadata, world transform and precise existing ray pick.
    // Apply the same Babylon Geometry to a fresh lightweight Mesh, not to a
    // deep clone of all rendering state. Last owner releases the buffer.
    const prototype=registry.values().next().value,geometry=prototype?.geometry;
    if(prototype&&!prototype.isDisposed?.()&&typeof geometry?.applyToMesh==="function"&&typeof BABYLON.Mesh==="function"){
      const mesh=new BABYLON.Mesh(name,this.scene);
      geometry.applyToMesh(mesh);
      this.pickOnlyMeshes.add(mesh);
      return mesh;
    }
    const mesh=BABYLON.MeshBuilder.CreateBox(name,options,this.scene);
    this.pickOnlyMeshes.add(mesh);
    return mesh;
  }

  pickCurrent(x=this.scene.pointerX,y=this.scene.pointerY){
    // The visible 3D character occupies screen pixels ABOVE its ground tile.
    // A ground-only ray can select the tile BEHIND a tall character (especially
    // on iPhone's tilted camera), making enemy-targeted map skills appear dead.
    // This is one shared pick surface for local / Gemini / PvP, not targeting logic.
    let pick=this.scene.pick(x,y,mesh=>
      mesh?.metadata?.kind==="tile-hit"||mesh?.metadata?.kind==="unit-hit");
    // In the local cutaway a high foreground bank can still occlude the
    // visible ally's collider with its ground slab. Give the already-visible
    // allied cave pawn priority over terrain, never over a different pawn.
    if(pick?.pickedMesh?.metadata?.kind!=="unit-hit"&&this.openPassagePawnCount){
      const covered=this.scene.pick(x,y,mesh=>mesh?.metadata?.friendlyCoveredPawn===true);
      if(covered?.hit)pick=covered;
    }
    let meta=pick?.pickedMesh?.metadata;
    const molten=this.getMoltenMesh();
    if(molten&&meta?.friendlyCoveredPawn!==true){
      const liquid=this.scene.pick(x,y,mesh=>mesh===molten);
      const cell=liquid?.hit?molten.metadata?.faceCells?.[liquid.faceId]:null;
      if(cell){
        let occludes=pick?.hit&&pick.distance<=liquid.distance;
        if(occludes&&meta?.kind==="tile-hit"){
          const terrain=this.getTerrainMeshes();
          if(terrain?.length){
            // Tile proxies are full flat boxes. A raised rim proxy can cover
            // a gap in the *real* slope; only real foreground terrain wins.
            const solid=this.scene.pick(x,y,mesh=>terrain.includes(mesh));
            occludes=solid?.hit&&solid.distance<=liquid.distance;
          }
        }
        if(!occludes){
          pick=liquid;
          meta={kind:"tile-hit",x:cell.x,y:cell.y};
        }
      }
    }
    if(globalThis.CardTacticsDiagnostics?.isEnabled?.()){
      this.lastDiagnosticPick={at:Date.now(),revision:this.diagnosticRevision,hit:!!pick?.hit,kind:meta?.kind??null,unitId:meta?.unitId??null,x:meta?.x??null,y:meta?.y??null,pointerX:x,pointerY:y};
      // Queries can also be inspection/hold; explicitly identify the event as a ray query.
      if(!pick?.hit&&this.diagnosticMode==="attack")globalThis.CardTacticsDiagnostics.recordTargeting?.({kind:"PICK_QUERY_MISS",pick:this.lastDiagnosticPick});
    }
    return pick?.hit&&(meta?.kind==="tile-hit"||meta?.kind==="unit-hit")
      ?{x:meta.x,y:meta.y}:null;
  }

  sync(state){
    this.diagnosticRevision=state?.revision??null;this.diagnosticMode=state?.mode??null;
    const alive=new Set(),covered=new Set();
    this.openPassagePawnCount=0;
    for(const tile of state?.map?.tiles||[]){
      const key=keyOf(tile);alive.add(key);
      if(tile.coveredPassage)covered.add(key);
      let mesh=this.hitMeshes.get(key);
      if(!mesh){
        mesh=this.makePickProxy(this.hitMeshes,`tile-hit-${key}`,{width:TILE_SIZE*.995,depth:TILE_SIZE*.995,height:.035});
        mesh.metadata={kind:"tile-hit",x:tile.x,y:tile.y};
        mesh.isPickable=true;mesh.visibility=0;mesh.renderingGroupId=0;
        this.hitMeshes.set(key,mesh);
      }
      mesh.metadata.x=tile.x;mesh.metadata.y=tile.y;
      updatePickProxy(mesh,tile.x*TILE_SIZE,surfaceOf(tile)*ELEVATION_HEIGHT+.0175,tile.y*TILE_SIZE);
    }
    for(const[key,mesh]of this.hitMeshes){if(alive.has(key))continue;mesh.dispose();this.hitMeshes.delete(key);}

    // One persistent, invisible picking collider per *already visible* unit.
    // Never query the private roster: PvP supplies only the authorized snapshot.
    // Do not attach to animation meshes, which are intentionally non-pickable.
    const visible=new Set();
    for(const unit of state?.units||[]){
      if(!unit?.id||unit.alive===false)continue;
      const id=String(unit.id);visible.add(id);
      const width=Math.max(1,Math.floor(Number(unit.footprint?.width||1)));
      const depth=Math.max(1,Math.floor(Number(unit.footprint?.height||1)));
      const height=Math.max(.75,Number(unit.collisionHeight||1.7));
      let mesh=this.unitHits.get(id);
      if(!mesh){
        mesh=this.makePickProxy(this.unitHits,`unit-hit-${id}`,{width:TILE_SIZE*.78,depth:TILE_SIZE*.78,height:1});
        mesh.metadata={kind:"unit-hit",unitId:id,x:unit.x,y:unit.y};
        mesh.isPickable=true;mesh.visibility=0;mesh.renderingGroupId=0;
        mesh.receiveShadows=false;
        this.unitHits.set(id,mesh);
      }
      mesh.metadata.x=unit.x;mesh.metadata.y=unit.y;
      mesh.metadata.friendlyCoveredPawn=unit.friendlyToViewer===true&&unit.verticalMode!=="FLYING"&&covered.has(keyOf(unit));
      if(mesh.metadata.friendlyCoveredPawn)this.openPassagePawnCount++;
      updatePickProxy(mesh,(Number(unit.x)+(width-1)/2)*TILE_SIZE,
        Number(unit.renderZ??unit.z??0)*ELEVATION_HEIGHT+height*.5,
        (Number(unit.y)+(depth-1)/2)*TILE_SIZE,width,height,depth);
    }
    for(const[id,mesh]of this.unitHits){if(visible.has(id))continue;mesh.dispose();this.unitHits.delete(id);}
  }
}
