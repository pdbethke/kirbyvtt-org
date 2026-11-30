// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { readFight, readDecisions } from '../src/lib/fightlog';

const DIR = 'public/data/corral/opus-record';
const seeds = readdirSync(DIR)
  .map((f) => /^events-seed(\d+)\.jsonl$/.exec(f)?.[1])
  .filter((s): s is string => !!s)
  .map(Number);
const decisions = readDecisions(readFileSync(`${DIR}/decisions.jsonl`, 'utf8'));
const summary = readFileSync(`${DIR}/fights.csv`, 'utf8').trim().split('\n').slice(1)
  .map((l) => {
    const [seed, shots, seconds, fates] = l.split(',');
    return { seed: Number(seed), shots: Number(shots), seconds: Number(seconds), fates };
  });

// The page reads the raw events itself; the runner summarised the same fight
// from the engine's session. They must agree, or the page is telling a
// different story from the run.
test('each fight log reads as the runner summarised it', () => {
  expect(seeds.length).toBe(summary.length);
  for (const row of summary) {
    const fight = readFight(readFileSync(`${DIR}/events-seed${row.seed}.jsonl`, 'utf8'),
      decisions.filter((d) => d.seed === row.seed));
    expect(fight.shots.length, `fight ${row.seed} shots`).toBe(row.shots);
    expect(fight.seconds, `fight ${row.seed} seconds`).toBe(row.seconds);
    // The runner reads fates off the session (BODY is in the build, not the
    // log); a man it calls killed must at least have been shot in the log.
    for (const pair of row.fates.split(' | ')) {
      const [who, fate] = pair.split(':');
      if (fate === 'dead' || fate === 'dying') {
        expect(fight.wounds.some((w) => w.who === who), `${who} wounded in fight ${row.seed}`).toBe(true);
      }
    }
  }
});

// Peter, 2026-11-30: numbers yes, prose no. The engine's log carries ids,
// names and numbers, plus its own `audit` lines (our wording, citing pages).
// Anything else running to a sentence would be text off a build sheet. The
// models' reasons live in decisions.jsonl, not here, and are published on
// purpose.
test('the published event logs carry no prose', () => {
  const strings = (o: unknown, key = ''): [string, string][] =>
    typeof o === 'string' ? [[key, o]]
      : Array.isArray(o) ? o.flatMap((v) => strings(v, key))
        : o && typeof o === 'object'
          ? Object.entries(o).flatMap(([k, v]) => strings(v, k)) : [];
  for (const seed of seeds) {
    for (const line of readFileSync(`${DIR}/events-seed${seed}.jsonl`, 'utf8').trim().split('\n')) {
      for (const [key, s] of strings(JSON.parse(line))) {
        if (key === 'audit') continue;
        const words = s.split(/\s+/).filter((w) => /^[A-Za-z',.;:]+$/.test(w));
        expect(words.length, `a long string under "${key}" in fight ${seed}: ${s.slice(0, 60)}`).toBeLessThan(8);
      }
    }
  }
});

test('the fight logs index shows its charts and links every fight', async ({ page }) => {
  await page.goto('/corral/');
  await expect(page.locator('figure.chart svg[role="img"]')).toHaveCount(2);
  for (const seed of seeds) await expect(page.locator(`a[href="/corral/${seed}/"]`)).toHaveCount(1);
  await expect(page.locator('a[href^="https://www.herogames.com/"]')).toHaveCount(1);
});

test('a fight page shows its timeline and its Segments', async ({ page }) => {
  await page.goto(`/corral/${seeds[0]}/`);
  await expect(page.locator('figure.chart svg[role="img"]')).toHaveCount(1);
  await expect(page.locator('.fightlog section').first()).toBeVisible();
  await expect(page.locator('.fightlog li.decision .reason').first()).not.toBeEmpty();
});
