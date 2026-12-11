/**
 * RosterDemo.tsx — sign-ups, the cap, and the waitlist that moves itself
 *
 * The sign-ups section's clickable example. The claim beside it — "the waitlist
 * promotes itself the moment a place opens" — is a claim about what happens
 * NEXT, which a still picture cannot make. Drop somebody and the top of the
 * waitlist moves up in front of you.
 *
 * A CLUB NIGHT AT MINI MYTHS, not a tournament at Burrow Games. Two reasons:
 * a capped, repeating evening is the event where a waitlist actually bites,
 * and the landing page otherwise tells one story about one store. Mini Myths
 * is the club example across the site; Burrow Games is the store.
 *
 * WHAT IT REPLICATES, from apps/battlepack/CLAUDE.md:
 *
 *   - Going is what every count means. A waitlisted person's choices are kept
 *     and count for nothing.
 *   - `battlepack_join` past the cap inserts WAITLISTED rather than refusing.
 *   - The waitlist promotes itself from a delete trigger, earliest
 *     `waitlisted_at` first.
 *   - `added_by` is the only thing telling the two ways in apart, and the
 *     roster shows it: they said so themselves, or an organiser put them down.
 *   - The organiser's own add ignores the cap — capacity stops players, never
 *     the organiser. That is why "Add a walk-in" keeps working at 12 of 12.
 *   - A drop-out is a flag, not a delete.
 *
 * What it leaves out: teams, the raised-cap prompt (which asks before moving
 * anyone, because the places may be for somebody who has not signed up yet),
 * and `battlepack_set_waitlisted`. Factions are shown because the roster shows
 * them, but nothing here lets you change one.
 *
 * Every name is invented. The club is not.
 */

import { useState } from 'react';

interface Person {
  id: number;
  name: string;
  faction: string;
  /** Null means they put their own name down; a name means an organiser did. */
  addedBy: string | null;
  /** Going, waiting, or dropped out — which is a flag, not a delete. */
  state: 'going' | 'waiting' | 'dropped';
}

const CAP = 6;

/*
 * Six going and three waiting. Full on arrival, because a roster with room to
 * spare demonstrates nothing about a waitlist — and SHORT, because the whole
 * list has to fit the frame. At twelve the waitlist sat below the fold and the
 * one thing this demo exists to show was the one thing you couldn't see.
 */
const START: Person[] = [
  { id: 1,  name: 'Priya N.',  faction: 'Necrons',           addedBy: null,  state: 'going' },
  { id: 2,  name: 'Tom A.',    faction: 'Orks',              addedBy: null,  state: 'going' },
  { id: 3,  name: 'Ellie Z.',  faction: 'Aeldari',           addedBy: null,  state: 'going' },
  { id: 4,  name: 'Rob S.',    faction: 'Space Marines',     addedBy: null,  state: 'going' },
  { id: 5,  name: 'Hannah F.', faction: 'Tyranids',          addedBy: null,  state: 'going' },
  { id: 6,  name: 'Dev P.',    faction: 'T’au Empire',       addedBy: 'Sam', state: 'going' },
  { id: 7,  name: 'Sanjay R.', faction: 'Thousand Sons',     addedBy: null,  state: 'waiting' },
  { id: 8,  name: 'Erin D.',   faction: 'Leagues of Votann', addedBy: null,  state: 'waiting' },
  { id: 9,  name: 'Nat B.',    faction: 'Chaos Daemons',     addedBy: null,  state: 'waiting' },
];

/** Walk-ins, in order. Somebody who turns up without an account. */
const WALK_INS = [
  { name: 'Gareth H.', faction: 'Blood Angels' },
  { name: 'Yuki T.',   faction: 'Adepta Sororitas' },
  { name: 'Omar F.',   faction: 'Imperial Knights' },
];

export function RosterDemo() {
  const [people, setPeople] = useState<Person[]>(START);
  const [walkIns, setWalkIns] = useState(0);
  /** What just happened, so the promotion is narrated rather than only seen. */
  const [note, setNote] = useState<string | null>(null);

  const going = people.filter(p => p.state === 'going');
  const waiting = people.filter(p => p.state === 'waiting');
  const dropped = people.filter(p => p.state === 'dropped');

  /**
   * Somebody drops out.
   *
   * A flag, not a delete — the rounds they played still count. The place that
   * opens is filled from the top of the waitlist straight away, which is the
   * delete trigger's job in the app and the whole point of this demo.
   */
  const drop = (id: number) => {
    setPeople(prev => {
      const next = prev.map(p => (p.id === id ? { ...p, state: 'dropped' as const } : p));
      const nowGoing = next.filter(p => p.state === 'going').length;
      const first = next.find(p => p.state === 'waiting');
      if (nowGoing < CAP && first) {
        setNote(`${first.name} moved up from the waitlist.`);
        return next.map(p => (p.id === first.id ? { ...p, state: 'going' as const } : p));
      }
      setNote(null);
      return next;
    });
  };

  /* The organiser's own add ignores the cap. Capacity stops players, not you. */
  const addWalkIn = () => {
    const w = WALK_INS[walkIns % WALK_INS.length];
    setWalkIns(n => n + 1);
    setPeople(prev => [
      ...prev,
      { id: 100 + walkIns, name: w.name, faction: w.faction, addedBy: 'You', state: 'going' },
    ]);
    /*
     * Over the cap on purpose, and the note has to say so.
     *
     * "13 of 12 going" is correct — capacity stops players, never the
     * organiser — but on screen it reads as a broken counter unless the rule
     * is named. The number demonstrating itself is the whole value of being
     * able to click this.
     */
    const over = going.length >= CAP;
    setNote(
      over
        ? `${w.name} added by you — over the cap, because capacity stops players, not you.`
        : `${w.name} added by you — a walk-in needs no account.`
    );
  };

  const reset = () => { setPeople(START); setWalkIns(0); setNote(null); };

  /* mk-frame-live: no hover scale, because scaling live text resamples it. */
  return (
    <div className="mk-frame mk-frame-live">
      <div className="mk-frame-inner">
        <div className="mk-demo" role="group" aria-label="Interactive demo of an event's roster">
          <div className="mk-demo-panel mk-roster">
            <div className="mk-demo-head">
              <span className="mk-demo-head-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}
                     strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="9" cy="8" r="3.5" />
                  <path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 5.2a3.5 3.5 0 0 1 0 6.6M18.5 14.4A6.5 6.5 0 0 1 21.5 20" />
                </svg>
              </span>
              <h3 className="mk-demo-title">Thursday Night 40K</h3>
              <p className="mk-demo-sub">Mini Myths Clubhouse &middot; every Thursday</p>
            </div>

            <div className="mk-roster-count">
              <span className={going.length >= CAP ? 'mk-roster-full' : undefined}>
                <strong>{going.length}</strong> of {CAP} going
              </span>
              {waiting.length > 0 && <span>{waiting.length} waiting</span>}
              <button type="button" className="mk-roster-add" onClick={addWalkIn}>
                + Walk-in
              </button>
            </div>

            {/* Narrates what the click did. A promotion that only happens in the
                list is a promotion half the readers will miss. */}
            <p className="mk-roster-note" aria-live="polite">
              {note ?? 'Drop somebody and watch the waitlist move up.'}
            </p>

            <ul className="mk-roster-list">
              {[...going, ...waiting, ...dropped].map(p => (
                <li key={p.id} className="mk-roster-row" data-state={p.state}>
                  <span className="mk-roster-who">
                    <span className="mk-roster-name">{p.name}</span>
                    <span className="mk-roster-faction">{p.faction}</span>
                  </span>

                  <span className="mk-roster-right">
                    {p.state === 'waiting' && <span className="mk-roster-tag is-wait">Waitlist</span>}
                    {p.state === 'dropped' && <span className="mk-roster-tag is-out">Dropped</span>}
                    {/* `added_by` — the one thing telling the two ways in apart. */}
                    {p.state !== 'dropped' && p.addedBy && (
                      <span className="mk-roster-tag">Added by {p.addedBy}</span>
                    )}
                    {p.state !== 'dropped' && (
                      <button
                        type="button"
                        className="mk-roster-drop"
                        onClick={() => drop(p.id)}
                        aria-label={`Drop ${p.name}`}
                      >
                        Drop
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <button type="button" className="mk-demo-foot mk-roster-reset" onClick={reset}>
              Start again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
