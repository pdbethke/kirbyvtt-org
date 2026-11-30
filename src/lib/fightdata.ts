// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
// The published fight records, read at build time. They live under
// public/data/corral/<run>/ so the same files the pages are built from are
// the ones a reader downloads.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readDecisions, readFight, withFates, type Fight } from './fightlog';

export const RUN = 'opus-record';
const DIR = join(process.cwd(), 'public', 'data', 'corral', RUN);

export interface RunMeta {
  chooser: string;
  opening: string;
  date: string;
  kirby_combat: string;
  kirby_ai: string;
  seeds: number[];
}

export const meta: RunMeta = JSON.parse(readFileSync(join(DIR, 'run.json'), 'utf8'));

const decisions = readDecisions(readFileSync(join(DIR, 'decisions.jsonl'), 'utf8'));

// How each man ended, as the runner read it off the session at the end
// (`_fight_fates`): BODY at or under 0 is dying, and BODY lives in the build,
// not in the log, so the log alone cannot say it.
const fates = new Map(readFileSync(join(DIR, 'fights.csv'), 'utf8').trim().split('\n').slice(1)
  .map((l) => { const [seed, , , f] = l.split(','); return [Number(seed), f] as const; }));

export const fights: { seed: number; fight: Fight; file: string }[] = readdirSync(DIR)
  .map((f) => /^events-seed(\d+)\.jsonl$/.exec(f))
  .filter((m): m is RegExpExecArray => m !== null)
  .map((m) => Number(m[1]))
  .sort((a, b) => a - b)
  .map((seed) => ({
    seed,
    file: `/data/corral/${RUN}/events-seed${seed}.jsonl`,
    fight: withFates(readFight(
      readFileSync(join(DIR, `events-seed${seed}.jsonl`), 'utf8'),
      decisions.filter((d) => d.seed === seed),
    ), fates.get(seed) ?? ''),
  }));
