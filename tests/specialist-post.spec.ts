// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The post's table, against the summary of the runs it describes
// (src/data/specialist/three-way-opus.csv, written from the fight logs).
const rows = readFileSync('src/data/specialist/three-way-opus.csv', 'utf8').trim().split('\n').slice(1)
  .map((l) => l.split(','))
  .map(([run, , winner, , at, , body, , cross, truce]) =>
    ({ run, winner, at: +at, body: +body, cross: +cross, truce: truce ?? '' }));
const of = (run: string) => rows.filter((r) => r.run === run);
const sum = (rs: typeof rows, k: 'at' | 'cross' | 'body') => rs.reduce((n, r) => n + r[k], 0);
const won = (rs: typeof rows, w: string) => rs.filter((r) => r.winner === w).length;

test('the specialist post table matches the runs', () => {
  const history = of('250pt-history-goals'), hunt = of('250pt-earps-hunt-him'), both = of('250pt-both-know');
  expect([won(history, 'truce'), won(history, 'specialist')]).toEqual([4, 1]);
  expect([won(hunt, 'specialist'), won(hunt, 'earps')]).toEqual([4, 1]);
  expect([won(both, 'specialist'), won(both, 'earps')]).toEqual([4, 1]);
  expect([sum(history, 'at'), sum(hunt, 'at'), sum(both, 'at')]).toEqual([5, 33, 40]);
  expect([sum(history, 'cross'), sum(hunt, 'cross'), sum(both, 'cross')]).toEqual([25, 15, 10]);
  expect(both.filter((r) => r.cross > 0)).toHaveLength(1);          // "all in one fight"
  expect(sum(both, 'body')).toBe(0);                                // "not one bullet got any BODY through"
  expect(history.filter((r) => r.truce.includes('accepted:earps+specialist'))).toHaveLength(4);
  expect(hunt.filter((r) => r.truce.includes('specialist'))).toHaveLength(0);   // he never offered
  expect(both.filter((r) => r.truce.includes('offered:cowboys+earps'))).toHaveLength(3);
  expect(both.filter((r) => r.truce.includes('accepted:cowboys+earps'))).toHaveLength(1);
});

test('the write-up totals are the engine\'s', () => {
  const sheet = JSON.parse(readFileSync('public/data/characters/the-specialist.sheet.json', 'utf8'));
  const chars = sheet.characteristics.reduce((n: number, c: { cost: number }) => n + c.cost, 0);
  const rest = sheet.sections.filter((s: { name: string }) => s.name !== 'complications')
    .flatMap((s: { entries: { cost: number }[] }) => s.entries).reduce((n: number, e: { cost: number }) => n + e.cost, 0);
  expect(chars + rest).toBe(sheet.totals.total_points);
});

test('the specialist pages render the write-up', async ({ page }) => {
  for (const url of ['/characters/the-specialist/', '/mobius-box/the-specialist/']) {
    await page.goto(url);
    await expect(page.locator('.writeup table').first()).toBeVisible();
    await expect(page.locator('.writeup')).toContainText('250 points spent of 250 (250 Total Points, including 50 in Complications)');
    await expect(page.locator('.writeup')).toContainText('Weaponmaster: +1d6 HKA: (only with the Monofilament Sabre)');
    await expect(page.locator('a[href="/data/characters/TheSpecialist.hdc"]')).toHaveCount(1);
  }
});

test('no licensed character is named', () => {
  for (const f of ['src/content/mobius-box/the-specialist.mdx', 'src/data/specialist/three-way-opus.csv',
                   'public/data/characters/the-specialist.sheet.json', 'public/data/characters/TheSpecialist.hdc']) {
    expect(readFileSync(f, 'utf8')).not.toMatch(/drago/i);
  }
});
