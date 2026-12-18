// Isolated route variant only; never edits a live stock road.
// Signed lateral coordinate: negative is the downhill shoulder in Strada.
export const TRAINING_BAY_V1=Object.freeze({
 id:'qs3d-lago-closed-bay-v1', areaId:'lago-closed-uturn-pad-v1',
 fromM:530,toM:598,taperM:12,stockSeamM:-4.12,
 outerLeftM:-20,rightEdgeM:4.25,crossfall:0.011,
 clearanceM:3,minHeadingDegrees:145,maxTrainingSpeedKph:18.0
});
const N=TRAINING_BAY_V1;
const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
const smooth=(z)=>{const a=Math.max(0,Math.min(1,z));return a*a*(3-2*a);};
const overlap=(a,b,c,d)=>!(b<c||a>d);
const span=(x,a,b)=>x>=a&&x<=b;
const nowOk=(t)=>finite(t)&&t>=0;
const MODE='road-practice-closed-area';
const PAVE=4.25;
function overlapsBay(x,padding=0){
 return overlap(x.minD,x.maxD,N.fromM-padding,N.toM+padding)&&overlap(x.minL,x.maxL,N.outerLeftM-padding,N.rightEdgeM+padding);
}
const boxOk=(x)=>x&&[x.minD,x.maxD,x.minL,x.maxL].every(finite)&&x.minD<=x.maxD&&x.minL<=x.maxL;
function edge(d){
 if(!finite(d)||!span(d,N.fromM,N.toM))return -PAVE;
 const blend=smooth(Math.min(d-N.fromM,N.toM-d)/N.taperM);
 return -PAVE+(N.outerLeftM+PAVE)*blend;
}
/**
 * Build a real triangulated asphalt apron with source-backed route coordinates.
 * The caller must separately wire terrain, rail and traffic/props exclusion and
 * prove those hooks active. Presence of this mesh is NOT occupancy proof.
 */
export function createClosedUturnBay({mode,variantId,roadPoint,heading}={}){
 if(mode!==MODE||variantId!==N.id)throw RangeError('Use the specific isolated training variant; not a stock road');
 if(typeof roadPoint!=='function'||typeof heading!=='function')throw TypeError('Actual Strada geometry is required');
 const base=(d)=>{const p=roadPoint(d,N.stockSeamM,0);if(!p||![p.x,p.y,p.z].every(finite))throw Error('Invalid geometry');return p;};
 const padGround=(d,l)=>base(d).y+(l-N.stockSeamM)*N.crossfall;
 const containsApron=(d,l)=>finite(d)&&finite(l)&&span(d,N.fromM,N.toM)&&span(l,edge(d),N.stockSeamM);
 const insideCorridor=(d,l)=>finite(d)&&finite(l)&&span(d,N.fromM,N.toM)&&span(l,edge(d),N.rightEdgeM);
 function terrainHeight(d,l,stockHeight){
  if(!containsApron(d,l))return stockHeight;
  return padGround(d,l);
 }
 function barrierWidthOffset(d,side,existingWidth){
  if(side!==-1||!finite(existingWidth)||!span(d,N.fromM,N.toM))return 0;
  return Math.max(0,-edge(d)-existingWidth);
 }
 function drivableVehicle({d,l,absoluteHeading,halfLength=2.35,halfWidth=0.92}={}){
  if(![d,l,absoluteHeading,halfLength,halfWidth].every(finite)||halfLength<=0||halfWidth<=0||!insideCorridor(d,l))return false;
  const relative=absoluteHeading-heading(d),c=Math.cos(relative),s=Math.sin(relative);
  for(const x of [-halfLength,halfLength])for(const y of [-halfWidth,halfWidth]){
   const along=d+c*x-s*y,lat=l+s*x+c*y;
   if(!insideCorridor(along,lat))return false;
  }
  return true;
 }
 function nativeFragmentNeedsClipping(cell){
  if(!boxOk(cell))throw TypeError('Invalid route tile bounds');
  // Split coarse triangles along apron boundary instead of sinking all surrounding terrain.
  return overlapsBay(cell,N.clearanceM)&&cell.minL<N.stockSeamM;
 }
 function shouldExcludeSpawn({bounds}={}){
  if(!boxOk(bounds))throw TypeError('Spawn must have finite footprint');
  return overlapsBay(bounds,N.clearanceM);
 }
 const rows=69, cols=9;
 const positions=new Float32Array(rows*cols*3);
 const indices=new Uint16Array((rows-1)*(cols-1)*6);
 let vi=0,fi=0;
 for(let i=0;i<rows;i++){
  const d=N.fromM+(N.toM-N.fromM)*i/(rows-1),outer=edge(d);
  for(let j=0;j<cols;j++){
   const l=outer+(N.stockSeamM-outer)*j/(cols-1),p=roadPoint(d,l,0);
   if(!p||![p.x,p.z].every(finite))throw Error('Invalid native route position');
   positions[vi++]=p.x;positions[vi++]=padGround(d,l)+0.006;positions[vi++]=p.z;
   if(i+1<rows&&j+1<cols){
    const a=i*cols+j,b=a+1,c=a+cols,q=c+1;
    indices[fi++]=a;indices[fi++]=b;indices[fi++]=c;indices[fi++]=b;indices[fi++]=q;indices[fi++]=c;
   }
  }
 }
 function buildMesh(three){
  const g=new three.BufferGeometry();
  g.setAttribute('position',new three.BufferAttribute(positions.slice(),3));
  g.setIndex(new three.BufferAttribute(indices.slice(),1));
  g.computeVertexNormals();g.computeBoundingSphere();
  const mesh=new three.Mesh(g,new three.MeshStandardMaterial({color:0x4a4f53,roughness:0.94}));
  mesh.name=N.areaId;mesh.receiveShadow=true;return mesh;
 }
 function occupancy(e={}){
  // Explicit capability evidence, not a player key/camera flag. Incomplete or
  // off-area views cannot prove anything about other actors.
  if(e.variantId!==N.id||e.areaId!==N.areaId||e.source!=='sim-runtime'||!nowOk(e.sampledAtMs)||
   e.terrainMaskActive!==true||e.railsRelocated!==true||e.spawnExclusionInstalled!==true||
   e.fullSimTrafficSnapshot!==true||e.trainerOnlySession!==true||!Array.isArray(e.vehicles)||!Array.isArray(e.props))return undefined;
  if(e.vehicles.some(y=>!boxOk(y))||e.vehicles.filter(y=>y.isLearner===true).length>1||e.props.some(y=>!boxOk(y))||e.props.some(y=>overlapsBay(y,N.clearanceM)))return undefined;
  const foreign=e.vehicles.filter(y=>y.isLearner!==true&&overlapsBay(y,N.clearanceM)).length;
  return Object.freeze({kind:'traffic-snapshot',coverage:'complete',areaId:N.areaId,sampledAtMs:e.sampledAtMs,vehicleCount:foreign});
 }
 return Object.freeze({definition:N,containsApron,insideCorridor,terrainHeight,barrierWidthOffset,drivableVehicle,
  nativeFragmentNeedsClipping,shouldExcludeSpawn,
  meshData:()=>({positions:positions.slice(),indices:indices.slice()}),buildMesh,occupancy});
}
