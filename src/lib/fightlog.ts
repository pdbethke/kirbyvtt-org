// SPDX-License-Identifier: LicenseRef-PolyForm-Noncommercial-1.0.0
// Reads one O.K. Corral fight's published record into Segment-by-Segment
// lines: the engine's event log (kirby-ai `the_corral_deliberates.py
// --events`, one JSON object per event) and the chooser's decisions (one JSON
// object per decision, with its reason). Numbers only: the record carries no
// rulebook prose, and nothing here adds any (Peter, 2026-11-30: "numbers
// yes, prose no").

export type Side = 'Earps' | 'Cowboys' | 'horses';

export const WHO: Record<string, { name: string; short: string; side: Side }> = {
  wyatt_earp: { name: 'Wyatt Earp', short: 'Wyatt', side: 'Earps' },
  virgil_earp: { name: 'Virgil Earp', short: 'Virgil', side: 'Earps' },
  morgan_earp: { name: 'Morgan Earp', short: 'Morgan', side: 'Earps' },
  doc_holliday: { name: 'Doc Holliday', short: 'Doc', side: 'Earps' },
  billy_clanton: { name: 'Billy Clanton', short: 'Billy C.', side: 'Cowboys' },
  frank_mclaury: { name: 'Frank McLaury', short: 'Frank', side: 'Cowboys' },
  tom_mclaury: { name: 'Tom McLaury', short: 'Tom', side: 'Cowboys' },
  ike_clanton: { name: 'Ike Clanton', short: 'Ike', side: 'Cowboys' },
  billy_claiborne: { name: 'Billy Claiborne', short: 'Claiborne', side: 'Cowboys' },
  billy_clantons_horse: { name: "Billy Clanton's horse", short: "Billy's horse", side: 'horses' },
  frank_mclaurys_horse: { name: "Frank McLaury's horse", short: "Frank's horse", side: 'horses' },
};
export const MEN = Object.keys(WHO).filter((id) => WHO[id].side !== 'horses');

const nameOf = (id: string) => WHO[id]?.name ?? id;
const shortOf = (id: string) => WHO[id]?.short ?? id;

export interface Decision {
  seed: number;
  turn: number;
  segment: number;
  actor: string;
  action_id: string;
  reason: string;
}

export interface Line {
  /** 'decision' carries a reason; everything else is something the engine did. */
  kind: 'decision' | 'shot' | 'wound' | 'nerve' | 'roll' | 'move' | 'other';
  actor?: string;
  text: string;
  /** The dice and the number they had to make, when there was a roll. */
  dice?: string;
  reason?: string;
}

export interface SegmentBlock {
  turn: number;
  segment: number;
  /** Seconds into the fight: the first Segment is 1 (6E2 p.18). */
  second: number;
  order: string[];
  lines: Line[];
}

export interface Shot {
  second: number;
  shooter: string;
  target: string;
  weapon: string;
  needed: number;
  rolled: number;
  hit: boolean;
  location: string | null;
  body: number;
  stun: number;
}

/** Every 3d6 roll in the fight, by what it was for. */
export interface Roll3d6 {
  what: 'to-hit' | 'nerve (PRE)' | 'wounding (EGO)' | 'CON' | 'knockdown (DEX)' | 'reading the fight (INT)';
  who: string;
  rolled: number;
  needed: number;
}

export interface Fight {
  segments: SegmentBlock[];
  shots: Shot[];
  rolls: Roll3d6[];
  /** Second each man was wounded, for the timeline. */
  wounds: { second: number; who: string; by: string; location: string; body: number }[];
  /** How each man ended, read off the log. */
  ended: Record<string, { how: string; second: number | null }>;
  winner: string | null;
  seconds: number;
}

const ACTION_WORDS: Record<string, string> = {
  attack: 'shoots at',
  draw_weapon: 'draws',
  drop_weapon: 'drops',
  holster: 'holsters',
  move_to_cover: 'moves to cover',
  dive_for_cover: 'dives for cover',
  dodge: 'dodges',
  disengage: 'runs',
  hide: 'hides',
  presence_attack: 'makes a Presence Attack on',
  presence_attack_group: 'makes a Presence Attack on the whole group',
  conversation: 'talks to',
  disarm: 'tries to disarm',
  move_strike: 'moves and strikes',
  no_abort: 'does not abort',
  stabilize: 'kneels to stabilize',
  pick_up_weapon: 'picks up a gun',
  surrender: 'surrenders',
  set: 'takes a Set on',
  coordinate: 'coordinates an attack on',
};

/** "attack:frank_mclaury:1289194940888" read as words. */
export function actionWords(actionId: string, weapons: Map<string, string>): string {
  const [kind, a, b] = actionId.split(':');
  const verb = ACTION_WORDS[kind] ?? kind.replaceAll('_', ' ');
  const target = a && WHO[a] ? nameOf(a) : undefined;
  const weapon = weapons.get(b ?? '') ?? weapons.get(a ?? '');
  if (kind === 'draw_weapon' || kind === 'drop_weapon' || kind === 'holster') {
    return `${verb} ${weapon ?? 'a gun'}`;
  }
  if (target) return `${verb} ${target}${weapon && kind === 'attack' ? ` with the ${weapon}` : ''}`;
  return verb;
}

const sum = (xs: number[] = []) => xs.reduce((a, b) => a + b, 0);
const faces = (xs: number[] = []) => xs.join('+');

function parseJsonl<T>(text: string): T[] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as T);
}

type Ev = Record<string, any>;

export function readFight(eventsJsonl: string, decisions: Decision[]): Fight {
  const events = parseJsonl<Ev>(eventsJsonl);

  // Weapon ids to names, off the attack rows that name them.
  const weapons = new Map<string, string>();
  for (const e of events) {
    const p = e.result_payload;
    if (p?.power_source_id != null && p.power_name) weapons.set(String(p.power_source_id), p.power_name);
  }

  const segments: SegmentBlock[] = [];
  const shots: Shot[] = [];
  const rolls: Roll3d6[] = [];
  const wounds: Fight['wounds'] = [];
  const ended: Fight['ended'] = {};
  let winner: string | null = null;

  let turn = 1;
  let segment = 12;
  let second = 1;
  let block: SegmentBlock | null = null;
  const pending = new Map<string, Decision[]>();
  const declared = new Map<string, Ev>();

  const open = () => {
    block = { turn, segment, second, order: [], lines: [] };
    segments.push(block);
    pending.clear();
    for (const d of decisions) {
      if (d.turn === turn && d.segment === segment) {
        pending.set(d.actor, [...(pending.get(d.actor) ?? []), d]);
      }
    }
  };
  const flush = (actor?: string) => {
    const ids = actor ? [actor] : [...pending.keys()];
    for (const id of ids) {
      for (const d of pending.get(id) ?? []) {
        block!.lines.push({
          kind: 'decision', actor: id,
          text: `${nameOf(id)} ${actionWords(d.action_id, weapons)}`,
          reason: d.reason,
        });
      }
      pending.delete(id);
    }
  };
  const push = (line: Line) => {
    if (line.actor) flush(line.actor);
    block!.lines.push(line);
  };

  open();
  for (const e of events) {
    switch (e.kind) {
      case 'SegmentAdvanced':
        flush();
        turn = e.to_turn;
        segment = e.to_segment;
        second += 1;
        open();
        break;
      case 'ActingOrderResolved':
        block!.order = e.order;
        break;
      case 'FightRead':
        rolls.push({ what: 'reading the fight (INT)', who: e.combatant_id, rolled: e.roll, needed: e.target_number });
        push({ kind: 'roll', actor: e.combatant_id,
          text: `${nameOf(e.combatant_id)} reads the fight: INT Roll ${e.made ? 'made' : 'failed'}`,
          dice: `${e.roll} vs ${e.target_number}-` });
        break;
      case 'NerveRolled': {
        rolls.push({ what: 'nerve (PRE)', who: e.combatant_id, rolled: e.roll, needed: e.needed });
        const mods = (e.modifiers ?? []).join(', ');
        push({ kind: 'nerve', actor: e.combatant_id,
          text: `${nameOf(e.combatant_id)}'s nerve: PRE Roll${mods ? ` (${mods.replaceAll(':', ' ')})` : ''}, ${e.outcome}`,
          dice: `${e.roll} vs ${e.needed}-` });
        if (e.outcome === 'fled' || e.outcome === 'surrendered') {
          ended[e.combatant_id] = { how: e.outcome, second };
        }
        break;
      }
      case 'GripChanged':
        push({ kind: 'other', actor: e.combatant_id,
          text: `${nameOf(e.combatant_id)}: ${weapons.get(String(e.weapon_id)) ?? 'gun'} ${e.hands === 'holstered' ? 'holstered' : e.hands === 'dropped' ? 'dropped' : `in the ${e.hands === 'both' ? 'both hands' : e.hands + ' hand'}`}` });
        break;
      case 'AbortDeclared':
        push({ kind: 'other', actor: e.combatant_id,
          text: `${nameOf(e.combatant_id)} aborts his next Phase to ${String(e.to_action).replaceAll('_', ' ')}` });
        break;
      case 'ActionDeclared':
        declared.set(e.id, e);
        break;
      case 'ActionResolved': {
        const p = e.result_payload ?? {};
        const shooter = e.author?.id ?? declared.get(e.declaration_event_id)?.combatant_id;
        if (p.kind === 'attack' && p.area_use) {
          // One trigger pull, counted once; its victims' rows carry the damage.
          const needed = p.to_hit_roll + p.margin;
          shots.push({ second, shooter, target: p.target_id, weapon: p.power_name, needed,
            rolled: p.to_hit_roll, hit: !!p.hit, location: null, body: 0, stun: 0 });
          rolls.push({ what: 'to-hit', who: shooter, rolled: p.to_hit_roll, needed });
          push({ kind: 'shot', actor: shooter,
            text: `${nameOf(shooter)} fires the ${p.power_name} at ${nameOf(p.target_id)}: ${p.hit ? 'on target' : 'off target'}, catching ${(p.victims ?? []).map(nameOf).join(', ') || 'nobody'}`,
            dice: `OCV ${p.effective_ocv} vs DCV ${p.target_dcv}: needs ${p.to_hit_roll + p.margin}-, rolled ${p.to_hit_roll}` });
          break;
        }
        if (p.kind === 'attack') {
          const needed = p.to_hit_roll + p.margin;
          if (!p.area_use_id) {
            shots.push({ second, shooter, target: p.target_id, weapon: p.power_name, needed,
              rolled: p.to_hit_roll, hit: !!p.hit, location: p.location, body: p.body_dealt, stun: p.stun_dealt });
            rolls.push({ what: 'to-hit', who: shooter, rolled: p.to_hit_roll, needed });
          }
          const d = p.dice_rolled ?? {};
          const toHit = p.area_use_id ? '' : `OCV ${p.effective_ocv} vs DCV ${p.target_dcv}${p.cover_level ? `, cover ${p.cover_level}` : ''}: needs ${needed}-, rolled ${p.to_hit_roll} (${faces(d.to_hit)})`;
          if (!p.hit) {
            push({ kind: 'shot', actor: shooter,
              text: `${nameOf(shooter)} fires the ${p.power_name} at ${nameOf(p.target_id)}: miss`, dice: toHit });
            break;
          }
          if (!p.location && p.cover_level > 0 && d.hit_location?.length && !p.body_dealt && !p.stun_dealt) {
            // 6E2 p.45: behind cover, a high Hit Location roll hits the cover.
            push({ kind: 'shot', actor: shooter,
              text: `${nameOf(shooter)}'s shot at ${nameOf(p.target_id)} hits the cover in front of him`,
              dice: `${toHit}; Hit Location ${sum(d.hit_location)} (${faces(d.hit_location)}) against cover ${p.cover_level}` });
            break;
          }
          const parts = [
            toHit,
            p.location ? `Hit Location ${sum(d.hit_location)} (${faces(d.hit_location)}): ${p.location}` : '',
            d.damage?.length ? `damage dice ${faces(d.damage)}` : '',
            `${p.body_dealt} BODY, ${p.stun_dealt} STUN through`,
          ].filter(Boolean);
          push({ kind: 'shot', actor: shooter,
            text: `${nameOf(shooter)} ${p.area_use_id ? 'catches' : 'hits'} ${nameOf(p.target_id)} with the ${p.power_name}${p.location ? ` in the ${p.location}` : ''}${p.critical ? ' (Critical Hit)' : ''}`,
            dice: parts.join('; ') });
          if (p.body_dealt > 0) {
            wounds.push({ second, who: p.target_id, by: shooter, location: p.location ?? '', body: p.body_dealt });
          }
          if (p.wounding) {
            rolls.push({ what: 'wounding (EGO)', who: p.target_id, rolled: p.wounding.roll, needed: p.wounding.needed });
            push({ kind: 'wound', actor: p.target_id,
              text: `${nameOf(p.target_id)} ${p.wounding.flinched ? 'flinches: no offense this Phase' : 'keeps his nerve under the wound'} (Wounding, EGO Roll)`,
              dice: `${p.wounding.roll} vs ${p.wounding.needed}-` });
          }
          const w = p.wound;
          if (w) {
            if (w.con_roll) {
              rolls.push({ what: 'CON', who: w.target_id, rolled: w.con_roll.roll, needed: w.con_roll.needed });
            }
            push({ kind: 'wound', actor: w.target_id,
              text: `${nameOf(w.target_id)}: ${w.severity} ${w.region} wound${w.side && w.region === 'arm' ? ` (${w.side} arm)` : ''}${w.took_effect ? `, lasts ${w.lasts}` : ', shrugged off'}`,
              dice: w.con_roll ? `CON Roll ${w.con_roll.roll} vs ${w.con_roll.needed}-` : undefined });
            if (w.knockdown?.rolled) {
              rolls.push({ what: 'knockdown (DEX)', who: w.target_id, rolled: w.knockdown.roll, needed: w.knockdown.needed });
              push({ kind: 'wound', actor: w.target_id,
                text: `${nameOf(w.target_id)} ${w.knockdown.fell ? 'goes down' : 'stays on his feet'} (Knockdown, DEX Roll)`,
                dice: `${w.knockdown.roll} vs ${w.knockdown.needed}-` });
            } else if (w.knockdown?.fell) {
              push({ kind: 'wound', actor: w.target_id, text: `${nameOf(w.target_id)} goes down (Disabling wound)` });
            }
          }
          for (const s of p.status_changes ?? []) {
            push({ kind: 'wound', actor: p.target_id, text: `${nameOf(p.target_id)}: ${s}` });
            if (s === 'Dying' || s === 'Dead') ended[p.target_id] = { how: 'killed', second };
            else if (s === 'Knocked Out' && !ended[p.target_id]) ended[p.target_id] = { how: 'down', second };
          }
          break;
        }
        if (p.kind === 'disengage' || p.kind === 'move_to_cover' || p.kind === 'dive_for_cover') {
          push({ kind: 'move', actor: shooter,
            text: `${nameOf(shooter)} ${p.kind === 'disengage' ? (p.left_field ? 'gets off the lot' : 'runs') : p.reached ? 'reaches cover' : 'goes for cover'}` });
          if (p.kind === 'disengage' && p.left_field && !ended[shooter]) ended[shooter] = { how: 'fled', second };
          break;
        }
        if (p.kind && p.kind !== 'attack') {
          push({ kind: 'other', actor: shooter, text: `${nameOf(shooter)}: ${String(p.kind).replaceAll('_', ' ')}${p.target_id ? ` (${nameOf(p.target_id)})` : ''}${p.hit === false ? ', failed' : ''}` });
        }
        break;
      }
      case 'PresenceApplied':
        push({ kind: 'nerve', actor: e.target_id,
          text: `${nameOf(e.target_id)} is ${String(e.tier).replaceAll('_', ' ')} by ${nameOf(e.attacker_id)}` });
        break;
      case 'BleedingSuffered':
        push({ kind: 'wound', actor: e.combatant_id,
          text: `${nameOf(e.combatant_id)} bleeds: ${e.body_lost} BODY` });
        break;
      case 'MovementResolved': {
        const dx = e.to_pos.x - e.from_pos.x;
        const dy = e.to_pos.y - e.from_pos.y;
        push({ kind: 'move', actor: e.combatant_id,
          text: `${nameOf(e.combatant_id)} moves ${Math.hypot(dx, dy).toFixed(1)}m` });
        break;
      }
      case 'SessionEnded':
        winner = e.winner ?? null;
        break;
      default:
        break;
    }
  }
  flush();
  return { segments, shots, rolls, wounds, ended, winner, seconds: second };
}

const FATE_WORDS: Record<string, string> = {
  dead: 'killed', dying: 'killed', knocked_out: 'down', fled: 'fled', surrendered: 'surrendered',
};

/** The end state the runner read off the session ("billy_clanton:dying | ..."),
 * timed from the log: when he ran or fell there, else his last wound. */
export function withFates(fight: Fight, fates: string): Fight {
  const ended = { ...fight.ended };
  for (const pair of fates.split(' | ')) {
    const [who, fate] = pair.split(':');
    if (!who || !fate) continue;
    const how = FATE_WORDS[fate];
    if (!how) { delete ended[who]; continue; }
    const lastWound = fight.wounds.filter((w) => w.who === who).at(-1)?.second ?? null;
    ended[who] = { how, second: ended[who]?.second ?? lastWound };
  }
  return { ...fight, ended };
}

export function readDecisions(jsonl: string): Decision[] {
  return parseJsonl<Decision>(jsonl);
}

export { shortOf, nameOf };
