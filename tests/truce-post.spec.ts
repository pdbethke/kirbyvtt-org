// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The post's table, against the summary of the runs it describes
// (src/data/villain/three-way-opus.csv, written from the fight logs).
const rows = readFileSync('src/data/villain/three-way-opus.csv', 'utf8').trim().split('\n').slice(1)
  .map((l) => l.split(','))
  .map(([run, , winner, , at, hits, body, cross, truce]) =>
    ({ run, winner, at: +at, hits: +hits, body: +body, cross: +cross, truce: truce ?? '' }));
const of = (run: string) => rows.filter((r) => r.run === run);
const sum = (rs: typeof rows, k: 'cross' | 'body') => rs.reduce((n, r) => n + r[k], 0);
const agreed = (rs: typeof rows) => rs.filter((r) => r.truce.includes('accepted:')).length;

test('the truce post table matches the runs', () => {
  expect(sum(of('no-truce'), 'cross')).toBe(27);
  expect(sum(of('truce'), 'cross')).toBe(22);
  expect(sum(of('breakable-truce'), 'cross')).toBe(14);
  expect(agreed(of('truce'))).toBe(3);
  expect(agreed(of('breakable-truce'))).toBe(2);
  expect(of('no-truce').filter((r) => r.winner === 'villain')).toHaveLength(5);
  expect(of('truce').filter((r) => r.winner === 'villain')).toHaveLength(3);
  expect(of('breakable-truce').filter((r) => r.winner === 'villain')).toHaveLength(5);
  expect(rows.reduce((n, r) => n + r.body, 0)).toBe(0);
  const teamUp = of('breakable-truce').find((r) => r.truce.split(' | ').length >= 7)!;
  expect([teamUp.at, teamUp.hits]).toEqual([11, 6]);
});

test('the villain is never named', () => {
  for (const f of ['src/content/mobius-box/a-truce-at-the-corral.mdx', 'src/data/villain/three-way-opus.csv']) {
    expect(readFileSync(f, 'utf8')).not.toMatch(/drago/i);
  }
});
