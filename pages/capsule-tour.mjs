import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const $ = id => document.getElementById(id);
const host = $('tourCanvas');
const stage = $('tourStage');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const featureData = {
  bed: {ru:'Кровать',kk:'Төсек',title:['Можно никуда не спешить.','Ешқайда асықпаңыз.'],description:['Мягкий матрас, подушка и одеяло. Устройтесь с книгой или закройте глаза перед следующей частью пути.','Жұмсақ матрас, жастық және көрпе. Кітап оқып жайғасыңыз немесе сапар алдында көз шырымын алыңыз.'],icon:'M3 18V8m0 6h18v6M3 17h18M6 10h5v4H6zM11 11h8q2 0 2 3',point:[-.4,.82,-.25],camera:[.83,1.58,1.47],target:[-.35,.65,-.7]},
  charge: {ru:'Зарядка',kk:'Қуаттау',title:['Всё рядом. Всё заряжено.','Бәрі жақын. Бәрі қуатталған.'],description:['Розетка и USB-разъёмы на боковой панели. Телефон можно оставить на полке рядом с кроватью.','Бүйір панельде розетка мен USB ұяшықтары бар. Телефонды төсек жанындағы сөреге қоюға болады.'],icon:'m13 2-8 12h6l-1 8 9-13h-7z',point:[1.25,1.2,-.3],camera:[.65,1.35,.64],target:[1.28,1.18,-.43]},
  hanger: {ru:'Вешалка',kk:'Ілгіш',title:['Вещи тоже могут отдохнуть.','Заттарыңыз да демалсын.'],description:['Настенные крючки и вешалка для верхней одежды. Освободите руки и устройтесь поудобнее.','Сырт киімге арналған қабырға ілмектері мен ілгіш. Қолыңызды босатып, жайғасып алыңыз.'],icon:'M10 6a2 2 0 1 1 3 2l-1 1v2L3 17v2h18v-2l-9-6',point:[1.23,1.65,.85],camera:[.55,1.48,.05],target:[1.24,1.59,.91]},
  light: {ru:'Свет',kk:'Жарық',title:['Немного мягкого света.','Аздап жұмсақ жарық.'],description:['Тёплая подсветка вдоль потолка и лампа у изголовья. Переключите свет ниже, чтобы увидеть ночную атмосферу.','Төбе бойындағы жылы жарық пен төсек басындағы шам. Түнгі жайлылықты көру үшін төмендегі жарық режимін ауыстырыңыз.'],icon:'M9 18h6m-5 3h4M8 13a6 6 0 1 1 8 0l-1 3H9z',point:[.65,2.31,-.9],camera:[.68,1.57,1.1],target:[.2,2.12,-1.2]},
  air: {ru:'Вентиляция',kk:'Желдету',title:['Легче дышать.','Еркін тыныстаңыз.'],description:['Вентиляционная решётка в верхней части капсулы. Воздух поступает, пока вы отдыхаете в своём пространстве.','Капсуланың жоғарғы жағындағы желдету торы. Сіз демалып жатқанда таза ауа келіп тұрады.'],icon:'M3 8h13q5 0 5-3t-5-3M3 12h13q5 0 5 3t-5 3M3 16h7q4 0 4 3t-4 3',point:[0,2.04,-1.78],camera:[.67,1.57,1],target:[0,2.04,-1.8]},
  shelf: {ru:'Полка',kk:'Сөре',title:['Мелочи — под рукой.','Ұсақ заттар қолыңызда.'],description:['Небольшая полка для телефона, очков и книги. Личные вещи удобно держать рядом, пока вы отдыхаете.','Телефонға, көзілдірікке және кітапқа арналған шағын сөре. Демалғанда жеке заттарыңыз жаныңызда болады.'],icon:'M3 13h18v3H3zM6 16v5m12-5v5M6 9V5h4v4m4 0V3h4v6',point:[1.05,1.02,-1.02],camera:[.57,1.42,.8],target:[1.05,.99,-.96]}
};
const featureButtons = new Map();
const hotspotButtons = new Map();
let currentFeature = null, mode = 'exterior', ready = false, transitioning = false, warmLight = true;
let renderer, scene, camera, controls, door, pmrem, environmentTarget;
let ambientLight, daylight, fillLight;
const pbr={};
let studioEnvironment=null;
let frame = 0, disposed = false, activeTween = null, resizeObserver;
let interiorLights = [], emissiveMaterials = [], clickable = [], occluders = [];
let pointer = null, insideYaw = 0, insidePitch = 0;
const v3 = values => new THREE.Vector3(...values);
const initialPosition = v3([5.2,3.5,6.4]);
const exteriorTarget = v3([0,1.15,0]);
const insidePosition = v3([.82,1.5,1.46]);
const insideTarget = v3([-.35,.85,-1.05]);
const projected = new THREE.Vector3(), raycaster = new THREE.Raycaster();
const query = new URLSearchParams(location.search), stayQuery = new URLSearchParams();
for (const key of ['date','time','duration']) {
  const value=query.get(key);
  if(value && ((key==='date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) || (key==='time' && /^\d{2}:\d{2}$/.test(value)) || (key==='duration' && /^([1-9]|1\d|2[0-4])$/.test(value)))) stayQuery.set(key,value);
}
const bookingUrl = '/booking.html' + (stayQuery.size ? '?' + stayQuery : '');
$('tourBooking').href = bookingUrl; $('tourBookingBottom').href = bookingUrl;

function bilingual(element, ru, kk) {
  element.dataset.kk = kk;
  element.textContent = ru;
  window.RelaxI18n?.translate(element);
}
for (const [key, data] of Object.entries(featureData)) {
  const button = document.createElement('button');
  button.type='button'; button.className='tour-feature'; button.dataset.feature=key;
  button.setAttribute('aria-pressed','false');
  button.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${data.icon}"/></svg><span></span>`;
  bilingual(button.lastElementChild,data.ru,data.kk);
  button.addEventListener('click',()=>focusFeature(key));
  $('featureList').append(button); featureButtons.set(key,button);
  const hotspot=document.createElement('button'); hotspot.type='button'; hotspot.className='tour-hotspot'; hotspot.hidden=true;
  hotspot.setAttribute('aria-pressed','false'); hotspot.innerHTML='<i aria-hidden="true">+</i><span></span>';
  bilingual(hotspot.lastElementChild,data.ru,data.kk);
  hotspot.addEventListener('click',()=>focusFeature(key));
  $('hotspots').append(hotspot); hotspotButtons.set(key,hotspot);
}

function updateCopy() {
  bilingual($('viewLabel'),mode==='interior'?'Вид изнутри':'Вид снаружи',mode==='interior'?'Ішінен көрініс':'Сыртынан көрініс');
  if(currentFeature) {
    const data=featureData[currentFeature];
    bilingual($('featureTitle'),...data.title); bilingual($('featureDescription'),...data.description);
    bilingual($('featureIndex'),`${String(Object.keys(featureData).indexOf(currentFeature)+1).padStart(2,'0')} / ${data.ru.toUpperCase()}`,`${String(Object.keys(featureData).indexOf(currentFeature)+1).padStart(2,'0')} / ${data.kk.toUpperCase()}`);
  } else if(mode==='interior') {
    bilingual($('featureIndex'),'УСТРОЙТЕСЬ ПОУДОБНЕЕ','ЖАЙҒАСЫП АЛЫҢЫЗ');
    bilingual($('featureTitle'),'Теперь вы внутри.','Енді сіз ішіндесіз.');
    bilingual($('featureDescription'),'Потяните изображение, чтобы оглядеться. Нажмите на метку или деталь справа — покажем её поближе.','Жан-жағыңызға қарау үшін кескінді сүйреңіз. Жақынырақ көру үшін белгіге немесе төмендегі бөлшекке басыңыз.');
  } else {
    bilingual($('featureIndex'),'ВАШ ЛИЧНЫЙ УГОЛОК','СІЗДІҢ ЖЕКЕ БҰРЫШЫҢЫЗ');
    bilingual($('featureTitle'),'Начните снаружи.','Сыртынан бастаңыз.');
    bilingual($('featureDescription'),'Осмотрите капсулу со всех сторон. Когда будете готовы — откройте дверь и загляните внутрь.','Капсуланы жан-жағынан қараңыз. Дайын болғанда есікті ашып, ішіне кіріңіз.');
  }
  bilingual($('enterLabel'),mode==='interior'?'Выбрать время отдыха':'Выбрать капсулу и войти',mode==='interior'?'Демалыс уақытын таңдау':'Капсуланы таңдап, ішіне кіру');
  bilingual($('lightLabel'),warmLight?'Тёплый свет':'Ночной свет',warmLight?'Жылы жарық':'Түнгі жарық');
  const hint=$('gestureHint').lastElementChild;
  bilingual(hint,mode==='interior'?'Потяните, чтобы оглядеться · нажмите на метку':'Потяните, чтобы повернуть · прокрутите, чтобы приблизить',mode==='interior'?'Жан-жағыңызды көру үшін сүйреңіз · белгіге басыңыз':'Айналдыру үшін сүйреңіз · жақындату үшін масштабтаңыз');
}
window.addEventListener('relax-language-change',updateCopy);

function setMode(value) {
  mode=value; stage.dataset.mode=mode;
  $('exteriorTab').setAttribute('aria-pressed',String(mode==='exterior'));
  $('interiorTab').setAttribute('aria-pressed',String(mode==='interior'));
  $('outsideButton').hidden=mode!=='interior'; $('lightControls').hidden=mode!=='interior';
  $('quickEnter').hidden=mode==='interior';
  $('autoRotate').disabled=mode==='interior';
  for(const [key,button] of featureButtons) button.setAttribute('aria-pressed',String(key===currentFeature));
  for(const [key,button] of hotspotButtons) button.setAttribute('aria-pressed',String(key===currentFeature));
  applyLighting();updateCopy();
}
function applyLighting() {
  if(!renderer||!ambientLight)return;
  const night=mode==='interior'&&!warmLight;
  renderer.toneMappingExposure=night?.92:1.05;
  ambientLight.intensity=night?.28:.9;daylight.intensity=night?.2:2.3;fillLight.intensity=night?.2:.7;
}
function showViewer() {
  stage.scrollIntoView({behavior:reducedMotion?'instant':'smooth',block:'start'});
}
function setBusy(value) {
  transitioning=value; stage.setAttribute('aria-busy',String(value));
  for(const id of ['enterButton','quickEnter','exteriorTab','interiorTab','resetView','outsideButton','autoRotate']) $(id).disabled=value||!ready||(id==='autoRotate'&&mode==='interior');
  for(const button of featureButtons.values()) button.disabled=value||!ready;
}
function quaternionLookingAt(position,target) {
  const matrix=new THREE.Matrix4().lookAt(position,target,new THREE.Vector3(0,1,0));
  return new THREE.Quaternion().setFromRotationMatrix(matrix);
}
function syncLook() {
  const euler=new THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');
  insideYaw=euler.y; insidePitch=euler.x;
}
function animateCamera(position,target,{duration=1450,open=mode==='interior'?1:.72,onComplete}={}) {
  if(!ready||transitioning) return;
  controls.enabled=false; controls.autoRotate=false; $('autoRotate').setAttribute('aria-pressed','false');
  setBusy(true);
  activeTween={start:performance.now(),duration:reducedMotion?0:duration,from:camera.position.clone(),to:position.clone(),qFrom:camera.quaternion.clone(),qTo:quaternionLookingAt(position,target),doorFrom:door.userData.open,doorTo:open,fovFrom:camera.fov,fovTo:mode==='interior'?71:(host.clientWidth/host.clientHeight<.9?49:43),target:target.clone(),onComplete};
}
function enter() {
  if(!ready||transitioning) return;
  if(mode==='interior') {location.href=bookingUrl;return;}
  showViewer();
  currentFeature=null;
  // Follow a clear path through the open front, even after orbiting behind the shell.
  animateCamera(v3([.82,1.65,4]),v3([.2,1.05,-.4]),{duration:900,open:1,onComplete:()=>{
    setMode('interior'); animateCamera(insidePosition,insideTarget,{duration:1500,open:1});
  }});
}
function leave() {
  if(!ready||transitioning||mode==='exterior') return;
  showViewer();
  currentFeature=null;
  animateCamera(v3([.82,1.65,4]),v3([0,1.15,0]),{duration:1100,open:1,onComplete:()=>{
    setMode('exterior'); animateCamera(initialPosition,exteriorTarget,{duration:900,open:.72});
  }});
}
function focusFeature(key) {
  if(!ready||transitioning) return;
  showViewer();
  const data=featureData[key];
  const focus=()=>{currentFeature=key;setMode('interior');animateCamera(v3(data.camera),v3(data.target),{duration:1000,open:1});};
  if(mode==='exterior') {
    animateCamera(v3([.82,1.65,4]),v3([.2,1.05,-.4]),{duration:850,open:1,onComplete:focus});
  } else focus();
}

function makeTexture(kind) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  let seed=17;
  const random=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646;};
  ctx.fillStyle=kind==='wood'?'#c6a77d':'#e6e3db';ctx.fillRect(0,0,256,256);
  if(kind==='wood') {
    for(let i=0;i<350;i++) {
      ctx.strokeStyle=`rgba(${random()>.5?'93,63,28':'242,218,175'},${.025+random()*.07})`;
      ctx.lineWidth=random()*1.6+.2;const x=random()*256;ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x-4,80,x+6,180,x+random()*6,256);ctx.stroke();
    }
  } else {
    for(let i=0;i<256;i+=2) {ctx.fillStyle=i%4===0?'#ffffff18':'#77706512';ctx.fillRect(i,0,1,256);ctx.fillRect(0,i,256,1);}
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(kind==='wood'?2:6,kind==='wood'?2:6);texture.anisotropy=4;return texture;
}
function labelTexture(text,{background='#193344',color='#e9efe9',size=512,sub=''}={}) {
  const canvas=document.createElement('canvas');canvas.width=size;canvas.height=size/2;
  const ctx=canvas.getContext('2d');ctx.fillStyle=background;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle=color;ctx.textAlign='center';ctx.font=`500 ${size*.12}px "Segoe UI", sans-serif`;ctx.fillText(text,size/2,size*.26);
  if(sub){ctx.font=`${size*.031}px "Segoe UI", sans-serif`;ctx.fillText(sub,size/2,size*.36);}
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
async function loadMaterials() {
  const loader=new THREE.TextureLoader();
  const specifications={woodColor:'plywood-Diffuse.jpg',woodNormal:'plywood-nor_gl.jpg',woodRough:'plywood-Rough.jpg',fabricColor:'fabric_pattern_07-col_1.jpg',fabricNormal:'fabric_pattern_07-nor_gl.jpg',fabricRough:'fabric_pattern_07-Rough.jpg'};
  await Promise.all(Object.entries(specifications).map(async([key,file])=>{
    try{const texture=await loader.loadAsync('/styles/assets/pbr/'+file);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(key.startsWith('wood')?1.2:4,key.startsWith('wood')?1.2:4);if(key.startsWith('wood')){texture.center.set(.5,.5);texture.rotation=Math.PI/2;}texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(key.endsWith('Color'))texture.colorSpace=THREE.SRGBColorSpace;pbr[key]=texture;}catch{ /* Procedural material remains a working offline fallback. */ }
  }));
  try{studioEnvironment=await new HDRLoader().loadAsync('/styles/assets/pbr/studio-small-09.hdr');}catch{}
}
function buildCapsule() {
  const model=new THREE.Group();scene.add(model);
  const woodTexture=pbr.woodColor||makeTexture('wood'),fabricTexture=pbr.fabricColor||makeTexture('fabric');
  const material = (color,roughness=.65,extra={}) => new THREE.MeshStandardMaterial({color,roughness,...extra});
  const shell=new THREE.MeshPhysicalMaterial({color:'#263d4a',roughness:.39,metalness:.4,clearcoat:.24,clearcoatRoughness:.48});
  const shellEdge=new THREE.MeshPhysicalMaterial({color:'#112837',roughness:.28,metalness:.6,clearcoat:.3});
  const woodOptions={map:woodTexture,normalMap:pbr.woodNormal,roughnessMap:pbr.woodRough,normalScale:new THREE.Vector2(.35,.35)};
  const fabricOptions={normalMap:pbr.fabricNormal,roughnessMap:pbr.fabricRough,normalScale:new THREE.Vector2(.2,.2)};
  const wood=material('#fffdf4',.72,woodOptions);
  const woodDark=material('#dacdaf',.82,woodOptions);
  const linen=new THREE.MeshPhysicalMaterial({color:'#f1eee5',roughness:1,...fabricOptions,sheen:1,sheenRoughness:.8,sheenColor:new THREE.Color('#ede8db')});
  const duvetMat=new THREE.MeshPhysicalMaterial({color:'#e5e0d4',roughness:1,...fabricOptions,sheen:1,sheenRoughness:.9,sheenColor:new THREE.Color('#d4cbbb')});
  const dark=material('#1d3038',.55),metal=material('#9ba6a4',.28,{metalness:.85});
  const lime=new THREE.MeshPhysicalMaterial({color:'#a9b58b',roughness:1,...fabricOptions,sheen:.7});
  const warm=material('#fff0ce',.3,{emissive:'#ffd696',emissiveIntensity:1.6});emissiveMaterials.push(warm);
  const objects=[];
  function box(w,h,d,x,y,z,mat,r=.035,feature=null,parent=model) {
    const object=new THREE.Mesh(new RoundedBoxGeometry(w,h,d,feature==='bed'?5:3,Math.min(r,w/2,h/2,d/2)),mat);
    object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;
    if(feature) {object.userData.feature=feature;clickable.push(object);}
    parent.add(object);objects.push(object);return object;
  }
  function cylinder(radius,length,x,y,z,mat,rotation=null,feature=null) {
    const object=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,length,20),mat);object.position.set(x,y,z);
    if(rotation)object.rotation.set(...rotation);object.castShadow=true;object.receiveShadow=true;
    if(feature){object.userData.feature=feature;clickable.push(object);}model.add(object);return object;
  }
  function tube(points,radius,mat,feature=null) {
    const curve=new THREE.CatmullRomCurve3(points.map(v3));
    const object=new THREE.Mesh(new THREE.TubeGeometry(curve,40,radius,8,false),mat);object.castShadow=true;
    if(feature){object.userData.feature=feature;clickable.push(object);}model.add(object);return object;
  }
  // Separate structural panels leave a genuine hollow room behind the front portal.
  const left=box(.2,2.58,4,-1.42,1.36,0,shell,.095);
  const right=box(.2,2.58,4,1.42,1.36,0,shell,.095);
  const roof=box(2.94,.22,4,0,2.58,0,shell,.1);
  const rear=box(2.94,2.6,.16,0,1.34,-1.94,shell,.07);
  box(2.94,.2,4,0,.12,0,shellEdge,.08);
  box(2.56,.07,3.83,0,.26,0,woodDark,.025);
  box(.06,2.22,3.78,-1.29,1.38,-.01,wood,.02);
  box(.06,2.22,3.78,1.29,1.38,-.01,wood,.02);
  box(2.56,2.22,.06,0,1.38,-1.82,wood,.02);
  box(2.56,.06,3.78,0,2.45,-.01,wood,.02);
  occluders.push(left,right,roof,rear);
  // Fine vertical battens and shadow gaps give the wood walls a tangible rhythm.
  for(let i=0;i<46;i++) {
    const z=-1.78+i*.08;
    box(.017,2.12,.011,-1.249,1.38,z,woodDark,.004);
    box(.017,2.12,.011,1.249,1.38,z,woodDark,.004);
  }
  for(let i=0;i<32;i++) box(.012,2.1,.017,-1.22+i*.079,1.38,-1.778,woodDark,.004);
  function roundedRect(path,x,y,w,h,r) {
    path.moveTo(x+r,y);path.lineTo(x+w-r,y);path.quadraticCurveTo(x+w,y,x+w,y+r);path.lineTo(x+w,y+h-r);path.quadraticCurveTo(x+w,y+h,x+w-r,y+h);path.lineTo(x+r,y+h);path.quadraticCurveTo(x,y+h,x,y+h-r);path.lineTo(x,y+r);path.quadraticCurveTo(x,y,x+r,y);return path;
  }
  const shape=roundedRect(new THREE.Shape(),-1.5,.12,3,2.57,.32);
  const opening=roundedRect(new THREE.Path(),-1.25,.32,2.5,2.1,.22);
  shape.holes.push(new THREE.Path(opening.getPoints(14).reverse()));
  const frameMesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.025,bevelThickness:.025,curveSegments:16}),shellEdge);
  frameMesh.position.z=1.94;frameMesh.castShadow=true;frameMesh.receiveShadow=true;model.add(frameMesh);
  // A tambour shutter rolls upwards. It starts ajar so the exterior view hints at the interior.
  door=new THREE.Group();door.position.set(0,2.4,2.015);door.userData.open=.72;model.add(door);
  const shutterMat=material('#66828b',.6,{metalness:.12});
  for(let i=0;i<28;i++) box(2.45,.072,.045,0,-.04-i*.074,0,shutterMat,.008,null,door);
  const doorHandle=box(.48,.032,.06,0,-2.04,.04,metal,.012,null,door);
  doorHandle.name='door-handle';
  const logo=new THREE.Mesh(new THREE.PlaneGeometry(.96,.48),new THREE.MeshBasicMaterial({map:labelTexture('relaxcaps',{sub:'REST. RESET. RESTART.'})}));
  logo.position.set(0,2.557,2.113);logo.scale.set(.8,.32,1);model.add(logo);
  cylinder(.025,.035,1.31,2.32,2.12,material('#d2ed9c',.4,{emissive:'#9fcb69',emissiveIntensity:1}),[Math.PI/2,0,0]);
  const sideLogo=new THREE.Mesh(new THREE.PlaneGeometry(1.45,.72),new THREE.MeshStandardMaterial({map:labelTexture('relaxcaps',{background:'#213b4b',color:'#adbdc2',sub:'A LITTLE SPACE. A BETTER JOURNEY.'}),roughness:.6}));
  sideLogo.position.set(1.523,1.5,.2);sideLogo.rotation.y=Math.PI/2;model.add(sideLogo);
  // Bed platform, upholstered edge, mattress and softly uneven quilt surface.
  box(1.67,.25,2.98,-.38,.42,-.22,woodDark,.07,'bed');
  box(1.6,.25,2.9,-.38,.66,-.25,linen,.11,'bed');
  box(1.57,.14,2.13,-.38,.83,.12,duvetMat,.065,'bed');
  const quilt=new THREE.PlaneGeometry(1.54,2.08,40,56);quilt.rotateX(-Math.PI/2);
  const position=quilt.attributes.position;
  for(let i=0;i<position.count;i++) {
    const x=position.getX(i),z=position.getZ(i);
    const fold=.025*Math.sin(z*8.3+x*2.7)*Math.exp(-Math.pow(x+.38,2)*2)+.012*Math.sin(x*19+z*6)*Math.cos(z*3)+.009*Math.cos(x*31-z*8);
    position.setY(i,fold+.015*Math.sin(z*2)*Math.cos(x*2));
  }
  quilt.computeVertexNormals();const quiltMesh=new THREE.Mesh(quilt,duvetMat);quiltMesh.position.set(-.38,.917,.12);quiltMesh.receiveShadow=true;quiltMesh.castShadow=true;quiltMesh.userData.feature='bed';model.add(quiltMesh);clickable.push(quiltMesh);
  const pillow=box(1.13,.22,.51,-.38,.91,-1.35,linen,.1,'bed');pillow.rotation.x=.07;pillow.rotation.z=-.025;
  box(1.58,.055,.2,-.38,.93,-.84,linen,.02,'bed');
  const throwBlanket=box(1.58,.06,.52,-.38,.96,.83,lime,.028,'bed');throwBlanket.rotation.z=.015;
  for(let i=0;i<16;i++)box(.012,.007,.48,-1.1+i*.096,1.0,.83,material('#a3bb76',1),.002,'bed');
  box(1.57,.28,.1,-.38,.9,-1.69,material('#788780',.95,fabricOptions),.035,'bed');
  box(.37,.019,.025,-.38,.43,1.281,metal,.008,'bed');
  // Floating shelf, phone, book and cup. These are scene details, not promised amenities.
  box(.53,.065,1.1,1,.99,-.93,woodDark,.025,'shelf');
  box(.03,.3,.045,1.15,.83,-1.24,shellEdge,.01,'shelf');box(.03,.3,.045,1.15,.83,-.61,shellEdge,.01,'shelf');
  const book=box(.31,.055,.43,.98,1.056,-1.14,material('#7b8b77',.9),.012,'shelf');book.rotation.y=-.1;
  box(.285,.03,.4,.975,1.059,-1.135,material('#eee7d3',.95),.005,'shelf');
  cylinder(.072,.13,1.01,1.12,-.64,material('#edeee7',.35),null,'shelf');
  tube([[1.07,1.15,-.64],[1.135,1.15,-.64],[1.135,1.07,-.64],[1.07,1.07,-.64]],.012,linen,'shelf');
  const phone=box(.135,.016,.26,.94,1.045,-.91,dark,.012,'charge');phone.rotation.y=.16;
  const screen=box(.12,.003,.22,.94,1.055,-.91,material('#6d8c9d',.3,{metalness:.15}),.006,'charge');screen.rotation.y=.16;
  // Wall charging panel faces into the room; sockets and ports are actual geometry.
  box(.035,.29,.43,1.235,1.33,-.43,dark,.02,'charge');
  cylinder(.066,.012,1.211,1.35,-.49,material('#8d999b',.7),[0,0,Math.PI/2],'charge');
  for(const z of [-.515,-.465])cylinder(.009,.014,1.202,1.35,z,dark,[0,0,Math.PI/2],'charge');
  box(.014,.025,.061,1.207,1.27,-.32,metal,.005,'charge');box(.016,.014,.044,1.195,1.27,-.32,dark,.003,'charge');
  box(.014,.022,.038,1.207,1.39,-.32,metal,.009,'charge');box(.016,.011,.024,1.195,1.39,-.32,dark,.004,'charge');
  cylinder(.007,.016,1.2,1.23,-.43,material('#b8d991',.5,{emissive:'#aaca83'}),[0,0,Math.PI/2],'charge');
  tube([[1.19,1.27,-.32],[1.11,1.2,-.33],[1.06,1.04,-.63],[.97,1.057,-.8]],.008,material('#e4e6db',.75),'charge');
  // Brushed metal hooks with a wooden hanger, visible when looking back towards the door.
  box(.04,.11,.76,1.228,1.99,.93,woodDark,.02,'hanger');
  for(const z of [.64,.93,1.22]) {
    cylinder(.019,.09,1.17,1.97,z,metal,[0,0,Math.PI/2],'hanger');
    tube([[1.17,1.97,z],[1.1,1.97,z],[1.095,2.02,z]],.016,metal,'hanger');
  }
  tube([[1.1,1.96,.93],[1.1,2.04,.93],[1.1,2.045,.88],[1.1,2.0,.87],[1.1,1.89,.93]],.012,metal,'hanger');
  tube([[1.1,1.89,.93],[1.1,1.67,.58],[1.1,1.65,.61],[1.1,1.65,1.25],[1.1,1.67,1.28],[1.1,1.89,.93]],.024,woodDark,'hanger');
  // Recessed ceiling strips and a flexible bedside reading light.
  box(.055,.025,3.38,-.92,2.402,-.05,warm,.009,'light');
  box(.055,.025,3.38,.92,2.402,-.05,warm,.009,'light');
  cylinder(.085,.035,-1.22,1.47,-1.24,dark,[0,0,Math.PI/2],'light');
  tube([[-1.2,1.47,-1.24],[-.99,1.48,-1.24],[-.92,1.36,-1.17]],.022,dark,'light');
  const lamp=cylinder(.065,.13,-.91,1.32,-1.16,shellEdge,[.3,0,-.2],'light');
  const lampGlow=cylinder(.052,.005,-.899,1.257,-1.14,warm,[.3,0,-.2],'light');
  lamp.name='reading-lamp';lampGlow.name='lamp-glow';
  // Vent cover, slots and unobtrusive back panel inscription.
  box(.76,.24,.03,0,2.06,-1.735,dark,.027,'air');
  for(let i=0;i<13;i++)box(.025,.16,.012,-.325+i*.054,2.06,-1.711,material('#798980',.5,{metalness:.2}),.006,'air');
  const backLabel=new THREE.Mesh(new THREE.PlaneGeometry(.63,.315),new THREE.MeshStandardMaterial({map:labelTexture('pause.',{background:'#c6ad87',color:'#665b46',sub:'YOU ARE RIGHT WHERE YOU NEED TO BE.'}),roughness:1}));
  backLabel.position.set(-.4,1.63,-1.736);model.add(backLabel);
  for(const z of [-1.5,1.5])for(const x of [-1.1,1.1])box(.22,.11,.3,x,.015,z,shellEdge,.04);
  const interiorLight=new THREE.PointLight('#ffe3b2',4.5,5,1.8);interiorLight.position.set(.2,2.15,.1);scene.add(interiorLight);
  const bedside=new THREE.PointLight('#ffdc9c',1.2,2.5,2);bedside.position.set(-.85,1.3,-1.1);scene.add(bedside);
  const frontFill=new THREE.PointLight('#eaf4ff',2,5,2);frontFill.position.set(.1,1.8,2.8);scene.add(frontFill);
  interiorLights=[interiorLight,bedside];
  return model;
}

function resize() {
  if(!renderer||disposed)return;
  const {width,height}=host.getBoundingClientRect();if(!width||!height)return;
  camera.aspect=width/height;
  camera.fov=mode==='interior'?71:(width/height<.9?49:43);
  camera.updateProjectionMatrix();renderer.setSize(width,height,false);
}
function updateHotspots() {
  const width=host.clientWidth,height=host.clientHeight;
  const direction=new THREE.Vector3();
  for(const [key,button] of hotspotButtons) {
    if(mode!=='interior'||transitioning){button.hidden=true;continue;}
    const point=v3(featureData[key].point);
    direction.copy(point).sub(camera.position);
    const distance=direction.length();raycaster.set(camera.position,direction.normalize());
    const blocked=raycaster.intersectObjects(occluders,false).some(hit=>hit.distance<distance-.05);
    projected.copy(point).project(camera);
    const visible=!blocked&&projected.z>0&&projected.z<1&&Math.abs(projected.x)<.86&&Math.abs(projected.y)<.76;
    button.hidden=!visible;
    if(visible){button.style.left=((projected.x*.5+.5)*width)+'px';button.style.top=((-projected.y*.5+.5)*height)+'px';}
  }
}
function render(time) {
  frame=0;if(disposed||document.hidden)return;
  if(activeTween) {
    const tween=activeTween;
    const t=tween.duration===0?1:Math.min(1,(time-tween.start)/tween.duration);
    const eased=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
    camera.position.lerpVectors(tween.from,tween.to,eased);camera.quaternion.slerpQuaternions(tween.qFrom,tween.qTo,eased);
    camera.fov=THREE.MathUtils.lerp(tween.fovFrom,tween.fovTo,eased);camera.updateProjectionMatrix();
    door.userData.open=THREE.MathUtils.lerp(tween.doorFrom,tween.doorTo,eased);
    if(t===1){
      activeTween=null;setBusy(false);
      if(mode==='exterior'){controls.target.copy(tween.target);controls.enabled=true;controls.update();}
      else {controls.enabled=false;syncLook();}
      resize();tween.onComplete?.();
    }
  } else if(mode==='exterior') controls.update();
  door.scale.y=Math.max(.002,1-door.userData.open);door.visible=door.userData.open<.998;
  updateHotspots();renderer.render(scene,camera);
  frame=requestAnimationFrame(render);
}
function startRendering(){if(ready&&!frame&&!disposed&&!document.hidden)frame=requestAnimationFrame(render);}

async function setup() {
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,matchMedia('(max-width:800px)').matches?1.5:1.75));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  host.append(renderer.domElement);
  scene=new THREE.Scene();scene.background=new THREE.Color('#e8eef0');
  camera=new THREE.PerspectiveCamera(43,1,.06,60);camera.position.copy(initialPosition);camera.lookAt(exteriorTarget);
  const hemisphere=ambientLight=new THREE.HemisphereLight('#edf5ff','#999c87',2.15);scene.add(hemisphere);
  const keyLight=daylight=new THREE.DirectionalLight('#fff3df',3.5);keyLight.position.set(-3,7,5);keyLight.castShadow=true;
  keyLight.shadow.mapSize.set(2048,2048);keyLight.shadow.camera.left=-6;keyLight.shadow.camera.right=6;keyLight.shadow.camera.top=6;keyLight.shadow.camera.bottom=-6;keyLight.shadow.camera.near=.5;keyLight.shadow.camera.far=18;keyLight.shadow.normalBias=.035;keyLight.shadow.bias=-.0002;keyLight.shadow.radius=4;scene.add(keyLight);
  const fill=fillLight=new THREE.DirectionalLight('#d7e7f3',1.4);fill.position.set(4,3,-4);scene.add(fill);
  await loadMaterials();
  pmrem=new THREE.PMREMGenerator(renderer);
  if(studioEnvironment){environmentTarget=pmrem.fromEquirectangular(studioEnvironment);studioEnvironment.dispose();}
  else {const environment=new RoomEnvironment();environmentTarget=pmrem.fromScene(environment,.04);environment.dispose();}
  scene.environment=environmentTarget.texture;scene.environmentIntensity=.55;pmrem.dispose();
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:'#e1e9eb',roughness:.92}));ground.rotation.x=-Math.PI/2;ground.position.y=-.05;ground.receiveShadow=true;scene.add(ground);
  buildCapsule();
  controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(exteriorTarget);controls.enableDamping=true;controls.dampingFactor=.07;controls.enablePan=false;controls.minDistance=4.6;controls.maxDistance=11.5;controls.minPolarAngle=.3;controls.maxPolarAngle=Math.PI*.49;controls.autoRotateSpeed=.55;controls.update();
  ready=true;host.dataset.ready='true';stage.dataset.renderer='webgl';setBusy(false);setMode('exterior');
  resizeObserver=new ResizeObserver(resize);resizeObserver.observe(host);resize();
  renderer.render(scene,camera);$('tourLoading').hidden=true;
  startRendering();
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();showFallback();});
}
function showFallback(error) {
  ready=false;setBusy(false);$('tourLoading').hidden=true;$('tourFallback').hidden=false;stage.dataset.renderer='fallback';
  if(frame){cancelAnimationFrame(frame);frame=0;}
  if(error)console.error('RelaxCaps 3D:',error);
}

$('enterButton').addEventListener('click',enter);
$('quickEnter').addEventListener('click',enter);
$('interiorTab').addEventListener('click',()=>{if(mode!=='interior')enter();});
$('exteriorTab').addEventListener('click',leave);$('outsideButton').addEventListener('click',leave);
$('resetView').addEventListener('click',()=>{
  if(!ready||transitioning)return;
  currentFeature=null;setMode(mode);
  animateCamera(mode==='interior'?insidePosition:initialPosition,mode==='interior'?insideTarget:exteriorTarget,{duration:950});
});
$('autoRotate').addEventListener('click',()=>{if(ready&&mode==='exterior'&&!transitioning){controls.autoRotate=!controls.autoRotate;$('autoRotate').setAttribute('aria-pressed',String(controls.autoRotate));}});
$('lightToggle').addEventListener('click',()=>{
  if(!ready)return;warmLight=!warmLight;$('lightToggle').setAttribute('aria-pressed',String(warmLight));
  for(const light of interiorLights){light.color.set(warmLight?'#ffe3b2':'#9ab9f1');light.intensity=warmLight?(light===interiorLights[0]?4.5:1.2):(light===interiorLights[0]?1.35:.3);}
  for(const material of emissiveMaterials){material.emissive.set(warmLight?'#ffd696':'#8faee8');material.emissiveIntensity=warmLight?1.6:.65;}
  applyLighting();updateCopy();
});
$('fullscreen').addEventListener('click',async()=>{
  try {if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen();}catch{ /* Unsupported on some mobile browsers; the embedded view stays usable. */ }
});
document.addEventListener('fullscreenchange',()=>{$('fullscreen').setAttribute('aria-pressed',String(document.fullscreenElement===stage));resize();});
if(!stage.requestFullscreen)$('fullscreen').hidden=true;
$('retryTour').addEventListener('click',()=>location.reload());
host.addEventListener('pointerdown',event=>{
  if(!ready||transitioning||event.button!==0||mode!=='interior')return;
  host.focus({preventScroll:true});host.setPointerCapture(event.pointerId);
  pointer={id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,moved:false};
});
host.addEventListener('pointermove',event=>{
  if(!pointer||pointer.id!==event.pointerId||transitioning)return;
  const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;pointer.x=event.clientX;pointer.y=event.clientY;
  if(Math.hypot(event.clientX-pointer.startX,event.clientY-pointer.startY)>6)pointer.moved=true;
  insideYaw-=dx*.004;insidePitch=THREE.MathUtils.clamp(insidePitch-dy*.0035,-1.15,1.1);
  camera.quaternion.setFromEuler(new THREE.Euler(insidePitch,insideYaw,0,'YXZ'));
});
host.addEventListener('pointerup',event=>{
  if(!pointer||pointer.id!==event.pointerId)return;
  const wasDrag=pointer.moved;pointer=null;
  if(host.hasPointerCapture(event.pointerId))host.releasePointerCapture(event.pointerId);
  if(wasDrag||transitioning)return;
  const rect=host.getBoundingClientRect();raycaster.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
  const hit=raycaster.intersectObjects(clickable,false)[0];if(hit?.object.userData.feature)focusFeature(hit.object.userData.feature);
});
host.addEventListener('pointercancel',()=>{pointer=null;});
host.addEventListener('keydown',event=>{
  if(!ready||transitioning)return;
  if(event.key==='Escape'&&mode==='interior'&&!document.fullscreenElement){leave();return;}
  if(mode!=='interior'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  insideYaw+=event.key==='ArrowLeft'?.09:event.key==='ArrowRight'?-.09:0;
  insidePitch=THREE.MathUtils.clamp(insidePitch+(event.key==='ArrowUp'?.07:event.key==='ArrowDown'?-.07:0),-1.15,1.1);
  camera.quaternion.setFromEuler(new THREE.Euler(insidePitch,insideYaw,0,'YXZ'));
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;}else startRendering();});
window.addEventListener('pagehide',event=>{
  if(event.persisted)return;disposed=true;cancelAnimationFrame(frame);resizeObserver?.disconnect();controls?.dispose();
  const geometries=new Set(),materials=new Set(),textures=new Set();
  scene?.traverse(object=>{if(object.geometry)geometries.add(object.geometry);for(const mat of (Array.isArray(object.material)?object.material:[object.material])){if(!mat)continue;materials.add(mat);for(const value of Object.values(mat))if(value?.isTexture)textures.add(value);}});
  geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());environmentTarget?.dispose();renderer?.dispose();
});
setBusy(true);updateCopy();
try{await setup();}catch(error){showFallback(error);}
