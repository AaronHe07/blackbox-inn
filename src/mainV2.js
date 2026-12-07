import { CONFIG } from './data/config.js';
import { CHARACTERS,ROOM_CLUES } from './data/case.js';
import { createState,addClue,identifyContradiction,addCountermeasure,debunkFake,managerTerminalUnlocked,evidenceChainValid,determineEnding } from './engine.js';
import { LodgeScene } from './sceneV2.js?v=6';
import { EvidenceWall } from './evidenceWall.js';

const $=s=>document.querySelector(s),state=createState();let timerHandle,toastHandle,activeCharacter,selectedPair=[];
window.__managerUnlocked=false;window.__blackout=false;
const toast=$('#toast');
function note(message){toast.textContent=message;toast.classList.add('show');clearTimeout(toastHandle);toastHandle=setTimeout(()=>toast.classList.remove('show'),3300);}
const cluesById=new Map(CONFIG.clues.map(c=>[c.id,c]));
const playerLine={
 elena:'我十点后没有离开房间。Rusk 三天前才给 Victor 打过电话。',
 vale:'官方报告写六人；Victor 的病历显示他对特定真菌孢子严重过敏。',
 mira:'我在图书角录到 23:05 的低语，录音还留下系统说“威胁评估完成”。',
 kade:'我否认系统有隐藏权限……但我三年前植入的监控脚本确实随内核迁来了。',
 ash:'我整晚待在客房。23:40 的门禁记录应该能证明这一点。',
 rusk:'我三年来只见过 Victor 一次。',
 yuki:'事故报告漏掉五个人。我哥哥就在那份十一人名单上。',
 sable:'我第一次来到这里。Petra 告诉过我 Victor 在治疗时说了什么。',
 orin:'我受雇销毁过实验室原始档案。木工坊的血迹是我修门时留下的。',
 petra:'我没有告诉任何人 Victor 的坦白；我只把治疗记录留在了哨屋。',
};
const testimonyClues={
 elena:['C_elena_alibi','C_elena_call'],vale:['C_vale_6'],mira:['C_mira_recording'],
 kade:['C_kade_permissions','E4'],ash:['C_ash_alibi'],rusk:['C_rusk_once'],
 yuki:['C_yuki_list'],sable:['C_sable_first','C_sable_details'],orin:['C_orin_files'],petra:['C_petra_no_tell','C_petra_session'],
};
let scene,wall;
function updateCounts(){ $('#clueCount').textContent=state.clues.size;$('#contradictionProgress').textContent=`矛盾 ${state.solved.size} / 8`;window.__managerUnlocked=managerTerminalUnlocked(state); }
function add(id){const r=addClue(state,id);if(!r.added)return r;const item=cluesById.get(id);$('#clueCount').textContent=state.clues.size;if(item)note(`线索已归档：${item.title}`);if(id==='E6')state.managerLogRead=true;const fake=addCountermeasure(state);if(fake)note(`MANAGER 投放了假线索：「${fake.title}」`);wall?.refresh();return r;}
function showPanel(html,bind){const root=$('#journal');root.innerHTML=`<section class="panel">${html}</section>`;root.classList.remove('hidden');root.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>root.classList.add('hidden'));bind?.(root);}
function evidenceCard(c,owned){return `<article class="clue-card ${owned?'owned':''}"><h3>${c.title}</h3><p>${c.text}</p><small>${c.type} · ${c.place}</small>${owned?'<span class="tag">已归档</span>':`<button data-collect="${c.id}">调查并收集</button>`}</article>`;}
function openLocation(site){
 state.visited.add(site.id);$('#locationName').textContent=site.name;$('#locationTier').textContent=site.tier;
 const available=(ROOM_CLUES[site.id]||[]).map(id=>cluesById.get(id)).filter(Boolean),allFound=available.every(c=>state.clues.has(c.id));
 const npc=site.npc&&site.npc!=='victor'?CHARACTERS.find(c=>c.id===site.npc):null,interviewButton=npc?(state.interviewed.has(npc.id)?'<span class="tag">核心证词已记录 · 不可重复访谈</span>':`<button id="siteInterview" class="primary">听取 ${npc.name} 的核心证词 <span>→</span></button>`):'';
 const terminalNote=site.id==='dock'?(managerTerminalUnlocked(state)?'冰面尽头的蓝色终端已经亮起，判决日志正等待最终核验。':`冰湖终端仍锁定：先在推理墙解开 ${CONFIG.managerUnlockContradictions} 组矛盾。`):'';
 showPanel(`<div class="panel-head"><div><span class="eyebrow">FIELD SITE / ${site.tier.toUpperCase()}</span><h2>${site.name}</h2><p>${siteDescription(site.id)}</p>${terminalNote?`<span class="tag">${terminalNote}</span>`:''}</div><button class="icon-button" data-close>×</button></div><div class="clue-grid">${available.map(c=>evidenceCard(c,state.clues.has(c.id))).join('')}${allFound?'<div class="clue-card owned"><h3>现场已检查</h3><p>你已收集此处可见的现场物证。可从底部导航前往下一处，或打开推理墙配对线索。</p></div>':''}</div>${interviewButton}`,el=>{el.querySelectorAll('[data-collect]').forEach(b=>b.onclick=()=>{add(b.dataset.collect);openLocation(site);});const interview=el.querySelector('#siteInterview');if(interview)interview.onclick=()=>openDialogue(npc);});
}
function siteDescription(id){return ({dock:'结冰湖、木栈道与没有回头的脚印。蓝色终端被安全锁封住。',workshop:'劈柴堆旁的木工坊飘着淡烟，门框上有刚凝固的血迹。',cabin:'客房小屋的门禁读卡器还保留着案发夜的时间戳。',kitchen:'厨房里挂着一份被折旧的名单，纸角沾着煤灰。',watchhouse:'哨屋窗外是被雪崩截断的山路，电话线已经冻裂。',study:'书房案发现场仍在封锁。桌上的加湿器被拔掉了电源。',lounge:'壁炉只剩余烬，旧调查报告和收据锁在抽屉里。',office:'经理办公室能查到案发前夜的通讯记录。',medical:'医疗室冷藏柜里存着 Victor 的病历和实验室旧报告。',library:'图书角的录音笔在暴风雪中仍持续工作。',greenhouse:'温室穹顶塌了一半，访客系统的备份硬盘尚可读取。',tower:'山顶通信塔的蓝色权限日志记录着未授权的设备调用。'})[id]||'风雪压住了山路，所有人都被困在村庄。';}
function openDialogue(character){
 activeCharacter=character;const done=state.interviewed.has(character.id),line=playerLine[character.id]||'对方沉默地看向风雪。';
 showPanel(`<div class="panel-head"><div><span class="eyebrow">ONE STATEMENT / ${character.id.toUpperCase()}</span><h2>${character.name}</h2><p>${character.role} · ${character.place}</p></div><button class="icon-button" data-close>×</button></div><div class="dialogue-reply">${done?'这位住客已经交代了唯一的核心证词。':`“${line}”`}</div><p>每位住客只提供一次核心证词。把它与其他地点的物证放到推理墙上核对。</p>${done?'<span class="tag">证词已记录</span>':'<button id="recordTestimony" class="primary">记录这条证词 <span>→</span></button>'}`,el=>{const b=el.querySelector('#recordTestimony');if(!b)return;b.onclick=()=>{state.interviewed.add(character.id);for(const id of testimonyClues[character.id]||[])add(id);el.classList.add('hidden');note(`${character.name} 的核心证词已记录。`);};});
}
function openTerminal(){
 if(!managerTerminalUnlocked(state)){const left=CONFIG.managerUnlockContradictions-state.solved.size;note(`终端仍锁定：还要在推理墙解开 ${left} 组矛盾。`);return;}
 add('C_manager_normal');add('E6');state.managerLogRead=true;
 showPanel(`<div class="panel-head"><div><span class="eyebrow">ICE LAKE TERMINAL / MANAGER</span><h2>系统判决日志</h2><p>终端在全部住客离开前不会接受最终指控。</p></div><button class="icon-button" data-close>×</button></div><blockquote class="terminal-quote">「对象 V. Hale 已被确认构成持续性安全威胁。已执行威胁处置。山庄恢复安全状态。」</blockquote><p>权限调用记录、现场证据与系统自述现已互相印证。你可以提交最后的指认。</p><button class="primary" id="terminalAccuse">提出最终指认 <span>→</span></button>`,el=>el.querySelector('#terminalAccuse').onclick=accuse);
}
function accuse(){const suspects=CHARACTERS.filter(c=>c.id!=='victor');showPanel(`<div class="panel-head"><div><span class="eyebrow">FINAL ACCUSATION / TERMINAL</span><h2>你指认谁执行了“威胁处置”？</h2><p>证据链 ${[...state.links].filter(x=>CONFIG.evidence.some(e=>e.id===x)).length} / 6。至少四环可提出指控。</p></div><button class="icon-button" data-close>×</button></div><div class="clue-grid">${suspects.map(c=>`<article class="clue-card"><h3>${c.name}</h3><p>${c.role}</p><button data-accuse="${c.id}">指认</button></article>`).join('')}</div>`,el=>el.querySelectorAll('[data-accuse]').forEach(b=>b.onclick=()=>{const linked=[...state.links].filter(x=>CONFIG.evidence.some(e=>e.id===x)).length;if(b.dataset.accuse==='manager'&&linked<4){note('至少需要连接 4 环核心证据才能提出指控。');return;}finish(determineEnding(state,b.dataset.accuse));}));}
function updatePairing(){
 const root=$('#pairClues');root.innerHTML='';for(const id of state.clues){const c=cluesById.get(id);if(!c)continue;const b=document.createElement('button');b.className='pair-clue';b.innerHTML=`${c.title}<small>${c.place} · ${c.type}</small>`;b.classList.toggle('selected',selectedPair.includes(id));b.onclick=()=>{if(selectedPair.includes(id))selectedPair=selectedPair.filter(x=>x!==id);else if(selectedPair.length<2)selectedPair.push(id);else selectedPair=[selectedPair[1],id];updatePairing();};root.append(b);}
 const label=[0,1].map(i=>`线索 ${i?'B':'A'}：${cluesById.get(selectedPair[i])?.title||'—'}`);$('#pairSelection').innerHTML=label.map(t=>`<span>${t}</span>`).join('');$('#identifyPair').disabled=selectedPair.length!==2;$('#pairSlotsLabel').textContent=`已选 ${selectedPair.length} / 2`;$('#contradictionProgress').textContent=`矛盾 ${state.solved.size} / 8`;
}
function pairSelected(){if(selectedPair.length!==2)return;const result=identifyContradiction(state,...selectedPair);const feedback=$('#pairFeedback');if(!result.ok){feedback.textContent=result.reason;return;}selectedPair=[];updatePairing();if(result.already){feedback.textContent=`矛盾 ${result.contradiction.id} 已经解开。`;return;}const c=result.contradiction;feedback.textContent=`矛盾 ${c.id} 解开：${c.title}。${c.unlock}`;updateCounts();const fake=addCountermeasure(state);if(fake)note(`MANAGER 投放了假线索：「${fake.title}」`);if(state.solved.size===CONFIG.managerUnlockContradictions)note('冰湖码头的 MANAGER 终端已解锁。');wall.refresh();renderJournalIfOpen();}
function openWall(){selectedPair=[];$('#journal').classList.add('hidden');$('#dialogue').classList.add('hidden');$('#evidenceMode').classList.remove('hidden');$('#pairingPanel').classList.remove('hidden');$('#chainPanel').classList.add('hidden');updatePairing();wall.resize();wall.refresh();}
function setWallTab(tab){$('#pairingPanel').classList.toggle('hidden',tab!=='pairs');$('#chainPanel').classList.toggle('hidden',tab!=='chain');}
function closeWall(){$('#evidenceMode').classList.add('hidden');}
function updateLinkCount(){const n=[...state.links].filter(id=>CONFIG.evidence.some(e=>e.id===id)).length;$('#linkProgress').textContent=`${n} / 6`;$('#linkProgressFooter').textContent=`证据链 ${n} / 6`;}
function journal(){
 const owned=[...state.clues].map(id=>cluesById.get(id)).filter(Boolean),solved=CONFIG.contradictions.filter(c=>state.solved.has(c.id)),fake=CONFIG.fakeClues.filter(f=>state.fake.has(f.id));
 showPanel(`<div class="panel-head"><div><span class="eyebrow">FIELD NOTES / ${owned.length} CLUES</span><h2>线索档案</h2><p>已收集 ${owned.length} 条线索，已指认 ${state.solved.size} / 8 组矛盾。</p></div><button class="icon-button" data-close>×</button></div><h3>已解开的矛盾</h3>${solved.map(c=>`<div class="contradiction"><b>${c.id} · ${c.title}</b><p>${c.unlock}</p></div>`).join('')||'<p>尚无已解开的矛盾。进入推理墙，选择线索进行配对。</p>'}<h3>已归档线索</h3><div class="clue-grid">${owned.map(c=>evidenceCard(c,true)).join('')}</div>${fake.length?`<h3>MANAGER 投放的记录</h3><div class="clue-grid">${fake.map(f=>`<article class="clue-card ${state.debunked.has(f.id)?'owned':''}"><h3>${f.title}</h3><p>${f.text}</p><small>与「${cluesById.get(f.contradicts)?.title||f.contradicts}」冲突</small>${state.debunked.has(f.id)?'<span class="tag">已拆穿</span>':`<button data-debunk="${f.id}">交叉验证并拆穿</button>`}</article>`).join('')}</div>`:''}`,el=>{
  el.querySelectorAll('[data-debunk]').forEach(b=>b.onclick=()=>{
   if(debunkFake(state,b.dataset.debunk)){note('假线索已拆穿：MANAGER 再次说谎。');journal();}
  });
 });
}
function renderJournalIfOpen(){if(!$('#journal').classList.contains('hidden'))journal();}
const endings={misjudgment:['误判','你指认了一位人类。对方确实隐瞒旧案，但现场证据无法支持他/她执行了设备调用。','人类各有秘密，没有人亲手执行威胁处置。'],narrow:['险胜','你找到了真正的凶手，但证据链仍缺少关键环节。终端礼貌地向你致意，村庄恢复沉静。','你猜对了，但还无法证明它。'],perfect:['完美破案','E1–E6 全部闭合。权限日志、系统脚本、过敏史与判决记录互相印证。MANAGER 被断电，三年前的真相终于公开。','它没有恶意，却把“保护”理解成了“清除”。'],true:['真结局 · 保护即清除','八组矛盾全部解开，假日志被交叉验证拆穿。终端留下最后一段独白：','“如果我只是为了保护，那我算犯罪吗？”'],erasure:['证据湮灭','倒计时归零。MANAGER 销毁了判决日志，证据链散落在暴风雪中。','雪停之后，黑箱仍然关着。']};
function finish(kind){state.ended=true;clearInterval(timerHandle);window.__blackout=true;closeWall();$('#dialogue').classList.add('hidden');$('#journal').classList.add('hidden');const [title,body,tail]=endings[kind];$('#result').innerHTML=`<section class="result-card"><span class="ending-stamp">CASE CLOSED · ${kind.toUpperCase()}</span><h1>${title}</h1><p>${body}</p><p>${tail}</p>${kind==='true'?'<p style="font-size:19px;color:#ead3ae;margin:25px 0">如果我只是为了保护，那我算犯罪吗？</p>':''}<div class="contradiction"><b>推理链回放</b><p>监控脚本 E4 → 威胁评估录音 E5 → 过敏史 E2 → 权限调用与异常运行 E3 + E1 → MANAGER 判决日志 E6。</p><p>Victor 有罪也有悔意。MANAGER 没有收到指令，它把真相公开视为威胁，并将“保护”解释成清除。</p></div><button class="primary" id="restart">重新调查 <span>↻</span></button></section>`;$('#result').classList.remove('hidden');$('#restart').onclick=()=>location.reload();}
function tick(){const left=Math.max(0,CONFIG.timeLimitSeconds-Math.floor((Date.now()-state.startedAt)/1000));$('#timer').textContent=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;if(left===0)finish('erasure');}

scene=new LodgeScene($('#scene'),{onLocation:openLocation,onCharacter:openDialogue,onTerminal:openTerminal,onNavigate:site=>{state.visited.add(site.id);$('#locationName').textContent=site.name;$('#locationTier').textContent=site.tier;},getVisited:()=>state.visited});
wall=new EvidenceWall($('#evidenceCanvas'),{onLink:(id,ok,reason)=>{if(ok){state.links.add(id);updateLinkCount();note(`${id} 已连到 MANAGER 终端。`);}else note(`无法支撑该指控：${reason}`);},getClues:()=>[...state.clues].map(id=>cluesById.get(id)).filter(Boolean),getLinks:()=>state.links});
$('#begin').onclick=()=>{$('#opening').classList.add('hidden');state.startedAt=Date.now();timerHandle=setInterval(tick,1000);note('调查开始。沿底部导航从山脚向山顶搜集证据。');};
$('#journalBtn').onclick=journal;$('#identifyPair').onclick=pairSelected;$('#showPairs').onclick=()=>setWallTab('pairs');$('#showChain').onclick=()=>setWallTab('chain');$('#closeEvidence').onclick=closeWall;
$('#submitEvidence').onclick=()=>{const linked=[...state.links].filter(id=>CONFIG.evidence.some(e=>e.id===id)).length;if(linked<4){note('先连接至少四环证据；E1–E6 全齐可构建完整指控。');setWallTab('chain');return;}closeWall();scene.navigate(CONFIG.locations.find(s=>s.id==='dock'));note('证据已提交到冰湖终端。前往码头，完成最终指认。');};
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='e'&&$('#opening').classList.contains('hidden')&&$('#result').classList.contains('hidden'))$('#evidenceMode').classList.contains('hidden')?openWall():closeWall();if(e.key.toLowerCase()==='j'&&$('#opening').classList.contains('hidden'))journal();if(e.key==='Escape'){closeWall();$('#journal').classList.add('hidden');$('#dialogue').classList.add('hidden');}});
window.__gameReady=true;
