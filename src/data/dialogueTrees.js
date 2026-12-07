import { t } from '../i18n/index.js';

// 话题必须按角色各自的顺序推进，问错会消耗耐心。
function tree(characterId, topics) {
  return topics.map(([id, clue]) => {
    const labelKey = `dialogue.${characterId}.${id}.label`;
    const replyKey = `dialogue.${characterId}.${id}.reply`;
    return {
      id, clue, labelKey, replyKey,
      get label() { return t(labelKey); },
      get reply() { return t(replyKey); },
    };
  });
}

export const DIALOGUE_TREES = {
  elena: tree('elena', [['shift', 'C_elena_alibi'], ['call', 'C_elena_call'], ['records', 'C_elena_records']]),
  vale: tree('vale', [['exam', 'E2'], ['report', 'C_vale_6'], ['five', 'C_yuki_list']]),
  mira: tree('mira', [['work', 'C_mira_recording'], ['whisper', 'C_mira_recording'], ['voice', 'E5']]),
  kade: tree('kade', [['role', 'C_kade_permissions'], ['kernel', 'E4'], ['override', 'E3']]),
  ash: tree('ash', [['room', 'C_ash_alibi'], ['argument', 'C_victor_notes'], ['note', 'C_victor_notes']]),
  rusk: tree('rusk', [['visit', 'C_rusk_once'], ['phone', 'C_elena_call'], ['fee', 'C_rusk_fee']]),
  yuki: tree('yuki', [['family', 'C_yuki_list'], ['report', 'C_vale_6'], ['list', 'C_yuki_list']]),
  sable: tree('sable', [['arrival', 'C_sable_first'], ['knowledge', 'C_sable_details'], ['visit', 'C_guestlog']]),
  orin: tree('orin', [['trade', 'C_orin_blood'], ['files', 'C_orin_files'], ['key', 'C_master_key']]),
  petra: tree('petra', [['care', 'C_petra_no_tell'], ['session', 'C_petra_session'], ['sable', 'C_sable_details']]),
  manager: tree('manager', [['status', 'C_manager_normal'], ['consent', 'E3'], ['humidifier', 'E1']]),
};

const characterIds = Object.keys(DIALOGUE_TREES);
const replyKeys = suffix => Object.fromEntries(characterIds.map(id => [id, `dialogue.${id}.${suffix}`]));
const localizedReplies = keys => Object.defineProperties({}, Object.fromEntries(
  Object.entries(keys).map(([id, key]) => [id, { enumerable: true, get: () => t(key) }]),
));

export const COLD_KEYS = replyKeys('cold');
export const REFUSAL_KEYS = replyKeys('refusal');
export const COLD_REPLIES = localizedReplies(COLD_KEYS);
export const REFUSAL_REPLIES = localizedReplies(REFUSAL_KEYS);
