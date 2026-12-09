import { CONFIG } from './data/config.js';
import { DIALOGUE_TREES, COLD_KEYS, REFUSAL_KEYS } from './data/dialogueTrees.js';
import { t } from './i18n/index.js';

// Keep the rules and public reply values; the UI stores this stable descriptor,
// so switching language never asks the question a second time.
const response = (replyKey, reply) => ({ replyKey, reply });
function witnessReply(characterId, kind) {
  const refusal = kind === 'refused';
  const replyKey = (refusal ? REFUSAL_KEYS : COLD_KEYS)[characterId] ?? (refusal ? 'talk.defaultRefusal' : 'talk.defaultCold');
  return response(replyKey, t(replyKey));
}
const pairFailure = (reasonKey, reasonParams) => ({ ok: false, reasonKey, reasonParams, reason: t(reasonKey, reasonParams) });

export function createState(now = Date.now()) {
  return { clues:new Set(),solved:new Set(),links:new Set(),trust:{},asked:{},dialogueStage:{},patience:{},refused:new Set(),answered:new Set(),interviewed:new Set(),visited:new Set(),fake:new Set(),debunked:new Set(),managerLogRead:false,startedAt:now,ended:false };
}

export function dialogueStatus(state,characterId){
  const topics=DIALOGUE_TREES[characterId]||[];
  return { stage:state.dialogueStage[characterId]||0, patience:state.patience[characterId]??3, refused:state.refused.has(characterId), answered:topics.filter(t=>state.answered.has(`${characterId}:${t.id}`)).map(t=>t.id), topics };
}

export function askTopic(state,characterId,topicId){
  const topics=DIALOGUE_TREES[characterId]||[], topic=topics.find(t=>t.id===topicId);
  if(!topic)return {kind:'invalid'};
  const status=dialogueStatus(state,characterId);
  if(status.refused)return {kind:'refused',...witnessReply(characterId, 'refused'),patience:0};
  if(state.answered.has(`${characterId}:${topicId}`))return {kind:'answered',topic,stage:status.stage,patience:status.patience};
  const index=topics.indexOf(topic);
  if(index!==status.stage){
    const patience=Math.max(0,status.patience-1);state.patience[characterId]=patience;
    if(!patience)state.refused.add(characterId);
    const kind=patience?'wrong':'refused';
    return {kind,...witnessReply(characterId, kind),patience,stage:status.stage};
  }
  state.answered.add(`${characterId}:${topicId}`);state.dialogueStage[characterId]=status.stage+1;
  return {kind:'correct',topic,...response(topic.replyKey, topic.reply),clue:topic.clue,stage:status.stage+1,patience:status.patience};
}

export function addClue(state,id) {
  const added=!state.clues.has(id);state.clues.add(id);return {added};
}

export function preloadAllClues(state) {
  for (const clue of CONFIG.clues) addClue(state, clue.id);
  return state.clues.size;
}

export function inspectContradiction(state,first,second) {
  if(!first||!second||first===second)return pairFailure('pair.different');
  if(!state.clues.has(first)||!state.clues.has(second))return pairFailure('pair.uncollected');
  const pair=CONFIG.contradictions.find(c=>(c.a===first&&c.b===second)||(c.a===second&&c.b===first));
  if(!pair)return pairFailure('pair.noMatch');
  if(pair.requires&&!state.clues.has(pair.requires))return pairFailure('pair.requires', {id:pair.requires});
  return state.solved.has(pair.id) ? {ok:true,already:true,contradiction:pair} : {ok:true,contradiction:pair};
}

export function identifyContradiction(state,first,second) {
  const result=inspectContradiction(state,first,second);
  if(result.ok&&!result.already)state.solved.add(result.contradiction.id);
  return result;
}

export function addCountermeasure(state) {
  const level=state.solved.size;
  const candidates=CONFIG.fakeClues.slice(0,Math.min(level,8)).filter(f=>state.clues.has(f.contradicts)&&!state.fake.has(f.id));
  const fake=candidates[0];if(fake)state.fake.add(fake.id);return fake||null;
}

export function debunkFake(state,id) {
  const fake=CONFIG.fakeClues.find(f=>f.id===id);
  if(!fake||!state.fake.has(id)||!state.clues.has(fake.contradicts))return false;
  state.debunked.add(id);return true;
}

export function managerTerminalUnlocked(state){return state.solved.size>=CONFIG.managerUnlockContradictions;}

const coreEvidence=CONFIG.evidence;
export function evidenceChainValid(state){return coreEvidence.every(e=>state.links.has(e.id)&&state.clues.has(e.id));}

export function determineEnding(state,accused,now=Date.now()){
  if((now-state.startedAt)/1000>=CONFIG.timeLimitSeconds)return'erasure';
  if(accused!=='manager')return'misjudgment';
  const core=coreEvidence.every(e=>state.links.has(e.id));
  if(!core)return'narrow';
  if(state.solved.size===8&&state.managerLogRead&&state.debunked.size>0)return'true';
  return'perfect';
}
