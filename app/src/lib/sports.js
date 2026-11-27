import { initialFormats, longFormat, shortFormat } from './category-formats';

export const SPORT_OPTIONS = [
  { value: 'badminton', label: 'Badminton' },
  { value: 'pickleball', label: 'Pickleball' },
];

/** Display name for a sport value, e.g. "Pickleball". */
export const sportLabel = sport => SPORT_OPTIONS.find(option => option.value === sport)?.label ?? 'Badminton';

/** Tournament sport; tournaments saved before the field existed are badminton. */
export const sportOf = tournament => tournament?.sport ?? 'badminton';

// Pickleball has no point cap; 99 mirrors the server default because stage formats need an int cap.
const pickleball = (pointsPerGame, gamesPerMatch, slotMinutes) => ({ pointsPerGame, winBy: 2, cap: 99, gamesPerMatch, slotMinutes });

/** Scoring presets offered per sport in the stage format picker. */
export const FORMAT_PRESETS = {
  badminton: [
    { key: 'short', label: 'One game to 31 (20 min)', format: shortFormat },
    { key: 'long', label: 'Best of 3 to 21, cap 30 (30 min)', format: longFormat },
  ],
  pickleball: [
    { key: 'p11', label: 'One game to 11, win by 2 (20 min)', format: pickleball(11, 1, 20) },
    { key: 'p15', label: 'One game to 15, win by 2 (25 min)', format: pickleball(15, 1, 25) },
    { key: 'p21', label: 'One game to 21, win by 2 (30 min)', format: pickleball(21, 1, 30) },
    { key: 'p11x3', label: 'Best of 3 to 11, win by 2 (45 min)', format: pickleball(11, 3, 45) },
    { key: 'p11x5', label: 'Best of 5 to 11, win by 2 (75 min)', format: pickleball(11, 5, 75) },
  ],
};

export const presetsFor = sport => FORMAT_PRESETS[sport] ?? FORMAT_PRESETS.badminton;

/** Default stage formats for a new category; matches the server defaults for each sport. */
export function initialFormatsFor(sport) {
  if (sport !== 'pickleball') return initialFormats;
  const [oneGame] = FORMAT_PRESETS.pickleball;
  return { bracket: oneGame.format, knockout: oneGame.format };
}

const BASE_FORMATS = [
  { value: 'single_elimination', label: 'Single Elimination' },
  { value: 'round_robin', label: 'Round Robin' },
  { value: 'group_then_knockout', label: 'Round robin brackets → Knockout' },
];

/** Category draw formats; double elimination is offered for pickleball only (the server enforces it too). */
export const formatOptionsFor = sport => sport === 'pickleball'
  ? [...BASE_FORMATS.slice(0, 1), { value: 'double_elimination', label: 'Double Elimination' }, ...BASE_FORMATS.slice(1)]
  : BASE_FORMATS;

/** Formats where every entry goes straight into a bracket, with no round robin groups. */
export const isEliminationOnly = format => ['single_elimination', 'double_elimination'].includes(format);
