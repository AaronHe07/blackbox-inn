import assert from 'node:assert/strict';
import { CONFIG } from '../src/data/config.js';
import { CHARACTERS,ROOM_CLUES } from '../src/data/case.js';
import { addClue,addCountermeasure,askTopic,createState,debunkFake,determineEnding,dialogueStatus,evidenceChainValid,identifyContradiction,managerTerminalUnlocked,preloadAllClues } from '../src/engine.js';
import { DIALOGUE_TREES } from '../src/data/dialogueTrees.js';

let passed=0;const test=(name,fn)=>{fn();passed++;console.log(`✓ ${name}`);};
const add=(s,...ids)=>ids.forEach(id=>addClue(s,id));
const full=()=>{const s=createState(1000);add(s,...CONFIG.clues.map(c=>c.id));for(const c of CONFIG.contradictions){const r=identifyContradiction(s,c.a,c.b);assert.equal(r.ok,true);}for(const e of CONFIG.evidence)s.links.add(e.id);s.managerLogRead=true;s.fake.add('F1');s.debunked.add('F1');return s;};

test('全线索预置包含全部 29 条线索（含 E6），且不改变其他案件状态', () => {
  const s = createState(1000);
  const expected = createState(1000);
  expected.clues = new Set(CONFIG.clues.map(clue => clue.id));
  assert.equal(preloadAllClues(s), 29);
  assert.equal(s.clues.has('E6'), true);
  assert.equal(managerTerminalUnlocked(s), false);
  assert.equal(preloadAllClues(s), 29);
  assert.deepEqual(s, expected);
});

test('第一次取得线索后可以配对矛盾',()=>{const s=createState();add(s,'C_ash_alibi','C_doorlog');assert.equal(s.solved.size,0);assert.equal(identifyContradiction(s,'C_ash_alibi','C_doorlog').ok,true);});
test('八组矛盾均可在推理墙配对',()=>{const s=createState();add(s,...CONFIG.clues.map(c=>c.id));for(const c of CONFIG.contradictions)assert.equal(identifyContradiction(s,c.b,c.a).ok,true);assert.equal(s.solved.size,8);});
test('矛盾配对不分线索顺序',()=>{const s=createState();add(s,'C_ash_alibi','C_doorlog');assert.equal(identifyContradiction(s,'C_doorlog','C_ash_alibi').ok,true);});
test('同一线索不能配对自身',()=>{const s=createState();add(s,'E1');assert.equal(identifyContradiction(s,'E1','E1').ok,false);});
test('没有收集的线索不可配对',()=>{assert.equal(identifyContradiction(createState(),'E1','E2').ok,false);});
test('无关线索配对给出失败结果',()=>{const s=createState();add(s,'E1','E2');assert.equal(identifyContradiction(s,'E1','E2').ok,false);});
test('矛盾 8 在 E3 前置权限日志前不能成立',()=>{const s=createState();add(s,'C_manager_normal','E1');assert.match(identifyContradiction(s,'C_manager_normal','E1').reason,/E3/);add(s,'E3');assert.equal(identifyContradiction(s,'C_manager_normal','E1').ok,true);});
test('重复配对不会重复增加矛盾数',()=>{const s=createState();add(s,'C_ash_alibi','C_doorlog');identifyContradiction(s,'C_ash_alibi','C_doorlog');assert.equal(identifyContradiction(s,'C_ash_alibi','C_doorlog').already,true);assert.equal(s.solved.size,1);});
test('MANAGER 终端需解开六组矛盾',()=>{const s=createState();for(let i=1;i<6;i++)s.solved.add(i);assert.equal(managerTerminalUnlocked(s),false);s.solved.add(6);assert.equal(managerTerminalUnlocked(s),true);});
test('六环 E1–E6 可闭合证据链',()=>{const s=createState();add(s,...CONFIG.evidence.map(e=>e.id));for(const e of CONFIG.evidence)s.links.add(e.id);assert.equal(evidenceChainValid(s),true);});
test('缺一环时证据链未闭合',()=>{const s=createState();add(s,...CONFIG.evidence.map(e=>e.id));for(const e of CONFIG.evidence.slice(0,5))s.links.add(e.id);assert.equal(evidenceChainValid(s),false);});
test('连线到未收集的证据不成立',()=>{const s=createState();for(const e of CONFIG.evidence)s.links.add(e.id);assert.equal(evidenceChainValid(s),false);});
test('六环齐全且全条件满足时是真结局',()=>{assert.equal(determineEnding(full(),'manager',2000),'true');});
test('缺少拆穿假线索条件时进入完美破案',()=>{const s=full();s.debunked.clear();assert.equal(determineEnding(s,'manager',2000),'perfect');});
test('缺少完整证据链时指认 MANAGER 为险胜',()=>{const s=full();s.links.delete('E4');assert.equal(determineEnding(s,'manager',2000),'narrow');});
test('指认人类为误判结局',()=>{assert.equal(determineEnding(full(),'ash',2000),'misjudgment');});
test('倒计时归零进入证据湮灭',()=>{const s=createState(0);assert.equal(determineEnding(s,'manager',CONFIG.timeLimitSeconds*1000),'erasure');});
test('假线索需有反证且已投放后才能拆穿',()=>{const s=createState();s.fake.add('F1');assert.equal(debunkFake(s,'F1'),false);add(s,'E1');assert.equal(debunkFake(s,'F1'),true);});
test('解开矛盾后反制系统投放与真证据相冲突的假线索',()=>{const s=createState();add(s,'E1','C_ash_alibi','C_doorlog');identifyContradiction(s,'C_ash_alibi','C_doorlog');const f=addCountermeasure(s);assert.equal(f.contradicts,'E1');assert.equal(s.fake.has(f.id),true);});
test('12 个地点、12 位角色、6 核心证据与 8 组矛盾齐备',()=>{assert.equal(CONFIG.locations.length,12);assert.equal(new Set(CONFIG.locations.map(s=>s.id)).size,12);assert.equal(CHARACTERS.length,12);assert.equal(CONFIG.evidence.length,6);assert.equal(CONFIG.contradictions.length,8);});
test('地图包含山脚、山腰、山顶三段海拔',()=>{assert.deepEqual([...new Set(CONFIG.locations.map(s=>s.h))].sort((a,b)=>a-b),[0,25,60]);});
test('线索 ID 唯一且各地点都有现场物证',()=>{assert.equal(new Set(CONFIG.clues.map(c=>c.id)).size,CONFIG.clues.length);assert.equal(CONFIG.locations.every(s=>CONFIG.clues.some(c=>c.place===s.name)),true);});
test('每位可交谈角色都有三段手写话题',()=>{assert.equal(Object.keys(DIALOGUE_TREES).length,11);assert.equal(Object.values(DIALOGUE_TREES).every(topics=>topics.length===3),true);});
test('问话必须按线索顺序推进',()=>{const s=createState();assert.equal(askTopic(s,'elena','shift').kind,'correct');assert.equal(askTopic(s,'elena','call').kind,'correct');assert.equal(askTopic(s,'elena','records').kind,'correct');assert.equal(dialogueStatus(s,'elena').stage,3);});
test('问错一次会失去一格耐心并收到方向提示',()=>{const s=createState(),r=askTopic(s,'elena','records');assert.equal(r.kind,'wrong');assert.equal(r.patience,2);assert.ok(r.reply.length>0);assert.equal(dialogueStatus(s,'elena').stage,0);});
test('同一角色耐心归零后永久拒绝问话',()=>{const s=createState();askTopic(s,'elena','records');askTopic(s,'elena','records');assert.equal(askTopic(s,'elena','records').kind,'refused');assert.equal(dialogueStatus(s,'elena').refused,true);assert.equal(askTopic(s,'elena','shift').kind,'refused');});
test('耐心值按 NPC 分开计算',()=>{const s=createState();askTopic(s,'elena','records');assert.equal(dialogueStatus(s,'elena').patience,2);assert.equal(dialogueStatus(s,'vale').patience,3);});
test('问过的正确话题可重看，不额外扣耐心',()=>{const s=createState();askTopic(s,'elena','shift');askTopic(s,'elena','call');const r=askTopic(s,'elena','shift');assert.equal(r.kind,'answered');assert.equal(dialogueStatus(s,'elena').patience,3);});
test('硬核问话失败时，关键物证仍能在现场找到',()=>{assert.ok(['dock','study','medical','library','tower'].every(site=>ROOM_CLUES[site]?.length));});

console.log(`\n${passed} v3 engine checks passed.`);
