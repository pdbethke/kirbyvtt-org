// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
// The two 20-fight runs the corral charts read (seeds 0-19, the rule-based
// doctrine chooser in every seat, kirby-combat 0.41.0). "before" opened with
// every gun in hand and Tom McLaury holding a rifle; "after" opened as the
// record has it (kirby-combat 8390c64f).
import { fights } from '../../lib/corral';
import beforeCsv from '../../data/corral/before-doctrine.csv?raw';
import afterCsv from '../../data/corral/record-opening-doctrine.csv?raw';

export const before = fights(beforeCsv);
export const after = fights(afterCsv);
export const N = before.length;
