import {getSceneGraphicsProfile} from "./graphics-profile.js";
import {TILE_SIZE, ELEVATION_HEIGHT} from "./coordinate-system.js";

/** Immutable, non-interactive architecture. Gameplay still uses the original grid. */
export class PalaceScenery {
  constructor(scene){ this.scene=scene; this.batches=[]; this.materials=[]; this.key=null; }
  clear(){
    for(const mesh of this.batches) mesh.dispose();
    for(const material of this.materials) material.dispose();
    this.vein?.dispose(); this.vein=null;
    this.batches=[]; this.materials=[];
  }
  sync(map){
    const key=['campaign_palace','campaign_west_canal'].includes(map?.id)?map.id:null;
    if(key===this.key)return;
    this.clear(); this.key=key;
    if(!key)return;
    const B=globalThis.BABYLON, scene=this.scene;
    const palette={
      marble:['#a8a49b','#35332d'], dark:['#535969','#1b2030'], trim:['#c7b98e','#414032'],
      joint:['#333443','#1b1e26'], gold:['#bc8c48','#4c371f'], red:['#7d263e','#361421'],
      shade:['#501a2e','#2d0f19'], jade:['#467261','#122c24'], ember:['#ffc36c','#ff8a37'],
      iron:['#353d4b','#1d212a'], cream:['#d9cfbb','#494236']
    };
    const groups=new Map();
    const tiles=new Map(map.tiles.map(t=>[t.x+','+t.y,t]));
    function add(mesh,kind,x,y,z){
      mesh.position.set(x,y,z); mesh.isPickable=false;
      if(!groups.has(kind))groups.set(kind,[]);
      groups.get(kind).push(mesh); return mesh;
    }
    const box=(kind,x,y,z,w,h,d)=>add(B.MeshBuilder.CreateBox('palace-part',{width:w,height:h,depth:d},scene),kind,x,y,z);
    const column=(kind,x,y,z,diameter,height,top=diameter,n=10)=>add(B.MeshBuilder.CreateCylinder('palace-part',{diameterBottom:diameter,diameterTop:top,height,tessellation:n},scene),kind,x,y,z);
    function post(x,z,y,h,kind='cream'){
      box('dark',x,y+.08,z,.76,.16,.76);
      box('trim',x,y+.21,z,.64,.11,.64);
      column(kind,x,y+h*.5,z,.52,h-.36,.43,12);
      box('trim',x,y+h-.13,z,.62,.16,.62);
      box('dark',x,y+h,z,.74,.12,.74);
    }
    const grate=(x,z,y)=>{
      box('dark',x,y,z,1.64,.045,1.64);
      for(const a of [-.56,-.28,0,.28,.56])box('iron',x+a,y+.03,z,.065,.045,1.45);
      for(const a of [-.66,0,.66])box('gold',x,y+.04,z,1.5,.04,.045);
    };
    if(key==="campaign_west_canal"){
      for(const t of map.tiles){
        if(t.terrain==="WALL"&&t.x>0&&t.x<15&&t.y>0&&t.y<10){
          const x=t.x*TILE_SIZE,z=t.y*TILE_SIZE,y=t.elevation*ELEVATION_HEIGHT;
          box("shade",x,y+.23,z,1.89,.46,1.89);
          for(const dz of [-.62,0,.62])box("joint",x,y+.45,z+dz,1.89,.035,.04);
          if(t.x===10&&t.y>=4&&t.y<=6){
            for(const dx of [-.67,-.22,.22,.67])column("iron",x+dx,y+.77,z,.08,.8);
            box("iron",x,y+1.13,z,1.52,.09,.09);
          }
        }
      }
      // Kiln crown and sluice control are placed beside, not over, legal cells.
      for(const [tx,ty,h] of [[12,2,1.65],[14,7,1.05],[14,8,.9]]){
        const x=tx*TILE_SIZE,z=ty*TILE_SIZE;
        const y=(tiles.get(tx+","+ty)?.elevation||0)*ELEVATION_HEIGHT;
        box("joint",x,y+.2,z,1.32,.4,1.32);
        column(tx===12?"shade":"iron",x,y+.4+h/2,z,1.03,h,.79,8);
        if(tx===14)column("ember",x,y+.5+h,z,.29,.23,.22,8);
        else box("iron",x,y+h+.45,z,.96,.1,.96);
      }
    }else{
    for(const t of map.tiles){
      const x=t.x*TILE_SIZE,z=t.y*TILE_SIZE,y=t.elevation*ELEVATION_HEIGHT;
      if(t.terrain==='WALL'){
        // Preserve the movement-blocking wall footprint. Near side stays cut away.
        const tall=t.y<=2||(t.x===0&&t.y<6)||(t.x===13&&(t.y===5||t.y===8));
        const h=tall?1.15:.33;
        box('joint',x,y+h/2,z,1.97,h,1.97);
        const rows=tall?3:1;
        for(let k=0;k<rows;k++){
          const yy=y+(k+.5)*h/rows;
          box('marble',x-.49,yy,z,.954,h/rows-.034,1.936);
          box(k%2?'cream':'marble',x+.49,yy,z,.954,h/rows-.034,1.936);
        }
        box('dark',x,y+h+.04,z,2,.08,2);
        box('trim',x,y+h+.11,z,1.92,.065,1.92);
        continue;
      }
      if(t.terrain==='WATER')continue;
      const carpet=t.y===3&&t.x>=1&&t.x<=5;
      const gallery=t.x>=6&&t.x<=10&&t.y>=1&&t.y<=4;
      const patterned=(t.x+t.y)%2===0;
      // Low paving deliberately below tactical overlays and unit picking planes.
      box(carpet?'red':gallery?(patterned?'cream':'marble'):(patterned?'marble':'dark'),x,y+.012,z,1.955,.024,1.955);
      if(carpet)for(const d of [-.78,.78])box('gold',x,y+.028,z+d,1.94,.014,.055);
      else if(gallery){
        const med=box(patterned?'dark':'gold',x,y+.027,z,.46,.018,.46);
        med.rotation.y=Math.PI/4;
      }
    }
    // Royal seat and two banners along the existing western boundary.
    {
      const x=.38,z=7.95,y=(tiles.get('0,4')?.elevation||0)*ELEVATION_HEIGHT+1.24;
      box('dark',x,y+.10,z,1.44,.20,2.4);
      box('gold',x,y+.25,z,1.24,.13,1.68);
      box('red',x,y+.41,z,1.0,.20,1.24);
      box('gold',x-.48,y+1.00,z,.18,1.56,1.35);
      box('red',x-.355,y+.96,z,.10,1.31,1.13);
      column('gold',x-.32,y+1.78,z,.40,.19,.30,8);
      for(const dz of [-.59,.59])box('gold',x+.06,y+.64,z+dz,1.02,.15,.14);
      for(const dz of [-2.2,2.2]){
        const zz=z+dz;
        box('gold',-.60,y+1.32,zz,.08,.09,1.16);
        box('shade',-.53,y+.83,zz,.045,.94,.85);
        box('gold',-.50,y+.64,zz,.02,.46,.065);
        box('gold',-.50,y+.82,zz,.02,.07,.37);
      }
    }
    // Inner-hall arch threshold and north colonnade on occupied wall cells.
    for(const [x,z] of [[5,2],[5,6],[7,2],[8,2],[9,2]])post(x*2,z*2,2.82,1.74);
    box('trim',16,4.63,4,5.0,.14,.62);
    box('dark',16,4.77,4,5.2,.15,.75);
    for(const x of [7,8,9])box('shade',x*2,4.21,4.30,.51,.65,.035);
    // West-facing towers frame the two east-side evacuation tiles without
    // putting roofs or meshes over either target on a portrait display.
    for(const z of [10,16]){
      const x=26,y=2.82;
      box('dark',x,y+.42,z,1.1,.84,1.34);
      post(x,z,y+.82,1.35,'marble');
      box('dark',x,y+2.25,z,1.23,.23,1.46);
      for(const dz of [-.49,.49])box('trim',x,y+2.48,z+dz,.90,.28,.33);
      box('gold',x-.72,y+.48,z,.34,.08,.38);
      column('iron',x-.73,y+.67,z,.28,.32,.34,8);
      column('ember',x-.73,y+.89,z,.25,.43,.03,7);
    }
    // Cover the southern water corridor with no floor or fake walkable bridge.
    // Drain caps rest on already-blocked stone beside the water.
    grate(16,12,1.99); grate(16,14,1.99);
    }
    for(const [kind,meshes] of groups){
      const [diffuse,emission]=palette[kind], mat=new B.StandardMaterial('palace-'+kind,scene);
      mat.diffuseColor=B.Color3.FromHexString(diffuse);
      mat.emissiveColor=B.Color3.FromHexString(emission);
      mat.specularColor=new B.Color3(.065,.059,.052);
      const merged=B.Mesh.MergeMeshes(meshes,true,true);
      if(!merged){for(const mesh of meshes)mesh.dispose();mat.dispose();continue;}
      if(key==='campaign_palace'&&['marble','cream','dark'].includes(kind)){
        const size=getSceneGraphicsProfile(scene).detailTextureSize;
        this.vein??=new B.Texture('./assets/palace/vein-'+size+'.jpg',scene);
        mat.diffuseTexture=this.vein;
        mat.diffuseColor=mat.diffuseColor.scale(1.18);
        // Continuous stone grain across paving, retaining wrapped shaft UVs.
        const pos=merged.getVerticesData('position'), normals=merged.getVerticesData('normal');
        const uv=merged.getVerticesData('uv');
        for(let i=0,j=0;i<pos.length;i+=3,j+=2){
          if(Math.abs(normals[i+1])>.99){
            uv[j]=pos[i]/5;
            uv[j+1]=pos[i+2]/5;
          }else if(Math.abs(normals[i])>.99999||Math.abs(normals[i+2])>.99999){
            uv[j]=(Math.abs(normals[i])>.99?pos[i+2]:pos[i])/5;
            uv[j+1]=pos[i+1]/5;
          }
        }
        merged.setVerticesData('uv',uv);
      }
      merged.name='palace-scenery-'+kind; merged.material=mat;
      merged.isPickable=false; merged.receiveShadows=false;
      merged.freezeWorldMatrix(); mat.freeze();
      this.batches.push(merged); this.materials.push(mat);
    }
  }
}
