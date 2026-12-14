/**
 * VenueDemo.tsx — "Viewing", and the two things that word can mean
 *
 * The /stores page's HERO example, for the headline "Every event you run, in
 * one place." The thing to click is the picker in the navbar, because "in one
 * place" is a claim about the picker: one login, every shop you run, and a
 * third view that is not a shop at all.
 *
 * WHY IT IS NOT EventsDemo, which is three sections down the same page and is
 * also a list of events at Burrow Games. They are the SAME SCREEN in the app
 * and they move along different axes on purpose:
 *
 *   - VenueDemo (here): WHICH VENUE. Two branches, plus Your Profile.
 *   - EventsDemo (below): WHICH PERIOD, at one venue — upcoming, past, drafts.
 *
 * Keep both. Collapsing them loses either the multi-venue claim the shop
 * reader cares about or the drafts-and-archive claim, and the family
 * resemblance is honest, because in the app it is one list with two controls.
 *
 * WHAT IT REPLICATES, from apps/battlepack/CLAUDE.md:
 *
 *   - The home screen has TWO VIEWS, picked in the navbar (`StoreSelector`
 *     with `emptyOption`): a store or club — every pack held there or hosted
 *     by it, read from `battlepacks` under RLS — and **Your Profile**, the
 *     packs YOU are tied to wherever they are held.
 *   - Your Profile comes from `my_battlepacks()`, which reads PAST RLS on
 *     purpose, because somebody merely going to an event cannot see its row.
 *     That is why the last two rows of that view are at a club this login does
 *     not admin: they could not be there otherwise.
 *   - **Each row in that view carries its reason as a second badge** —
 *     organising, event admin, going, waitlisted or saved — and the reason
 *     decides where the row opens: the editor for the first two, the public
 *     page for the rest.
 *   - The choice is kept in localStorage, so the app opens where you left it.
 *   - Somebody with no store or club has only Your Profile and no picker.
 *
 * TWO BRANCHES OF BURROW GAMES rather than a shop and a club. The picker is
 * the venues this login administers, and Burrow Games is the invented fixture
 * — putting Mini Myths in it would say a made-up organiser runs a real club.
 * Mini Myths appears only where it belongs: as somebody else's venue, holding
 * events this person is merely going to.
 *
 * What it leaves out: the badge a row carries in a venue view beyond its
 * status, "never chosen" opening on the first store, and the editor the rows
 * open into (which is the landing page's hero demo).
 *
 * Burrow Games and every event at it are invented. Mini Myths is a real club
 * and its two events here are invented too — so nothing in them is a price or
 * a promise it would have to honour.
 */

import { useState } from 'react';

type ViewId = 'ballarat' | 'bendigo' | 'me';

interface View {
  id: ViewId;
  /** What the picker shows. */
  label: string;
  /** The second line of the picker row. */
  sub: string;
}

const VIEWS: View[] = [
  { id: 'ballarat', label: 'Burrow Games, Ballarat', sub: 'Store' },
  { id: 'bendigo',  label: 'Burrow Games, Bendigo',  sub: 'Store' },
  /* `emptyOption` — the view that is not a venue at all. */
  { id: 'me',       label: 'Your Profile',           sub: 'Wherever they’re held' },
];

type Why = 'organising' | 'admin' | 'going' | 'waiting';

const WHY_LABEL: Record<Why, string> = {
  organising: 'Organising',
  admin:      'Event admin',
  going:      'Going',
  waiting:    'Waitlisted',
};

interface Row {
  name: string;
  game: string;
  when: string;
  /** A venue view shows the pack's status. */
  status?: 'published' | 'draft';
  /** Your Profile shows the REASON instead, and the venue it's held at. */
  why?: Why;
  where?: string;
}

const LISTS: Record<ViewId, Row[]> = {
  ballarat: [
    { name: 'The Burrow Autumn Open',     game: 'Warhammer 40,000', when: 'Saturday 17/10/26',    status: 'published' },
    { name: 'Learn to Play: Age of Sigmar', game: 'Age of Sigmar',  when: 'Saturday 24/10/26',    status: 'published' },
    { name: 'Kill Team Monthly',          game: 'Kill Team',        when: 'First Sunday, monthly', status: 'published' },
    { name: 'Winter Escalation League',   game: 'Warhammer 40,000', when: '14/01/27 – 25/03/27',  status: 'draft' },
  ],
  bendigo: [
    { name: 'Bendigo Doubles',  game: 'Warhammer 40,000', when: 'Saturday 07/11/26', status: 'published' },
    { name: 'Thursday Skirmish', game: 'Any game system', when: 'Every Thursday',    status: 'draft' },
  ],
  /*
   * Across both shops AND a club this login has nothing to do with — which is
   * the whole reason `my_battlepacks()` reads past RLS.
   */
  me: [
    { name: 'The Burrow Autumn Open', game: 'Warhammer 40,000', when: 'Saturday 17/10/26', why: 'organising', where: 'Burrow Games, Ballarat' },
    { name: 'Bendigo Doubles',        game: 'Warhammer 40,000', when: 'Saturday 07/11/26', why: 'admin',      where: 'Burrow Games, Bendigo' },
    { name: 'Thursday Night 40K',     game: 'Warhammer 40,000', when: 'Every Thursday',    why: 'going',      where: 'Mini Myths Clubhouse' },
    { name: 'Mythic Doubles',         game: 'Warhammer 40,000', when: 'Saturday 21/02/27', why: 'waiting',    where: 'Mini Myths Clubhouse' },
  ],
};

export function VenueDemo() {
  const [view, setView] = useState<ViewId>('ballarat');
  const [picking, setPicking] = useState(false);

  const current = VIEWS.find(v => v.id === view)!;
  const rows = LISTS[view];
  const drafts = rows.filter(r => r.status === 'draft').length;

  const choose = (id: ViewId) => { setView(id); setPicking(false); };

  /* mk-frame-live: no hover scale, because scaling live text resamples it.
     mk-frame-hero: this one sits above the fold and takes the wider glow. */
  return (
    <div className="mk-frame mk-frame-live mk-frame-hero">
      <div className="mk-frame-inner aspect-[16/9]">
        <div className="mk-demo mk-demo-venue" role="group" aria-label="Interactive demo of a venue's events">

          {/* The navbar, which is where the picker lives in the app. */}
          <div className="mk-venue-bar">
            <span className="mk-venue-brand">BattlePack</span>

            <div className="mk-venue-picker">
              <button
                type="button"
                className="mk-venue-pick"
                aria-expanded={picking}
                onClick={() => setPicking(p => !p)}
              >
                <span className="mk-venue-pick-label">Viewing</span>
                <span className="mk-venue-pick-value">{current.label}</span>
                <span className="mk-venue-pick-caret" aria-hidden="true">▾</span>
              </button>

              {picking && (
                <>
                  {/* Closes on a click anywhere else, which is the one thing a
                      hand-built dropdown always forgets. Escape too. */}
                  <button
                    type="button"
                    className="mk-venue-scrim"
                    aria-hidden="true"
                    tabIndex={-1}
                    onClick={() => setPicking(false)}
                  />
                  <div
                    className="mk-venue-menu"
                    role="listbox"
                    onKeyDown={e => { if (e.key === 'Escape') setPicking(false); }}
                  >
                    {VIEWS.map(v => (
                      <button
                        key={v.id}
                        type="button"
                        role="option"
                        aria-selected={view === v.id}
                        className="mk-venue-option"
                        onClick={() => choose(v.id)}
                      >
                        <span className="mk-venue-option-label">{v.label}</span>
                        <span className="mk-venue-option-sub">{v.sub}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="mk-demo-panel mk-venue">
            <div className="mk-venue-count">
              <span>
                <strong>{rows.length}</strong>{' '}
                {view === 'me' ? 'packs you’re on' : rows.length === 1 ? 'event' : 'events'}
              </span>
              {drafts > 0 && <span>{drafts} still a draft</span>}
              {view === 'me' && <span>Across three venues</span>}
            </div>

            <p className="mk-venue-note">
              {view === 'me'
                ? 'Every pack you’re named on or signed up to — including events at venues you don’t run.'
                : 'Every event held here or hosted by this shop. Any admin at the venue sees the same list.'}
            </p>

            {/* Its own list, not .mk-demo-list: that one fades its last row out
                to say "there is more below", and here there never is. */}
            <ul className="mk-venue-list">
              {rows.map(r => (
                <li key={`${r.name}-${r.when}`} className="mk-demo-row mk-venue-row">
                  <span className="mk-demo-row-text">
                    <span className="mk-demo-row-game">{r.name}</span>
                    <span className="mk-demo-row-venue">
                      {r.where ? `${r.game} · ${r.where}` : r.game}
                    </span>
                    <span className="mk-demo-row-when">{r.when}</span>
                  </span>

                  {/* A venue view shows the status; Your Profile shows WHY the
                      row is yours, which is what decides where it opens. */}
                  {r.status && (
                    <span className={`mk-events-badge is-${r.status}`}>
                      {r.status === 'draft' ? 'Draft' : 'Published'}
                    </span>
                  )}
                  {r.why && (
                    <span className="mk-venue-why" data-why={r.why}>
                      {WHY_LABEL[r.why]}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* One line for all three views, because the picker is what it is
              about and the picker is always on screen. An earlier version
              talked about running more than one shop, which read oddly over a
              view whose whole point is events at venues you don't run. */}
          <p className="mk-venue-foot">
            One login, every shop you run — and one view for the packs that are
            yours wherever they’re held. BattlePack opens where you left it.
          </p>
        </div>
      </div>
    </div>
  );
}
