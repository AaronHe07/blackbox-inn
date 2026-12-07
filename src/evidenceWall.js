import * as THREE from './vendor/three.module.js';
import { CHARACTERS } from './data/case.js';
import { drawEvidenceCard, evidenceCardTitle } from './evidenceCards.js';
import { getLanguage, onLanguageChange, t } from './i18n/index.js';

export class EvidenceWall {
  constructor(canvas,{onSelect,getClues,getLinks}){
    this.canvas=canvas;this.onSelect=onSelect;this.getClues=getClues;this.getLinks=getLinks;this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#171c20');
    this.camera=new THREE.OrthographicCamera(-12,12,7,-7,.1,100);this.camera.position.set(0,13,20);this.camera.lookAt(0,0,0);this.camera.updateMatrixWorld();
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.scene.add(new THREE.HemisphereLight('#b3d8d7','#1a2930',2));const light=new THREE.PointLight('#87d7c9',40,30);light.position.set(0,8,2);this.scene.add(light);
    this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();this.cardMeshes=[];this.targetMeshes=[];this.lines=new Map();this.labels=[];this.press=null;this.cardTextures=new Map();this.textureLanguage=getLanguage();
    this.makeBoard();
    onLanguageChange(()=>this.updateLanguage());
    canvas.addEventListener('pointerdown',e=>{this.press=[e.clientX,e.clientY];});canvas.addEventListener('pointerup',e=>this.clickCard(e));addEventListener('resize',()=>this.resize());this.resize();this.animate();
  }
  makeBoard(){const floor=new THREE.Mesh(new THREE.PlaneGeometry(24,14),new THREE.MeshStandardMaterial({color:'#18262e',roughness:.96}));floor.rotation.x=-Math.PI/2;floor.position.y=-.12;this.scene.add(floor);
    for(let i=0;i<9;i++){const line=new THREE.Mesh(new THREE.BoxGeometry(.012,.015,13),new THREE.MeshBasicMaterial({color:'#78b8aa',transparent:true,opacity:.13}));line.position.set(-10+i*2.5,-.05,0);this.scene.add(line);}
    const divider=new THREE.Mesh(new THREE.BoxGeometry(.025,.03,12),new THREE.MeshBasicMaterial({color:'#d3b283',transparent:true,opacity:.48}));divider.position.set(1.1,.02,0);this.scene.add(divider);
    this.cardGroup=new THREE.Group();this.targetGroup=new THREE.Group();this.scene.add(this.cardGroup,this.targetGroup);
    this.cardLabelRoot=this.ensureLabelRoot();
    this.refresh();
  }
  ensureLabelRoot(){let root=this.canvas.parentElement.querySelector('.evidence-labels');if(!root){root=document.createElement('div');root.className='evidence-labels';root.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden;';this.canvas.parentElement.append(root);}return root;}
  resize(){const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight,aspect=w/h;this.camera.left=-8.2*aspect;this.camera.right=8.2*aspect;this.camera.top=8.2/1.35;this.camera.bottom=-8.2/1.35;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);this.renderLabels();}
  cardTexture(clue){
    let texture=this.cardTextures.get(clue.id);
    if(!texture){
      const art=document.createElement('canvas');drawEvidenceCard(art,clue);
      texture=new THREE.CanvasTexture(art);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(4,this.renderer.capabilities.getMaxAnisotropy());
      this.cardTextures.set(clue.id,texture);
    }
    return texture;
  }
  addLabel(mesh,kind){
    const el=document.createElement(kind==='card'?'button':'div');
    el.style.cssText=`position:absolute;transform:translate(-50%,-50%);text-align:center;overflow-wrap:anywhere;line-height:1.05;font-weight:600;color:#e8e2d4;${kind==='card'?'background:#17262be6;padding:2px 4px;border-radius:2px;pointer-events:auto;':'text-shadow:0 1px 5px #071015;'}`;
    if(kind==='card'){
      el.type='button';el.className='evidence-card-caption';el.dataset.exhibit=mesh.userData.id;
      el.onclick=()=>{this.onSelect(mesh.userData.id);this.refresh();};
    }
    this.cardLabelRoot.appendChild(el);this.labels.push({el,mesh,kind});
  }
  rebuild(clues){
    for(const mesh of this.cardMeshes){mesh.geometry.dispose();mesh.material[0].dispose();mesh.material[2].dispose();}
    for(const mesh of this.targetMeshes){mesh.geometry.dispose();mesh.material.dispose();}
    this.cardGroup.clear();this.targetGroup.clear();this.cardMeshes=[];this.targetMeshes=[];this.labels=[];this.cardLabelRoot.replaceChildren();
    const ids=new Set(clues.map(c=>c.id));
    for(const [id,texture] of this.cardTextures)if(!ids.has(id)){texture.dispose();this.cardTextures.delete(id);}
    clues.forEach((clue,i)=>{
      const x=-5.45+(i%2)*2.75,z=-3.85+Math.floor(i/2)*2.45;
      const sides=new THREE.MeshStandardMaterial({roughness:.58,metalness:.06});
      const top=new THREE.MeshBasicMaterial({map:this.cardTexture(clue),toneMapped:false});
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(2.35,.2,1.45),[sides,sides,top,sides,sides,sides]);
      mesh.position.set(x,.25,z);mesh.userData.id=clue.id;mesh.userData.clue=clue;mesh.castShadow=true;
      this.cardGroup.add(mesh);this.cardMeshes.push(mesh);this.addLabel(mesh,'card');
    });
    CHARACTERS.filter(c=>c.id!=='victor').forEach((c,i)=>{const col=i%3,row=Math.floor(i/3);const x=4.4+col*2.25,z=-4.3+row*2.45;const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.72,.78,.22,6),new THREE.MeshStandardMaterial({color:c.id==='manager'?'#4a9d92':'#344751',emissive:c.id==='manager'?'#153832':'#101c22',roughness:.58}));mesh.position.set(x,.18,z);mesh.userData.character=c;this.targetGroup.add(mesh);this.targetMeshes.push(mesh);this.addLabel(mesh,'target');});
    this.updateLanguage();
  }
  refresh(){
    const clues=this.getClues().filter(c=>/^E[1-6]$/.test(c.id));
    if(!this.targetMeshes.length||clues.length!==this.cardMeshes.length||clues.some((c,i)=>c.id!==this.cardMeshes[i].userData.id))this.rebuild(clues);
    const links=this.getLinks();
    for(const {el,mesh,kind} of this.labels)if(kind==='card')el.setAttribute('aria-pressed', links.has(mesh.userData.id));
    for(const mesh of this.cardMeshes){
      const selected=links.has(mesh.userData.id);
      mesh.material[0].color.set(selected?'#b0c9be':'#d5c8a9');
      mesh.material[0].emissive.set(selected?'#183d36':'#201a10');
      mesh.material[2].color.set(selected?'#c9f0e5':'#ffffff');
    }
    this.drawLines();
  }
  updateLanguage(){
    const language=getLanguage(),lang=language==='zh'?'zh-CN':'en';
    let staleTextures;
    if(language!==this.textureLanguage){
      staleTextures=this.cardTextures;this.cardTextures=new Map();this.textureLanguage=language;
    }
    this.canvas.setAttribute('aria-label',t('wall.canvas'));
    this.canvas.lang=lang;
    for(const {el,mesh,kind} of this.labels){
      let text;
      if(kind==='card'){
        const {id,clue}=mesh.userData,title=evidenceCardTitle(clue);
        mesh.userData.title=title;
        mesh.material[2].map=this.cardTexture(clue);
        text=t('cards.wallLabel',{id,title});
      }else{
        const character=mesh.userData.character,key=character.nameKey||`character.${character.id}.name`;
        text=t(key);if(text===`[${key}]`)text=character.name;
      }
      el.lang=lang;el.textContent=text;el.title=text;
      el.style.fontFamily=language==='zh'?'"Microsoft YaHei","PingFang SC",sans-serif':'"Segoe UI",Arial,sans-serif';
    }
    if(staleTextures)for(const texture of staleTextures.values())texture.dispose();
    this.renderLabels();
  }
  renderLabels(){
    const canvasRect=this.canvas.getBoundingClientRect(),rootRect=this.cardLabelRoot.getBoundingClientRect();
    if(!canvasRect.width||!canvasRect.height)return;
    const unit=canvasRect.width/(this.camera.right-this.camera.left),fontSize=Math.max(8,Math.min(11,unit*.22));
    for(const {el,mesh,kind} of this.labels){
      const p=mesh.position.clone();
      if(kind==='card'){p.y=.16;p.z+=.97;}else{p.y=.55;}
      p.project(this.camera);
      el.style.left=`${canvasRect.left-rootRect.left+(p.x+1)*.5*canvasRect.width}px`;
      el.style.top=`${canvasRect.top-rootRect.top+(1-p.y)*.5*canvasRect.height}px`;
      el.style.width=`${unit*(kind==='card'?2.55:2.1)}px`;
      el.style.fontSize=`${fontSize}px`;
    }
  }
  coords(e){const r=this.canvas.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);this.ray.setFromCamera(this.pointer,this.camera);return this.ray.intersectObjects([...this.cardMeshes,...this.targetMeshes],false);}
  clickCard(e){if(!this.press)return;const distance=Math.hypot(e.clientX-this.press[0],e.clientY-this.press[1]);this.press=null;if(distance>10)return;const hits=this.coords(e),card=hits.find(h=>this.cardMeshes.includes(h.object))?.object;if(!card)return;this.onSelect(card.userData.id);this.refresh();}
  drawLines(){for(const line of this.lines.values()){this.scene.remove(line);line.geometry.dispose();line.material.dispose();}this.lines.clear();for(const id of this.getLinks()){const card=this.cardMeshes.find(m=>m.userData.id===id),manager=this.targetMeshes.find(m=>m.userData.character.id==='manager');if(!card||!manager)continue;const a=card.position.clone();a.y=.48;const b=manager.position.clone();b.y=.4;const geo=new THREE.BufferGeometry().setFromPoints([a,b]);const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:'#a2e3d4',transparent:true,opacity:.85}));this.scene.add(line);this.lines.set(id,line);}}
  animate=()=>{requestAnimationFrame(this.animate);if(!this.canvas.offsetWidth||!this.canvas.offsetHeight)return;for(const m of this.cardMeshes)m.position.y=.24+(this.getLinks().has(m.userData.id)?0.08:0);this.renderer.render(this.scene,this.camera);};
}
