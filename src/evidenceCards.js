import { getLanguage, t } from './i18n/index.js';

const INK='#35332d',RUST='#963f34',FADE='#918a78';
const MONO_EN='Consolas,"Courier New",monospace',MONO_ZH='Consolas,"Microsoft YaHei","PingFang SC",monospace';
const SERIF_EN='Georgia,"Times New Roman",serif',SERIF_ZH='"Songti SC",SimSun,"Noto Serif CJK SC",serif';

function translatedField(key,fallback){
  const value=t(key);
  return value===`[${key}]` ? fallback : value;
}

export function evidenceCardTitle(item){
  return item ? translatedField(item.titleKey || `clue.${item.id}.title`,item.title) || t('ui.art') : t('ui.art');
}

function drawTextBlock(ctx,text,x,y,width,lineHeight){
  if(ctx.measureText(text).width<=width){ctx.fillText(text,x,y,width);return;}
  const parts=text.match(/\p{Script=Han}|[^\s\p{Script=Han}]+|\s+/gu) || [];
  let split=0,first='';
  for(let i=0;i<parts.length;i++){
    const next=(first+parts[i]).trimStart();
    if(ctx.measureText(next.trimEnd()).width>width)break;
    first=next;split=i+1;
  }
  const second=parts.slice(split).join('').trim();
  if(!first.trim()||!second){ctx.fillText(text,x,y,width);return;}
  ctx.fillText(first.trimEnd(),x,y-lineHeight/2,width);
  ctx.fillText(second,x,y+lineHeight/2,width);
}

export function drawEvidenceCard(canvas,item){
  const lang=getLanguage(),mono=lang==='zh'?MONO_ZH:MONO_EN,serif=lang==='zh'?SERIF_ZH:SERIF_EN;
  const title=evidenceCardTitle(item);
  canvas.lang=lang==='zh'?'zh-CN':'en';
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',title);
  const ctx=canvas.getContext('2d'),w=canvas.width=520,h=canvas.height=260;
  ctx.fillStyle='#e6dfd0';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#39362e';ctx.lineWidth=2;ctx.strokeRect(12,12,w-24,h-24);ctx.strokeStyle='#b8ad96';ctx.lineWidth=1;ctx.strokeRect(20,20,w-40,h-40);
  ctx.fillStyle=INK;ctx.font=`12px ${mono}`;ctx.fillText(t('cards.heading'),32,43,456);
  ctx.fillStyle=RUST;ctx.font=`bold ${item.id.length>3?14:18}px ${mono}`;
  const id=item.id.toUpperCase(),idWidth=Math.min(142,ctx.measureText(id).width);
  ctx.fillText(id,32,75,142);
  const titleX=Math.max(92,44+idWidth);
  ctx.fillStyle=INK;ctx.font=`bold 20px ${serif}`;drawTextBlock(ctx,title,titleX,75,488-titleX,21);
  ctx.strokeStyle='#b9b09c';ctx.beginPath();ctx.moveTo(32,92);ctx.lineTo(488,92);ctx.stroke();
  const x=260,y=158;ctx.strokeStyle=INK;ctx.fillStyle='transparent';ctx.lineWidth=3;
  if(item.id==='E1'){ctx.strokeRect(x-35,y-40,70,82);ctx.beginPath();ctx.moveTo(x-22,y-28);ctx.lineTo(x+22,y-28);ctx.moveTo(x,y-40);ctx.lineTo(x,y-55);ctx.stroke();ctx.fillStyle=RUST;ctx.fillRect(x-12,y+8,24,12);for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(x+52+i*9,y-22,10+i*3,-1.5,1.15);ctx.stroke();}}
  else if(item.id==='E2'){ctx.strokeRect(x-32,y-42,64,88);ctx.fillRect(x-10,y-19,20,40);ctx.fillRect(x-23,y-6,46,14);ctx.beginPath();ctx.moveTo(x+42,y-32);ctx.lineTo(x+106,y-32);ctx.lineTo(x+106,y+27);ctx.stroke();}
  else if(item.id==='E3'||item.id==='E4'||item.id==='E6'){ctx.beginPath();ctx.arc(x,y,34,0,Math.PI*2);ctx.stroke();for(let i=0;i<6;i++){const a=i*Math.PI/3;ctx.beginPath();ctx.moveTo(x+Math.cos(a)*35,y+Math.sin(a)*35);ctx.lineTo(x+Math.cos(a)*60,y+Math.sin(a)*60);ctx.stroke();ctx.fillStyle=RUST;ctx.beginPath();ctx.arc(x+Math.cos(a)*65,y+Math.sin(a)*65,5,0,Math.PI*2);ctx.fill();}ctx.fillStyle=INK;ctx.font=`13px ${mono}`;ctx.textAlign='center';ctx.fillText(t(`cards.diagram.${item.id}`),x,y+4,58);ctx.textAlign='start';}
  else if(item.id==='E5'){ctx.beginPath();ctx.moveTo(x-118,y+4);for(let i=0;i<238;i++){const yy=y+Math.sin(i*.13)*((i%31===12||i%31===13)?38:8);ctx.lineTo(x-118+i,yy);}ctx.stroke();ctx.fillStyle=RUST;ctx.beginPath();ctx.arc(x+70,y-27,5,0,Math.PI*2);ctx.fill();}
  else if(item.id.includes('footprints')){for(let i=0;i<5;i++){ctx.save();ctx.translate(x-20+(i%2)*28,y-37+i*18);ctx.rotate(i%2?-.3:.3);ctx.beginPath();ctx.ellipse(0,0,8,13,0,0,Math.PI*2);ctx.stroke();ctx.restore();}ctx.strokeStyle=RUST;ctx.beginPath();ctx.moveTo(x-5,y-44);ctx.lineTo(x+100,y+30);ctx.stroke();}
  else if(item.id.includes('blood')){ctx.strokeStyle=RUST;ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(x-80,y+12);ctx.bezierCurveTo(x-25,y-26,x+15,y+52,x+82,y-18);ctx.stroke();ctx.fillStyle=RUST;ctx.beginPath();ctx.arc(x+90,y+16,5,0,Math.PI*2);ctx.fill();}
  else{for(let i=0;i<5;i++){ctx.strokeStyle=i===2?RUST:FADE;ctx.beginPath();ctx.moveTo(x-92,y-39+i*17);ctx.lineTo(x+92,y-39+i*17);ctx.stroke();}ctx.strokeStyle=INK;ctx.strokeRect(x+110,y-37,34,74);ctx.beginPath();ctx.moveTo(x+118,y-20);ctx.lineTo(x+137,y-20);ctx.moveTo(x+118,y-8);ctx.lineTo(x+137,y-8);ctx.stroke();}
  const place=item.placeKey ? translatedField(item.placeKey,item.place) : item.place;
  const type=item.typeKey ? translatedField(item.typeKey,item.type) : item.type;
  ctx.fillStyle=FADE;ctx.font=`12px ${mono}`;
  const metadata=place&&type?t('cards.metadata',{place,type}):place||type;
  if(metadata)drawTextBlock(ctx,metadata,32,229,328,13);
  ctx.fillStyle=RUST;ctx.font=`bold 11px ${mono}`;ctx.textAlign='right';ctx.fillText(t('cards.stamp'),488,229,115);
}
