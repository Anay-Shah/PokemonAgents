import { getSheet, type Sheet } from './overworldSprites.js';

/**
 * The human cast, mapped onto the real FireRed/LeafGreen overworld sheets.
 *
 * These replaced a set of hand-drawn approximations that recoloured a single
 * body template - visually consistent, but obviously not the game. The sheets
 * come from the pret/pokefirered decompilation and are fetched locally by
 * `scripts/fetch-sprites.mjs`; see the README on why they are gitignored.
 */

/**
 * Every named face a map can post somewhere.
 *
 * The lab needs four; Ecruteak needs people who belong to a town rather than to
 * a laboratory, so the roles it wants - a leader, two orders of tower clergy, a
 * shopkeeper, a nurse - are drawn from FireRed's own sheets rather than
 * recoloured out of the lab staff. Johto's actual cast was never drawn in GBA
 * style, so each one is the closest FireRed equivalent by *role*: the game has
 * a ghost specialist, a tower elder and spirit mediums already.
 */
export type CastId =
  | 'oak'
  | 'daisy'
  | 'aide'
  | 'player'
  | 'leader'
  | 'elder'
  | 'medium'
  | 'clerk'
  | 'nurse';

const CAST_SHEETS: Record<CastId, string> = {
  // FireRed's player character is Red; we call him Ash.
  player: 'red_normal',
  oak: 'prof_oak',
  // Oak's granddaughter, who stands in for the old rival NPC now that Gary is
  // the CHAMPION trainer.
  daisy: 'daisy',
  aide: 'scientist',

  // Ecruteak's Gym is a ghost gym, and Agatha is the only ghost specialist
  // FireRed ever drew - the right leader for this building even though the
  // building is Morty's.
  leader: 'agatha',
  // Mr. Fuji keeps the Pokemon Tower in Lavender: robed, elderly, and already
  // the game's idea of a man who looks after a tower. He gets the Bell Tower.
  elder: 'mr_fuji',
  // The channelers haunt that same tower in their own way. A different order
  // entirely, which is what puts them at the Burned Tower rather than the Bell.
  medium: 'channeler',
  clerk: 'clerk',
  nurse: 'nurse',
};

/**
 * One sheet per trainer class, index-aligned with TRAINER_CLASSES in
 * `shared/src/species.ts`. Index 0 is the CHAMPION - the primary session -
 * which fields Gary, so the session you are most likely watching is the one
 * you would recognise.
 */
const SHEET_FOR_CLASS: string[] = [
  'blue', // CHAMPION - Gary
  'youngster',
  'lass',
  'bug_catcher',
  'scientist',
  'cooltrainer_m', // ACE TRAINER
  'hiker',
  'beauty',
  'poke_maniac', // POKeMANIAC
  'picnicker',
  'camper',
];

export function getCastSheet(id: CastId): Sheet {
  return getSheet(CAST_SHEETS[id]);
}

/** The sheet for a session's `trainerLook` index. */
export function getTrainerSheet(look: number): Sheet {
  const count = SHEET_FOR_CLASS.length;
  const index = ((look % count) + count) % count;
  return getSheet(SHEET_FOR_CLASS[index]);
}

export { PERSON_ASPECT } from './overworldSprites.js';
