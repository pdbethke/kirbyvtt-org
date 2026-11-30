// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fights, matchedPerMan, earpsWoundedCounts, median, choices } from '../src/lib/corral';

const load = (name: string) =>
  fights(readFileSync(`src/data/corral/${name}.csv`, 'utf8'));

// These are the numbers kirby-ai's scripts/corral_yardstick.py printed for
// the same two CSVs (2026-11-29), seconds corrected (see data.ts). The charts must read the files the same way.
test('the chart reading matches the yardstick', () => {
  const before = load('before-doctrine');
  const after = load('record-opening-doctrine');
  expect(before).toHaveLength(20);
  expect(after).toHaveLength(20);

  const b = matchedPerMan(before);
  const a = matchedPerMan(after);
  expect(b.wyatt_earp).toBe(10);
  expect(a.wyatt_earp).toBe(16);
  expect(b.tom_mclaury).toBe(9);
  expect(a.tom_mclaury).toBe(4);
  expect(b.frank_mclaury).toBe(15);
  expect(a.frank_mclaury).toBe(20);
  expect(b.billy_clanton).toBe(12);
  expect(a.billy_clanton).toBe(15);
  expect(a.doc_holliday).toBe(0);
  expect(a.billy_claiborne).toBe(19);

  expect(median(before.map((f) => f.shots))).toBe(9.5);
  expect(median(after.map((f) => f.shots))).toBe(7);
  expect(median(before.map((f) => f.seconds))).toBe(6);
  expect(median(after.map((f) => f.seconds))).toBe(5);

  expect(earpsWoundedCounts(before)).toEqual([9, 8, 0, 3, 0]);
  expect(earpsWoundedCounts(after)).toEqual([16, 3, 1, 0, 0]);
});

// The numbers kirby's compare probe printed for the same runs (2026-11-28/29).
// In those runs Ike Clanton and Billy Claiborne were the unarmed men; Tom
// McLaury still carried a rifle.
test('the model runs read as the probe read them', () => {
  const read = (name: string) =>
    choices(readFileSync(`src/data/corral/${name}.csv`, 'utf8'), ['ike_clanton', 'billy_claiborne']);
  expect(read('models-sonnet-5-5')).toEqual({
    fights: 5, earpWins: 5, hits: 49, shotsTaken: 68,
    earpShots: 36, earpShotsAtUnarmed: 15, wyattOpensOnFrank: 1, earpNonLethal: 4,
  });
  expect(read('models-opus-5-5')).toEqual({
    fights: 5, earpWins: 5, hits: 42, shotsTaken: 57,
    earpShots: 33, earpShotsAtUnarmed: 0, wyattOpensOnFrank: 4, earpNonLethal: 15,
  });
  expect(read('models-opus-5-5-later')).toEqual({
    fights: 5, earpWins: 5, hits: 43, shotsTaken: 64,
    earpShots: 39, earpShotsAtUnarmed: 0, wyattOpensOnFrank: 5, earpNonLethal: 21,
  });
});

test('the corral post shows three charts, each with its table', async ({ page }) => {
  await page.goto('/mobius-box/the-corral-as-it-was/');
  const figures = page.locator('article figure.chart');
  await expect(figures).toHaveCount(3);
  for (const fig of await figures.all()) {
    await expect(fig.locator('svg[role="img"]')).toBeVisible();
    await expect(fig.locator('figcaption')).not.toBeEmpty();
    await expect(fig.locator('details table')).toHaveCount(1);
  }
});
