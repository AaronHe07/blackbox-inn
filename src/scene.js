import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { CONFIG } from './data/config.js';
import { CHARACTERS } from './data/case.js';

export class LodgeScene {
  constructor(canvas,{onLocation,onCharacter}) {
    this.canvas=canvas; this.onLocation=onLocation; this.onCharacter=onCharacter;
    this.scene=new THREE.Scene(); this.scene.background=new THREE.Color('#aebdc2'); this.scene.fog=new THREE.Fog('#aebdc2',38,72);
    this.camera=new THREE.OrthographicCamera(-20,20,14,-14,.1,120); this.camera.position.set(25,30,32); this.camera.lookAt(0,0,2);
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); this.renderer.setPixelRatio(Math.min(devicePixelRatio,2)); this.renderer.shadowMap.enabled=true; this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.scene.add(new THREE.HemisphereLight('#e4f4f8','#343f4a',2.1));
    const sun=new THREE.DirectionalLight('#fff0d8',3.2); sun.position.set(-12,22,10); sun.castShadow=true; this.scene.add(sun);
    this.pickables=[]; this.rooms=new Map(); this.people=new Map(); this.raycaster=new THREE.Raycaster(); this.pointer=new THREE.Vector2();
    this.makeWorld(); this.makePlayer(); this.resize(); addEventListener('resize',()=>this.resize()); canvas.addEventListener('pointerdown',e=>this.pointerDown(e)); this.animate();
  }
  mat(color,roughness=.82){return new THREE.MeshStandardMaterial({color,roughness});}
  box(x,y,z,sx,sy,sz,color,opts={}) {const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),this.mat(color));mesh.position.set(x,y,z);mesh.castShadow=opts.cast!==false;mesh.receiveShadow=true;this.scene.add(mesh);return mesh;}
  makeWorld() {
    const ground=this.box(0,-.32,2,42,.5,34,'#62747a',{cast:false});
    const snow=new THREE.Mesh(new THREE.PlaneGeometry(80,80),this.mat('#e0e7e7'));snow.rotation.x=-Math.PI/2;snow.position.set(0,-.055,0);snow.receiveShadow=true;this.scene.add(snow);
    // Warm interior hall and snowbound perimeter.
    this.box(0,-.02,2,29,.16,23,'#27343a',{cast:false});
    this.box(0,.06,2,27,.12,21,'#425157',{cast:false});
    for(let i=0;i<16;i++){const x=-20+i*2.7,z=(i%2?18:-15);const tree=this.box(x,1.5,z,.6,3,.6,'#34483f');tree.rotation.y=i*.37;}
    // Main hall links the rooms and makes the whole lodge read as one place.
    this.box(0,.16,2,3,.2,21,'#8c8172',{cast:false}); this.box(0,.16,-1,27,.2,2.2,'#8c8172',{cast:false});
    for(const room of CONFIG.locations){
      const g=new THREE.Group();g.position.set(room.x,0,room.z);this.scene.add(g);this.rooms.set(room.id,g);
      const floor=new THREE.Mesh(new THREE.BoxGeometry(4.8,.35,3.8),this.mat(room.id==='study'?'#463d3b':'#b49c7e'));floor.position.y=.17;floor.receiveShadow=true;g.add(floor);
      // low walls create a readable dollhouse floor plan from the fixed camera
      for(const [x,z,sx,sz] of [[-2.35,0,.12,3.8],[2.35,0,.12,3.8],[0,-1.85,4.8,.12],[0,1.85,4.8,.12]]){const w=new THREE.Mesh(new THREE.BoxGeometry(sx,1.5,sz),this.mat('#68777a'));w.position.set(x,.82,z);w.castShadow=true;g.add(w);}
      const rug=new THREE.Mesh(new THREE.PlaneGeometry(2.3,1.4),this.mat(room.color));rug.rotation.x=-Math.PI/2;rug.position.set(0,.36,0);g.add(rug);
      const marker=new THREE.Mesh(new THREE.CylinderGeometry(.18,.22,.7,7),this.mat('#d1b486'));marker.position.set(0,.7,0);marker.castShadow=true;g.add(marker);
      const plaqueCanvas=document.createElement('canvas');plaqueCanvas.width=512;plaqueCanvas.height=112;const ctx=plaqueCanvas.getContext('2d');ctx.fillStyle='#172128';ctx.fillRect(0,0,512,112);ctx.fillStyle='#e6dfcb';ctx.font='600 38px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(room.name,256,56,480);const plaqueTexture=new THREE.CanvasTexture(plaqueCanvas);const plaque=new THREE.Mesh(new THREE.BoxGeometry(1.7,.38,.12),new THREE.MeshStandardMaterial({map:plaqueTexture,roughness:.7}));plaque.position.set(0,1.55,-1.68);g.add(plaque);
      const npc=CHARACTERS.find(c=>c.id===room.npc); if(npc)this.makePerson(room,npc);
      this.pickables.push({object:floor,kind:'room',room});
      // Furnishings hint at room use.
      if(room.id==='study'){this.box(room.x-.7,.65,room.z,.95,.75,.6,'#553c32');this.box(room.x-.7,1.08,room.z,.98,.12,.62,'#a77a53');}
      if(room.id==='lounge'){this.box(room.x, .5,room.z,.9,.55,.45,'#9f604a');this.box(room.x,.55,room.z+1.15,1.35,.1,.55,'#533d33');}
      if(room.id==='engine'){for(let i=0;i<3;i++){this.box(room.x-1+i,.85,room.z,.48,1.1,.42,'#344b59');this.box(room.x-1+i,.9,room.z-.23,.12,.1,.02,'#60e1d0');}}
      if(room.id==='greenhouse'){for(let i=0;i<4;i++){const p=new THREE.Mesh(new THREE.SphereGeometry(.26,8,6),this.mat(i%2?'#73975c':'#88a971'));p.position.set(room.x-1+i*.6,.65,room.z+.3);this.scene.add(p);}}
    }
    // snowy drifts and warm window lights around the lodge
    for(let i=0;i<22;i++){const p=new THREE.Mesh(new THREE.SphereGeometry(.12+Math.random()*.22,7,5),this.mat('#f1f5f4'));p.position.set((Math.random()-.5)*44,.04,(Math.random()-.5)*38);p.scale.y=.45;this.scene.add(p);}
    const fire=new THREE.PointLight('#ff9255',5,8);fire.position.set(7,2,-3);this.scene.add(fire);
    this.hitTargets=this.pickables.map(p=>p.object);
  }
  makePerson(room,npc){
    const group=new THREE.Group(); group.position.set(room.x+.95,.38,room.z+.25);group.userData.character=npc;this.scene.add(group);
    const body=new THREE.Mesh(new THREE.CylinderGeometry(.3,.42,.92,7),this.mat(npc.color));body.position.y=.56;body.castShadow=true;group.add(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.27,10,8),this.mat('#dfc0a2'));head.position.y=1.2;head.castShadow=true;group.add(head);
    const halo=new THREE.Mesh(new THREE.TorusGeometry(.42,.035,5,16),this.mat(npc.id==='victor'?'#d98b6d':'#a6d8d1'));halo.rotation.x=Math.PI/2;halo.position.y=.08;group.add(halo);
    this.people.set(npc.id,group);this.pickables.push({object:body,kind:'character',character:npc},{object:head,kind:'character',character:npc});
  }
  makePlayer(){const g=new THREE.Group();g.position.set(0,.35,0);this.scene.add(g);this.player=g;
    const body=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.55,4,8),this.mat('#d8e6e3'));body.position.y=.55;g.add(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.2,10,8),this.mat('#eed6bd'));head.position.y=1.02;g.add(head);
    const lamp=new THREE.PointLight('#d4f9ef',1.2,4);lamp.position.set(0,1.25,0);g.add(lamp);
  }
  resize(){const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight,aspect=w/h,span=20;this.camera.left=-span*aspect/1.4;this.camera.right=span*aspect/1.4;this.camera.top=span/1.4;this.camera.bottom=-span/1.4;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
  pointerDown(e){const r=this.canvas.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);const hits=this.raycaster.intersectObjects(this.pickables.map(p=>p.object),false);if(!hits.length)return;const meta=this.pickables.find(p=>p.object===hits[0].object);if(!meta)return;if(meta.kind==='character'){if(meta.character.id==='victor'){const study=CONFIG.locations.find(room=>room.id==='study');this.walk(study.name);this.onLocation(study);return;}this.walk(meta.character.place);this.onCharacter(meta.character);}else{this.walk(meta.room.name);this.onLocation(meta.room);}}
  walk(place){const target=CONFIG.locations.find(r=>r.name===place);if(!target)return;this.walkTarget=new THREE.Vector3(target.x,.35,target.z);}
  animate=()=>{requestAnimationFrame(this.animate);if(this.walkTarget){const d=this.player.position.distanceTo(this.walkTarget);if(d<.12)this.walkTarget=null;else this.player.position.lerp(this.walkTarget,.055);}for(const [i,g] of [...this.people.values()].entries())g.position.y=.38+Math.sin(performance.now()*.0017+i)*.045;this.renderer.render(this.scene,this.camera);}
}
