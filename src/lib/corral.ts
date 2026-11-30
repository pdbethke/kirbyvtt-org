// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
// Reads the O.K. Corral fight CSVs in src/data/corral/ the same way kirby-ai's
// scripts/corral_yardstick.py does, so a chart on the site and the yardstick
// in the repo can never tell two stories about one file. The test
// (tests/corral-charts.spec.ts) pins the numbers the yardstick printed.

/** How each man ended on 26 October 1881 (Spicer hearing, coroner's inquest). */
export const RECORD: Record<string, Outcome> = {
  wyatt_earp: 'unhurt',
  virgil_earp: 'wounded',
  morgan_earp: 'wounded',
  doc_holliday: 'wounded',
  billy_clanton: 'killed',
  frank_mclaury: 'killed',
  tom_mclaury: 'killed',
  ike_clanton: 'fled',
  billy_claiborne: 'fled',
};
export const MEN = Object.keys(RECORD);
export const EARPS = ['wyatt_earp', 'virgil_earp', 'morgan_earp', 'doc_holliday'];
export const NAMES: Record<string, string> = {
  wyatt_earp: 'Wyatt Earp',
  virgil_earp: 'Virgil Earp',
  morgan_earp: 'Morgan Earp',
  doc_holliday: 'Doc Holliday',
  billy_clanton: 'Billy Clanton',
  frank_mclaury: 'Frank McLaury',
  tom_mclaury: 'Tom McLaury',
  ike_clanton: 'Ike Clanton',
  billy_claiborne: 'Billy Claiborne',
};
export const RECORD_SHOTS = 30;

export type Outcome = 'killed' | 'down' | 'fled' | 'wounded' | 'unhurt';

export interface Fight {
  seed: string;
  shots: number;
  seconds: number;
  ended: Record<string, Outcome>;
  wounded: Set<string>;
}

const READ: Record<string, Outcome> = {
  dead: 'killed',
  dying: 'killed',
  knocked_out: 'down',
  fled: 'fled',
  surrendered: 'fled',
};

const pairs = (cell: string): [string, string][] =>
  (cell ?? '')
    .split('|')
    .filter((p) => p.includes(':'))
    .map((p) => {
      const s = p.trim();
      const i = s.indexOf(':');
      return [s.slice(0, i), s.slice(i + 1)];
    });

/** One fight per seed (the first row for that seed), as the yardstick reads it. */
export function fights(csv: string): Fight[] {
  const [head, ...rows] = csv.trim().split(/\r?\n/);
  const cols = head.split(',');
  const seen = new Map<string, Fight>();
  for (const line of rows) {
    const cells = line.split(',');
    const row = Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']));
    if (seen.has(row.seed)) continue;
    const wounded = new Set(pairs(row.fight_wounds).map(([sv]) => sv.split('>')[1]));
    const ended: Record<string, Outcome> = {};
    for (const [man, fate] of pairs(row.fight_fates)) {
      if (!(man in RECORD)) continue;
      ended[man] = READ[fate] ?? (wounded.has(man) ? 'wounded' : 'unhurt');
    }
    seen.set(row.seed, {
      seed: row.seed,
      shots: Number(row.fight_shots),
      seconds: Number(row.fight_seconds),
      ended,
      wounded,
    });
  }
  return [...seen.values()];
}

/** For each man, how many fights he ended as he did in 1881. */
export function matchedPerMan(fs: Fight[]): Record<string, number> {
  return Object.fromEntries(
    MEN.map((m) => [m, fs.filter((f) => f.ended[m] === RECORD[m]).length]),
  );
}

/** How many fights had 0, 1, 2, 3 and 4 Earps wounded (any BODY taken). */
export function earpsWoundedCounts(fs: Fight[]): number[] {
  const counts = [0, 0, 0, 0, 0];
  for (const f of fs) counts[EARPS.filter((m) => f.wounded.has(m)).length] += 1;
  return counts;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Earp actions that aren't a shot meant to kill (as kirby's compare probe counts them). */
const NON_LETHAL = new Set(['strike', 'move_strike', 'grab', 'disarm', 'conversation',
  'presence_attack', 'presence_attack_group', 'push', 'pick_up_weapon']);

export interface ChoiceSummary {
  fights: number;
  earpWins: number;
  hits: number;
  shotsTaken: number;
  earpShots: number;
  earpShotsAtUnarmed: number;
  wyattOpensOnFrank: number;
  earpNonLethal: number;
}

/** What a chooser did over a run of model-chosen fights (one row per decision). */
export function choices(csv: string, unarmed: string[]): ChoiceSummary {
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  const cols = head.split(',');
  const bySeed = new Map<string, Record<string, string>[]>();
  for (const line of lines) {
    const cells = line.split(',');
    const row = Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']));
    bySeed.set(row.seed, [...(bySeed.get(row.seed) ?? []), row]);
  }
  const s: ChoiceSummary = { fights: 0, earpWins: 0, hits: 0, shotsTaken: 0, earpShots: 0,
    earpShotsAtUnarmed: 0, wyattOpensOnFrank: 0, earpNonLethal: 0 };
  for (const rows of bySeed.values()) {
    const last = rows[rows.length - 1];
    s.fights += 1;
    if (last.winner === 'Earps') s.earpWins += 1;
    s.hits += Number(last.fight_hits);
    s.shotsTaken += Number(last.fight_hits) + Number(last.fight_misses);
    const earps = rows.filter((r) => r.side === 'Earps');
    const shots = earps.filter((r) => r.action_kind === 'attack');
    s.earpShots += shots.length;
    s.earpShotsAtUnarmed += shots.filter((r) => unarmed.includes(r.action_id.split(':')[1])).length;
    s.earpNonLethal += earps.filter((r) => NON_LETHAL.has(r.action_kind)).length;
    const first = rows.find((r) => r.actor === 'wyatt_earp' && r.action_kind === 'attack');
    if (first?.action_id.split(':')[1] === 'frank_mclaury') s.wyattOpensOnFrank += 1;
  }
  return s;
}
