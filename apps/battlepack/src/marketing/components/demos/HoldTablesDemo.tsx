/**
 * HoldTablesDemo.tsx — an event taking its own tables out of the diary
 *
 * The "With BattlePlan" section's clickable example, and the one claim on that
 * page a reader is entitled to be sceptical about: that publishing an event
 * really does close the tables it needs, in the other app, and that
 * unpublishing gives them back. Switch it off here and the diary fills again.
 *
 * BURROW GAMES, because this is the store example and a table diary is a shop
 * thing. Mini Myths is the club, two sections up.
 *
 * WHAT IT REPLICATES, from lib/tableBlocks.ts:
 *
 *   - A block is DAY-GRANULAR. There is no timeslot dimension: chosen tables
 *     come out for the WHOLE day. That is why the right-hand column counts
 *     tables per day and not per slot — a timeslot picker here would be
 *     inventing a feature.
 *   - The scope is 'all' or a named subset, and nothing else.
 *   - Holding happens on PUBLISH and is released by unpublishing, which is why
 *     the switch is labelled for publishing rather than for blocking.
 *
 * What it leaves out: the recurring case (one `blocked_dates` row with the rule
 * copied across, not seventeen dated ones) and the rule that A LEAGUE HOLDS
 * NOTHING, because its games are self-organised over weeks. Both are in the
 * copy beside it instead — they are facts about the model rather than things a
 * three-day event can show.
 *
 * The venue is real. The event, the dates and the bookings are invented.
 */

import { useState } from 'react';

const TABLES = ['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5', 'Table 6'];

/** The three days the event runs. A block is per day, for the whole day. */
const DAYS = [
  { id: 'fri', label: 'Fri 19/02' },
  { id: 'sat', label: 'Sat 20/02' },
  { id: 'sun', label: 'Sun 21/02' },
];

type Scope = 'all' | 'selected';

export function HoldTablesDemo() {
  const [holding, setHolding] = useState(true);
  const [scope, setScope] = useState<Scope>('selected');
  const [picked, setPicked] = useState<string[]>(['Table 1', 'Table 2', 'Table 3', 'Table 4']);

  const held = !holding ? [] : scope === 'all' ? TABLES : picked;
  const free = TABLES.filter(t => !held.includes(t));

  const toggle = (t: string) =>
    setPicked(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t]));

  /* mk-frame-live: no hover scale, because scaling live text resamples it. */
  return (
    <div className="mk-frame mk-frame-live">
      <div className="mk-frame-inner">
        <div className="mk-demo" role="group" aria-label="Interactive demo of an event holding a venue's tables">
          <div className="mk-demo-panel mk-hold">
            <div className="mk-pair-head">
              <div>
                <h3 className="mk-demo-title">Mythic Open</h3>
                <p className="mk-pair-sub">Burrow Games &middot; three days &middot; 6 tables</p>
              </div>
              <button
                type="button"
                className="mk-hold-switch"
                role="switch"
                aria-checked={holding}
                onClick={() => setHolding(h => !h)}
              >
                <span className="mk-hold-knob" />
                <span className="mk-hold-switch-text">{holding ? 'Published' : 'Unpublished'}</span>
              </button>
            </div>

            <div className="mk-pair-body mk-hold-body">
              <section className="mk-pair-col">
                <h4 className="mk-pair-label">Tables this event holds</h4>

                <div className="mk-hold-scope" role="group" aria-label="Which tables">
                  {(['all', 'selected'] as Scope[]).map(s => (
                    <button
                      key={s}
                      type="button"
                      className="mk-events-chip"
                      aria-pressed={scope === s}
                      disabled={!holding}
                      onClick={() => setScope(s)}
                    >
                      {s === 'all' ? 'All tables' : 'Just these'}
                    </button>
                  ))}
                </div>

                <ul className="mk-hold-tables">
                  {TABLES.map(t => {
                    const on = held.includes(t);
                    return (
                      <li key={t}>
                        <button
                          type="button"
                          className="mk-hold-table"
                          data-on={on}
                          aria-pressed={on}
                          disabled={!holding || scope === 'all'}
                          onClick={() => toggle(t)}
                        >
                          <span className="mk-hold-box" aria-hidden="true" />
                          {t}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="mk-pair-col">
                <h4 className="mk-pair-label">What customers can still book</h4>
                {/* Day-granular: a held table is gone for the whole day, which
                    is why this counts days and not timeslots. */}
                <ul className="mk-hold-days">
                  {DAYS.map(d => (
                    <li key={d.id}>
                      <span className="mk-hold-day">{d.label}</span>
                      <span className="mk-hold-bar" aria-hidden="true">
                        {TABLES.map(t => (
                          <span key={t} className="mk-hold-cell" data-held={held.includes(t)} />
                        ))}
                      </span>
                      <span className="mk-hold-free" data-none={free.length === 0}>
                        {free.length === 0 ? 'none free' : `${free.length} free`}
                      </span>
                    </li>
                  ))}
                </ul>

                <p className="mk-hold-note" aria-live="polite">
                  {!holding
                    ? 'Unpublished — every table is back in the diary.'
                    : held.length === TABLES.length
                      ? 'The whole floor is held for all three days.'
                      : held.length === 0
                        ? 'Published, holding nothing. Customers can book every table.'
                        : `${held.length} of ${TABLES.length} tables held, all three days.`}
                </p>
              </section>
            </div>

            <p className="mk-pair-foot">
              Only for venues running their bookings on BattlePlan. A repeating club night
              holds its tables as one rule rather than one entry per week, and a league holds
              nothing at all — its games are arranged between players over weeks.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
