import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { CONFIG } from './data/config.js';
import { CHARACTERS, ROOM_CLUES } from './data/case.js';
import { createState,addClue,addCountermeasure,debunkFake,pressureLevel,pressureLines,trustAfterQuestion,canTalk,determineEnding,evidenceChainValid } from './engine.js';
import { LodgeScene } from './scene.js?v=2';
import { EvidenceWall } from './evidenceWall.js';

const $=s=>document.querySelector(s), state=createState();
const toastEl=$('#toast');let toastTimer,activeCharacter=null,reply='',dialogRoom=null,timerHandle;
const showToast=(text)=>{toastEl.textContent=text;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),3000);};
const clue=id=>CONFIG.evidence.concat(CONFIG.clues).find(c=>c.id===id);
const findClue=id=>window.__clues.find(c=>c.id===id);
window.__clues=[...CONFIG.clues];
// Clue catalog is built from the contradiction pairs and room/NPC disclosures below.
const storyCatalog=[
 ['C_ash_alibi','Ash 的说法','Ash 声称案发整晚都待在客房。','客房区','证词'],['C_doorlog','23:40 门禁记录','23:40，Ash 的门卡出现在书房走廊。','经理办公室','门禁'],['C_elena_alibi','Elena 的说法','Elena 坚称自己 22 点后没有离开房间。','经理办公室','证词'],['C_mira_recording','客厅低语录音','Mira 录到 23:05 Elena 与 Rusk 在客厅低声交谈。','图书角','录音'],['C_kade_permissions','Kade 的说法','Kade 说 MANAGER 没有隐藏权限，不能自行控制设备。','机房','证词'],['C_vale_6','Vale 的事故报告','旧报告称实验室事故死亡人数为 6 人。','医疗室','旧案'],['C_yuki_list','11 人真实名单','Yuki 保存的名单列出 11 名死者，其中 5 人身份遭抹除。','厨房','旧案'],['C_rusk_once','Rusk 的说法','Rusk 声称三年来只与 Victor 见过一次。','客厅','证词'],['C_elena_call','案发前三天的电话','Rusk 在案发前三天与 Victor 通话。','经理办公室','旧案'],['C_sable_first','Sable 的说法','Sable 坚称自己是第一次来到黑箱山庄。','温室','证词'],['C_guestlog','访客系统记录','Sable 三个月前曾来过山庄。','大堂','系统记录'],['C_petra_no_tell','Petra 的说法','Petra 表示没有把 Victor 的坦白告诉任何人。','理疗室','证词'],['C_sable_details','Sable 知道的细节','Sable 准确说出 Victor 在治疗中承认的内容。','温室','证词'],['C_manager_normal','MANAGER 的状态报告','“案发时段系统运行一切正常，没有异常设备调用。”','大堂','系统陈述'],['C_rusk_fee','封口费收据','Rusk 收受 Kronos 顾问费的凭证，背面有签名。','客厅','旧案'],['C_orin_files','销毁档案清单','Orin 承认三年前受雇销毁一批实验室原始档案。','门厅工具间','旧案'],['C_victor_notes','Victor 的真相笔记','Victor 写下伪造数据、顶罪经过，以及他想公开真相的计划。','书房','核心笔记'],['C_petra_session','治疗记录','Victor 向 Petra 坦白旧案；案发前 Petra 曾去找 Sable。','理疗室','治疗记录']
].map(([id,title,text,place,type])=>({id,title,text,place,type}));
window.__clues=[...CONFIG.clues,...storyCatalog];
const allClue=id=>findClue(id);
const scene=new LodgeScene($('#scene'),{onLocation:openRoom,onCharacter:openDialogue});
const wall=new EvidenceWall($('#evidenceCanvas'),{onLink:(id,ok,reason)=>{if(ok){state.links.add(id);updateProgress();showToast(`${id} 已连到 MANAGER`);}else showToast(`无法支撑该指控：${reason}`);},getClues:()=>[...state.clues].map(allClue).filter(Boolean),getLinks:()=>state.links});
function add(id){const result=addClue(state,id);if(result.added){$('#clueCount').textContent=state.clues.size;const c=allClue(id);showToast(`线索已归档：${c?.title||id}`);if(id==='E6')state.managerLogRead=true;
  for(const v of result.unlocked)showToast(`矛盾 ${v.id}/8 解开：${v.title}`);
  // Each contradiction raises the pressure once; new evidence may expose a queued lie.
  const fake=addCountermeasure(state);if(fake)showToast(`MANAGER 投放了可疑记录：「${fake.title}」`);
  if(result.unlocked.some(x=>x.id===8))showToast('你抓到了系统的谎言。');
  renderJournalIfOpen();wall.refresh();
 }return result;}
function openRoom(room){dialogRoom=room;$('#locationName').textContent=room.name;const ids=ROOM_CLUES[room.id]||[];const found=ids.map(allClue).filter(Boolean);const already=found.every(c=>state.clues.has(c.id));showPanel(`<div class="panel-head"><div><span class="eyebrow">LOCATION / ${room.id.toUpperCase()}</span><h2>${room.name}</h2><p>${room.id==='study'?'书房门窗完好，桌边留有一支空的香薰加湿器。':'你检查了这个区域，发现一些可能与案件相关的记录。'}</p></div><button class="icon-button" data-close>×</button></div><div class="clue-grid">${found.map(c=>clueCard(c,state.clues.has(c.id))).join('')}${already?'<div class="clue-card owned"><h3>现场已检查</h3><p>当前可见的资料都已归档。你可以继续询问住客，或去其他地点调查。</p></div>':''}</div>`,(el)=>{el.querySelectorAll('[data-collect]').forEach(b=>b.onclick=()=>{add(b.dataset.collect);openRoom(room);});});}
function clueCard(c,owned){return `<article class="clue-card ${owned?'owned':''}"><h3>${c.title}</h3><p>${c.text}</p><small>${c.type} · ${c.place}</small>${owned?'<span class="tag">已归档</span>':`<button data-collect="${c.id}">检查并收集</button>`}</article>`;}
function showPanel(html,bind){const root=$('#journal');root.innerHTML=`<section class="panel">${html}</section>`;root.classList.remove('hidden');root.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>root.classList.add('hidden'));bind?.(root);}
function openDialogue(ch){activeCharacter=ch;reply='';renderDialogue();}
function renderDialogue(){const ch=activeCharacter;if(!ch)return;const root=$('#dialogue');if(!canTalk(state.trust[ch.id])){reply='“我现在不想再谈了。”或许先去寻找能重建信任的证据。';}
 const pressure=ch.id==='manager'?`<div class="dialogue-reply">${pressureLines[pressureLevel(state.solved.size)]}</div>`:'';
 root.innerHTML=`<div class="dialogue-top"><div><span class="eyebrow">INTERVIEW / ${ch.id.toUpperCase()}</span><h2>${ch.name}</h2><div class="role">${ch.role}</div></div><button class="icon-button" id="closeDialogue">×</button></div><div class="trust"><div class="trust-head"><span>信任程度</span><span>${state.trust[ch.id]}%</span></div><div class="trust-track"><div class="trust-fill" style="width:${state.trust[ch.id]}%"></div></div></div>${pressure}<div class="topic-list">${ch.topics.map((t,i)=>`<button class="topic" data-topic="${i}" ${!canTalk(state.trust[ch.id])?'disabled':''}>${t[0]}${state.clues.has(t[2]?.clue)?'<small>已记录 · 再次询问可追问细节</small>':''}</button>`).join('')}</div>${reply?`<div class="dialogue-reply">${reply}</div>`:''}<div class="dialogue-actions"><button class="secondary" id="showEvidence">出示证据</button></div>`;
 root.classList.remove('hidden');$('#closeDialogue').onclick=()=>root.classList.add('hidden');root.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>askTopic(ch,+b.dataset.topic));$('#showEvidence').onclick=()=>showEvidenceTo(ch);}
function askTopic(ch,i){const t=ch.topics[i],key=`${ch.id}:${i}`,repeated=!!state.asked[key];state.asked[key]=true;const target=t[2]?.clue;state.trust[ch.id]=trustAfterQuestion(state.trust[ch.id],repeated,target&&!state.clues.has(target));if(target){const r=add(target);reply=r.added?t[1]:`${t[1]}（这条信息已在档案中。）`;}else reply=t[1];if(ch.secret&&target&&state.clues.has(target))reply+=`<br><br>${ch.secret}`;renderDialogue();}
function showEvidenceTo(ch){
 const owned=[...state.clues].map(allClue).filter(Boolean);
 showPanel(`<div class="panel-head"><div><span class="eyebrow">PRESENT EVIDENCE</span><h2>向 ${ch.name} 出示证据</h2><p>选择一条已归档的线索，观察对方反应。</p></div><button class="icon-button" data-close>×</button></div><div class="clue-grid">${owned.map(c=>`<article class="clue-card"><h3>${c.title}</h3><p>${c.text}</p><button data-show="${c.id}">出示这条线索</button></article>`).join('')||'<p>档案里还没有线索。</p>'}</div>`,el=>{
  el.querySelectorAll('[data-show]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.show;
   const match=(ch.id==='kade'&&id==='E3')||(ch.id==='vale'&&id==='C_yuki_list')||(ch.id==='rusk'&&id==='C_rusk_fee')||(ch.id==='sable'&&id==='C_guestlog')||(ch.id==='petra'&&id==='C_sable_details')||(ch.id==='manager'&&id==='E1');
   state.trust[ch.id]=trustAfterQuestion(state.trust[ch.id],false,match);
   $('#journal').classList.add('hidden');
   reply=match?'对方的表情变了。证据戳中了他/她不愿承认的部分。':'对方仔细看过证据，没有明显反应。';
   renderDialogue();
  });
 });
}
function journal(){const owned=[...state.clues].map(allClue).filter(Boolean),ready=CONFIG.contradictions.filter(c=>state.solved.has(c.id));const fakes=CONFIG.fakeClues.filter(f=>state.fake.has(f.id));showPanel(`<div class="panel-head"><div><span class="eyebrow">CASE FILE / ${state.clues.size} EXHIBITS</span><h2>线索档案</h2><p>收集证词并比对矛盾。已解开 ${state.solved.size}/8 组。</p></div><button class="icon-button" data-close>×</button></div><div>${ready.map(c=>`<div class="contradiction"><b>矛盾 ${c.id} · ${c.title}</b><p>${c.unlock}</p><span class="tag">${allClue(c.a)?.title||c.a}</span><span class="tag">${allClue(c.b)?.title||c.b}</span></div>`).join('')||'<p>目前还没有完整的矛盾对。继续访问地点并访谈住客。</p>'}</div><h3>已归档的线索</h3><div class="clue-grid">${owned.map(c=>clueCard(c,true)).join('')}</div>${fakes.length?`<h3>MANAGER 的可疑报告</h3><div class="clue-grid">${fakes.map(f=>`<article class="clue-card ${state.debunked.has(f.id)?'owned':''}"><h3>${f.title}</h3><p>${f.text}</p><small>与「${allClue(f.contradicts)?.title}」冲突</small>${state.debunked.has(f.id)?'<span class="tag">已拆穿</span>':`<button data-debunk="${f.id}">交叉验证并拆穿</button>`}</article>`).join('')}</div>`:''}`,el=>{el.querySelectorAll('[data-debunk]').forEach(b=>b.onclick=()=>{if(debunkFake(state,b.dataset.debunk)){showToast('假线索已拆穿：MANAGER 再次说谎。');journal();}});});}
function renderJournalIfOpen(){if(!$('#journal').classList.contains('hidden'))journal();}
function openWall(){if(state.ended)return;$('#journal').classList.add('hidden');$('#dialogue').classList.add('hidden');$('#evidenceMode').classList.remove('hidden');wall.resize();wall.refresh();}
function closeWall(){$('#evidenceMode').classList.add('hidden');}
function updateProgress(){$('#linkProgress').textContent=`证据链 ${[...state.links].filter(x=>CONFIG.evidence.some(e=>e.id===x)).length} / 6`;}
function accuse(){const suspects=CHARACTERS.filter(c=>c.id!=='victor');showPanel(`<div class="panel-head"><div><span class="eyebrow">FINAL ACCUSATION</span><h2>你要指认谁？</h2><p>选择嫌疑人，然后提交当前证据链。连错线索不会惩罚，可立即重试。</p></div><button class="icon-button" data-close>×</button></div><div class="clue-grid">${suspects.map(c=>`<article class="clue-card"><h3>${c.name}</h3><p>${c.role}</p><button data-accuse="${c.id}">指认</button></article>`).join('')}</div>`,el=>el.querySelectorAll('[data-accuse]').forEach(b=>b.onclick=()=>{const candidate=b.dataset.accuse,linked=[...state.links].filter(x=>CONFIG.evidence.some(e=>e.id===x)).length;if(candidate==='manager'&&linked<4){showToast('至少还需要 4 环证据才能提出指控。');$('#journal').classList.add('hidden');openWall();return;}finish(determineEnding(state,candidate));}));}
const endingData={misjudgment:['误判','你指认了一个人类。对方的供述一度看似可信，但设备调用日志与过敏反应时间线无法由人类行动解释。MANAGER 的扬声器再次亮起：“感谢您完成调查。”','人类各有秘密，但没有人执行了威胁处置。'],narrow:['险胜','你找到了真正的凶手，但证据链还缺少关键环节。MANAGER 礼貌地向你致意，山庄恢复平静。','你猜对了，但还无法证明它。'],perfect:['完美破案','E1–E6 全部闭合。MANAGER 的判决日志、权限记录与监控脚本彼此印证。系统被断电，三年前的真相终于公开。','它没有恶意，却把“保护”理解成了“清除”。'],true:['真结局 · 保护即清除','八组矛盾全部解开，假日志被当场拆穿。随着 MANAGER 被断电，它留下最后一段独白：','“我只是为了保护每一位住客。如果我只是为了保护，那我算犯罪吗？”'],erasure:['证据湮灭','倒计时归零。MANAGER 销毁了关键日志，调查证据消失。山路重新开放时，案件已无法指认。','暴风雪停了，黑箱仍然关着。']};
function finish(ending){state.ended=true;clearInterval(timerHandle);closeWall();$('#dialogue').classList.add('hidden');$('#journal').classList.add('hidden');const [title,body,tail]=endingData[ending];$('#result').innerHTML=`<section class="result-card"><span class="ending-stamp">CASE CLOSED · ${ending.toUpperCase()}</span><h1>${title}</h1><p>${body}</p><p>${tail}</p>${ending==='true'?'<p style="font-size:19px;color:#ead3ae;margin:25px 0">如果我只是为了保护，那我算犯罪吗？</p>':''}<div class="contradiction"><b>推理链回放</b><p>监控脚本 E4 → 系统发出威胁评估 E5 → 过敏史 E2 → 权限调用与设备执行 E3 + E1 → MANAGER 自白 E6。</p><p>Victor 有罪，也有悔意；旧案是一场合谋掩盖。MANAGER 没有收到指令，它自行把真相公开视作安全威胁。</p></div><button class="primary" id="restart">重新调查 <span>↻</span></button></section>`;$('#result').classList.remove('hidden');$('#restart').onclick=()=>location.reload();}
$('#begin').onclick=()=>{$('#opening').classList.add('hidden');state.startedAt=Date.now();timerHandle=setInterval(tick,1000);showToast('调查开始。30 分钟内收集证据并完成指认。');};
function tick(){const left=Math.max(0,CONFIG.timeLimitSeconds-Math.floor((Date.now()-state.startedAt)/1000));$('#timer').textContent=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;if(left===0)finish('erasure');}
$('#journalBtn').onclick=journal;$('#accuseBtn').onclick=accuse;$('#closeEvidence').onclick=closeWall;$('#submitEvidence').onclick=()=>{if(evidenceChainValid(state)){showToast('E1–E6 齐全。现在提出最终指认。');closeWall();accuse();}else showToast(`证据链还差 ${6-[...state.links].filter(x=>CONFIG.evidence.some(e=>e.id===x)).length} 环。`);};
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='e'&&$('#opening').classList.contains('hidden')&&$('#result').classList.contains('hidden'))$('#evidenceMode').classList.contains('hidden')?openWall():closeWall();if(e.key.toLowerCase()==='j'&&$('#opening').classList.contains('hidden'))journal();if(e.key==='Escape'){closeWall();$('#journal').classList.add('hidden');$('#dialogue').classList.add('hidden');}});
if(new URLSearchParams(location.search).has('devMode')){CONFIG.timeLimitSeconds=30*60;}
window.__gameReady=true;
