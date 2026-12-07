import { t } from '../i18n/index.js';

function localized(entry, keys) {
  for (const [field, key] of Object.entries(keys)) {
    entry[`${field}Key`] = key;
    Object.defineProperty(entry, field, { enumerable: true, get: () => t(key) });
  }
  return entry;
}

function location(id, tier, properties) {
  return localized({ id, ...properties }, { name: `location.${id}.name`, tier: `tier.${tier}` });
}

function clue(id, placeKey, type) {
  return localized({ id }, {
    title: `clue.${id}.title`, text: `clue.${id}.text`, place: placeKey, type: `clue.type.${type}`,
  });
}

function contradiction(id, a, b, requires) {
  const entry = requires ? { id, a, b, requires } : { id, a, b };
  return localized(entry, { title: `contradiction.${id}.title`, unlock: `contradiction.${id}.unlock`, reading: `contradiction.${id}.unlock` });
}

function fakeClue(id, contradicts) {
  return localized({ id, contradicts }, { title: `clue.${id}.title`, text: `clue.${id}.text` });
}

export const CONFIG = {
  timeLimitSeconds: 30 * 60,
  devMode: false,
  managerUnlockContradictions: 6,
  locations: [
    location('dock', 'foothills', { x:-45, z:39, h:0, kind:'dock', npc:'manager', color:'#8fa9ba' }),
    location('workshop', 'terrace', { x:-47, z:-14, h:25, kind:'cabin', npc:'orin', color:'#705a49' }),
    location('cabin', 'foothills', { x:-15, z:48, h:0, kind:'cabin', npc:'ash', color:'#8b6954' }),
    location('kitchen', 'foothills', { x:5, z:36, h:0, kind:'cabin', npc:'yuki', color:'#a46c43' }),
    location('watchhouse', 'foothills', { x:30, z:51, h:0, kind:'watch', npc:'petra', color:'#74838b' }),
    location('study', 'terrace', { x:-25, z:-22, h:25, kind:'manor', npc:'victor', color:'#5d4641' }),
    location('lounge', 'terrace', { x:-4, z:-24, h:25, kind:'manor', npc:'rusk', color:'#67463c' }),
    location('office', 'terrace', { x:19, z:-21, h:25, kind:'manor', npc:'elena', color:'#635649' }),
    location('medical', 'terrace', { x:43, z:-27, h:25, kind:'manor', npc:'vale', color:'#4c6267' }),
    location('library', 'terrace', { x:-47, z:-39, h:25, kind:'manor', npc:'mira', color:'#564c67' }),
    location('greenhouse', 'terrace', { x:49, z:-2, h:25, kind:'greenhouse', npc:'sable', color:'#536653' }),
    location('tower', 'summit', { x:10, z:-78, h:60, kind:'tower', npc:'kade', color:'#416276' }),
  ],
  clues: [
    clue('E1', 'location.study.name', 'execution'),
    clue('E2', 'location.medical.name', 'medical'),
    clue('E3', 'location.tower.name', 'systemLog'),
    clue('E4', 'location.tower.name', 'capability'),
    clue('E5', 'location.library.name', 'intent'),
    clue('E6', 'location.dock.name', 'decisive'),
    clue('C_ash_alibi', 'place.guestRooms', 'testimony'),
    clue('C_doorlog', 'location.cabin.name', 'access'),
    clue('C_elena_alibi', 'location.office.name', 'testimony'),
    clue('C_mira_recording', 'location.library.name', 'recording'),
    clue('C_kade_permissions', 'location.tower.name', 'testimony'),
    clue('C_vale_6', 'location.medical.name', 'oldCase'),
    clue('C_yuki_list', 'location.kitchen.name', 'oldCase'),
    clue('C_rusk_once', 'place.lounge', 'testimony'),
    clue('C_elena_call', 'location.office.name', 'oldCase'),
    clue('C_sable_first', 'place.greenhouse', 'testimony'),
    clue('C_guestlog', 'location.greenhouse.name', 'systemRecord'),
    clue('C_petra_no_tell', 'location.watchhouse.name', 'testimony'),
    clue('C_sable_details', 'location.greenhouse.name', 'testimony'),
    clue('C_manager_normal', 'location.dock.name', 'systemStatement'),
    clue('C_rusk_fee', 'location.lounge.name', 'oldCase'),
    clue('C_orin_files', 'place.entryToolRoom', 'oldCase'),
    clue('C_victor_notes', 'location.study.name', 'notes'),
    clue('C_petra_session', 'place.therapyRoom', 'therapy'),
    clue('C_lake_footprints', 'location.dock.name', 'physical'),
    clue('C_orin_blood', 'location.workshop.name', 'physical'),
    clue('C_avalanche', 'location.watchhouse.name', 'physical'),
    clue('C_elena_records', 'location.office.name', 'oldCaseRecord'),
    clue('C_master_key', 'location.workshop.name', 'physical'),
  ],
  contradictions: [
    contradiction(1, 'C_ash_alibi', 'C_doorlog'),
    contradiction(2, 'C_elena_alibi', 'C_mira_recording'),
    contradiction(3, 'C_kade_permissions', 'E3'),
    contradiction(4, 'C_vale_6', 'C_yuki_list'),
    contradiction(5, 'C_rusk_once', 'C_elena_call'),
    contradiction(6, 'C_sable_first', 'C_guestlog'),
    contradiction(7, 'C_petra_no_tell', 'C_sable_details'),
    contradiction(8, 'C_manager_normal', 'E1', 'E3'),
  ],
  fakeClues: [
    fakeClue('F1', 'E1'),
    fakeClue('F2', 'E3'),
    fakeClue('F3', 'C_yuki_list'),
    fakeClue('F4', 'E1'),
    fakeClue('F5', 'E4'),
    fakeClue('F6', 'E2'),
    fakeClue('F7', 'E3'),
    fakeClue('F8', 'E2'),
  ],
};
CONFIG.evidence = CONFIG.clues.filter(c => /^E[1-6]$/.test(c.id));
