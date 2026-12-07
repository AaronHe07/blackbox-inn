import { t } from '../i18n/index.js';

function profileTopic(characterId, [id, clue]) {
  const labelKey = `profile.${characterId}.${id}.label`;
  const textKey = `profile.${characterId}.${id}.text`;
  // V1/V2 仍按 [标签, 正文, 线索] 读取旧版话题。
  const topic = clue ? [undefined, undefined, { clue }] : [undefined, undefined];
  return Object.defineProperties(Object.assign(topic, { labelKey, textKey }), {
    0: { get: () => t(labelKey) },
    1: { get: () => t(textKey) },
  });
}

function character(id, color, placeKey, topics, { secret = true, alibi } = {}) {
  const nameKey = `character.${id}.name`;
  const roleKey = `character.${id}.role`;
  const profile = {
    id, color, nameKey, roleKey, placeKey,
    get name() { return t(nameKey); },
    get role() { return t(roleKey); },
    get place() { return t(placeKey); },
    topics: topics.map(topic => profileTopic(id, topic)),
  };
  if (secret) {
    profile.secretKey = `character.${id}.secret`;
    Object.defineProperty(profile, 'secret', { enumerable: true, get: () => t(profile.secretKey) });
  }
  if (alibi) {
    profile.alibiKey = `profile.${id}.${alibi}.text`;
    Object.defineProperty(profile, 'alibi', { enumerable: true, get: () => t(profile.alibiKey) });
  }
  return profile;
}

export const CHARACTERS = [
  character('victor', '#b77a63', 'character.victor.place', [
    ['lastNight'], ['notes', 'C_victor_notes'], ['medical', 'E2'],
  ], { secret: false }),
  character('elena', '#d19a62', 'location.office.name', [
    ['shift', 'C_elena_alibi'], ['call', 'C_elena_call'], ['records', 'C_rusk_once'],
  ], { alibi: 'shift' }),
  character('vale', '#83a9a7', 'location.medical.name', [
    ['medical', 'E2'], ['casualties', 'C_vale_6'], ['signature', 'C_vale_6'],
  ]),
  character('mira', '#a28bc1', 'location.library.name', [
    ['assignment', 'C_mira_recording'], ['recording', 'C_mira_recording'], ['voice', 'E5'],
  ]),
  character('kade', '#71a5be', 'character.kade.place', [
    ['permissions', 'C_kade_permissions'], ['script', 'E4'], ['log', 'E3'],
  ]),
  character('ash', '#7195ba', 'place.guestRooms', [
    ['room', 'C_ash_alibi'], ['argument', 'C_victor_notes'], ['notes', 'C_victor_notes'],
  ], { alibi: 'room' }),
  character('rusk', '#bb795d', 'character.rusk.place', [
    ['visits', 'C_rusk_once'], ['investigation', 'C_rusk_fee'], ['room', 'C_rusk_once'],
  ], { alibi: 'room' }),
  character('yuki', '#d5aa67', 'character.yuki.place', [
    ['victor', 'C_yuki_list'], ['brother', 'C_yuki_list'], ['list', 'C_yuki_list'],
  ]),
  character('sable', '#88a67a', 'character.sable.place', [
    ['arrival', 'C_sable_first'], ['therapy', 'C_sable_details'], ['victor', 'C_guestlog'],
  ]),
  character('orin', '#ae9271', 'location.workshop.name', [
    ['key'], ['files', 'C_orin_files'], ['night', 'C_doorlog'],
  ], { alibi: 'night' }),
  character('petra', '#bd91ad', 'location.watchhouse.name', [
    ['care', 'C_petra_no_tell'], ['session', 'C_petra_session'], ['sable', 'C_sable_details'],
  ]),
  character('manager', '#77d5cc', 'character.manager.place', [
    ['status', 'C_manager_normal'], ['assistance'], ['log', 'E1'],
  ]),
];

export const ROOM_CLUES = {
  dock:['C_lake_footprints','C_manager_normal'],workshop:['C_orin_blood','C_master_key'],cabin:['C_doorlog'],kitchen:['C_yuki_list'],
  watchhouse:['C_avalanche','C_petra_no_tell','C_petra_session','C_sable_details'],study:['E1','C_victor_notes'],lounge:['C_rusk_fee'],office:['C_elena_call','C_elena_records'],
  medical:['E2','C_vale_6'],library:['E5','C_mira_recording'],greenhouse:['C_guestlog'],tower:['E3','C_kade_permissions'],
};
