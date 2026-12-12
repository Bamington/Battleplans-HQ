/**
 * EditorDemo.tsx — the three-column editor, which is where the evening goes
 *
 * The landing page's HERO example. Everything else on this site shows what a
 * Battlepack looks like once it exists; this shows the screen the organiser
 * actually sits in front of, and it is the only demo of it. That is the whole
 * reason it belongs in the hero rather than in a section: the headline promises
 * three verbs — write it, fill it, pair it — and this is the one screen all
 * three happen in.
 *
 * THE PAYOFF IS THE MIDDLE COLUMN. Pick a category on the left and the form on
 * the right changes, which is ordinary; what is worth a click is that the
 * middle column moves too, because the editor's document and the public page
 * are THE SAME DOCUMENT. In the app that is literally one file —
 * `components/packBody.tsx`, shared between the editor's centre column and
 * PublicPack — so "a category that looks one way to the organiser and another
 * to an attendee" is a bug that file prevents. A demo where the two are drawn
 * separately would be quietly lying about the thing it is selling, which is
 * why clicking a SECTION selects its category too: in the app
 * `DocumentSection` takes an `onSelect` the editor passes and the public page
 * does not, and the document is a door back into the form.
 *
 * BURROW GAMES, because this is the store example across the site and a
 * five-round 2000 point Saturday is the event the editor has the most to say
 * about. Mini Myths gets the club night, two sections down.
 *
 * WHAT IT REPLICATES, from apps/battlepack/CLAUDE.md:
 *
 *   - The editor is `/app/<packId>/edit` and it is three columns: the category
 *     nav, the pack as a document, and a form per category.
 *   - A pack is built from a CATALOGUE of sections, and you add only the ones
 *     your event has. Each one is a form that asks its own questions.
 *   - **Host & Location has no document section of its own.** Key Info is its
 *     read-back, so both renderers skip the key and point Key Info's tap at
 *     it. Selecting it here highlights the Key Info card, not a section —
 *     which looks like a bug until you know it is the rule.
 *   - Publish and Who can edit are PSEUDO-ROWS (`PUBLISH_KEY`, `ADMINS_KEY`),
 *     not registry categories. They sit below a divider for that reason, and
 *     they have no document section either.
 *   - Resources can point at the host's or the venue's own published pages, by
 *     reference rather than by copy, and the row shows the page's own title
 *     and "From <club>".
 *   - A half-answered category is what the publish check catches, so the FAQ
 *     is deliberately incomplete and the nav says so.
 *   - **Below lg, selecting is navigating** (`panelsAreDrawers()`): picking a
 *     category closes the list and opens its form, because a category and its
 *     form are one thing and leaving the list up costs a second tap. This demo
 *     does the same, and drops the document column entirely — three columns of
 *     live text at phone width is the grey mush the mock was replaced to avoid.
 *
 * What it leaves out: the registry's completeness rules, adding and removing
 * categories, the dependent Pairings category (which exists exactly while
 * Scoring is in Matches mode), and every actual input. The form fields are
 * display-only on purpose — a text box on a marketing page invites typing, and
 * then the document would have to update or be caught not updating.
 *
 * The event, the prices and the people are invented. The shop is too.
 */

import { useEffect, useRef, useState } from 'react';

interface Field {
  label: string;
  value: string;
  /** Shown under the value, as the real forms' helper text is. */
  hint?: string;
}

interface Category {
  id: string;
  label: string;
  /**
   * The document element this category writes: a section id, or 'keyinfo' for
   * Host & Location, which has no section of its own. Null for a pseudo-row,
   * which writes nothing a reader sees.
   */
  target: string | null;
  /** False puts "Needs answers" in the nav — the publish check's job. */
  done: boolean;
  fields: Field[];
  /** The form's own footnote, where a rule is worth stating outright. */
  note?: string;
}

/* The registry's order, then a divider, then the two pseudo-rows. */
const CATEGORIES: Category[] = [
  {
    id: 'basics',
    label: 'Event Basics',
    target: 'about',
    done: true,
    fields: [
      { label: 'Event name',  value: 'The Burrow Autumn Open' },
      { label: 'Game',        value: 'Warhammer 40,000', hint: 'Fixed once the pack exists.' },
      { label: 'Event type',  value: 'One day' },
      { label: 'Event style', value: 'Competitive' },
      { label: 'Date',        value: 'Saturday 17/10/26' },
      { label: 'Format',      value: '2000 pts · 5 rounds' },
    ],
  },
  {
    id: 'host',
    label: 'Host & Location',
    target: 'keyinfo',
    done: true,
    fields: [
      { label: 'Run by',   value: 'Burrow Games', hint: 'Every admin and organiser at the shop can edit this pack.' },
      { label: 'Venue',    value: 'Burrow Games, Ballarat' },
      { label: 'Address',  value: '', hint: 'Blank uses the venue’s own address.' },
    ],
    note: 'This one has no section of its own — Key Info is where people read it.',
  },
  {
    id: 'rounds',
    label: 'Event Rounds',
    target: 'schedule',
    done: true,
    fields: [
      { label: 'Rounds',       value: '5' },
      { label: 'Round length', value: '1 h 45' },
      { label: 'First round',  value: '9:30 AM' },
      { label: 'Lunch',        value: 'After round 2 · 45 min' },
    ],
    note: 'Give a round a length and the times follow. Move one and the rest move.',
  },
  {
    id: 'registration',
    label: 'Registration',
    target: 'registration',
    done: true,
    fields: [
      { label: 'Sign-ups',         value: 'Taken on BattlePack' },
      { label: 'Max participants', value: '32' },
      { label: 'Allow a waitlist', value: 'On' },
      { label: 'Ticket',           value: '£20, paid in store' },
    ],
  },
  {
    id: 'need',
    label: 'What you’ll need',
    target: 'need',
    done: true,
    fields: [
      { label: '1', value: 'A 2000 point army list, three printed copies' },
      { label: '2', value: 'Dice, tape measure and something to score with' },
      { label: '3', value: 'Your own objective markers' },
    ],
    note: 'Each line keeps its text and its link apart, so the whole phrase can be the link.',
  },
  {
    id: 'prizes',
    label: 'Prizes',
    target: 'prizes',
    done: true,
    fields: [
      { label: 'Best General', value: 'Store credit, £60' },
      { label: 'Best Painted', value: 'Store credit, £40' },
      { label: 'Best Sport',   value: 'Voted by the field' },
    ],
  },
  {
    id: 'resources',
    label: 'Resources',
    target: 'resources',
    done: true,
    fields: [
      { label: 'Linked page', value: 'Hobby Standards', hint: 'From Burrow Games' },
      { label: 'Linked page', value: 'Finding Us',      hint: 'From Burrow Games' },
    ],
    note: 'Pointed at the shop’s own pages, not copied into the pack. Rewrite the page and every event follows.',
  },
  {
    id: 'faq',
    label: 'FAQ',
    target: 'faq',
    done: false,
    fields: [
      { label: 'Question', value: 'Is there parking?' },
      { label: 'Answer',   value: 'Free on the street after 9 on a Saturday, and the lane behind the shop is ours.' },
      { label: 'Question', value: '', hint: 'The one you answer in the group chat every week.' },
    ],
  },
  {
    id: 'admins',
    label: 'Who can edit',
    target: null,
    done: true,
    fields: [
      { label: 'Sam (you)', value: 'Organiser' },
      { label: 'Priya N.',  value: 'Event admin' },
    ],
    note: 'Additive — naming somebody here takes nothing away from the shop’s own admins.',
  },
  {
    id: 'publish',
    label: 'Publish',
    target: null,
    done: true,
    fields: [
      { label: 'Address', value: 'battlepack.app/burrow-autumn-open', hint: 'Set on the first publish, and permanent.' },
      { label: 'Status',  value: 'Published' },
    ],
    note: 'A draft has no address at all. Work on it for a month if you like.',
  },
];

/** Where the divider goes: the pseudo-rows are not registry categories. */
const PSEUDO_FROM = 'admins';

/** The Key Info card, in the order the real card puts its rows. */
const KEY_INFO: [string, string][] = [
  ['Game',   'Warhammer 40,000'],
  ['When',   'Saturday 17/10/26'],
  ['Time',   '9:30 AM – 6:00 PM'],
  ['Where',  'Burrow Games, Ballarat'],
  ['Format', '2000 pts · 5 rounds'],
];

type Block =
  | { kind: 'text';  lines: string[] }
  | { kind: 'list';  items: string[] }
  | { kind: 'pairs'; pairs: [string, string][] }
  | { kind: 'links'; items: [string, string][] };

interface DocSection {
  id: string;
  heading: string;
  block: Block;
}

/* The document, as a reader gets it. Same order as the nav, minus the two
   categories that write nothing and the one that writes Key Info. */
const DOCUMENT: DocSection[] = [
  {
    id: 'about',
    heading: 'About',
    block: {
      kind: 'text',
      lines: [
        'A one-day 2000 point event over five rounds, run to the current Chapter Approved missions. Relaxed pace, a proper lunch break, and a prize for the best painted army that has nothing to do with how many games you won.',
      ],
    },
  },
  {
    id: 'schedule',
    heading: 'Schedule',
    block: {
      kind: 'pairs',
      pairs: [
        ['9:00 AM',  'Doors and registration'],
        ['9:30 AM',  'Round 1'],
        ['11:20 AM', 'Round 2'],
        ['1:05 PM',  'Lunch'],
        ['1:50 PM',  'Round 3'],
        ['3:40 PM',  'Round 4'],
        ['5:25 PM',  'Round 5'],
      ],
    },
  },
  {
    id: 'registration',
    heading: 'Registration',
    block: {
      kind: 'text',
      lines: [
        '£20 on the door or over the counter in the week before. Thirty-two places, and a waitlist behind them that looks after itself.',
      ],
    },
  },
  {
    id: 'need',
    heading: 'What you’ll need to play',
    block: {
      kind: 'list',
      items: [
        'A 2000 point army list, three printed copies',
        'Dice, tape measure and something to score with',
        'Your own objective markers',
      ],
    },
  },
  {
    id: 'prizes',
    heading: 'Prizes',
    block: {
      kind: 'pairs',
      pairs: [
        ['Best General', 'Store credit, £60'],
        ['Best Painted', 'Store credit, £40'],
        ['Best Sport',   'Voted by the field'],
      ],
    },
  },
  {
    id: 'resources',
    heading: 'Resources',
    block: {
      kind: 'links',
      items: [
        ['Hobby Standards', 'From Burrow Games'],
        ['Finding Us',      'From Burrow Games'],
      ],
    },
  },
  {
    id: 'faq',
    heading: 'FAQ',
    block: {
      kind: 'pairs',
      pairs: [['Is there parking?', 'Free on the street after 9 on a Saturday.']],
    },
  },
];

export function EditorDemo() {
  const [openId, setOpenId] = useState('basics');
  /** Below lg there is one column at a time, exactly as the app does it. */
  const [onForm, setOnForm] = useState(false);

  const open = CATEGORIES.find(c => c.id === openId)!;
  const doc = useRef<HTMLDivElement>(null);
  /*
   * Not on the first render.
   *
   * Event Basics writes the About section, so scrolling to it on mount put the
   * banner, the event's name and the Key Info card above the fold of the
   * column — the three most recognisable things in the frame, hidden before
   * anybody had clicked anything. The document opens at the top, like a
   * document.
   */
  const mounted = useRef(false);

  /*
   * Scroll the DOCUMENT COLUMN to the selected section.
   *
   * Its own scrollTop, never scrollIntoView: that walks up the ancestors and
   * would drag the marketing page about under a reader who only clicked a
   * category. The scroller is position: relative, so offsetTop is already
   * measured from it.
   */
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const el = doc.current;
    if (!el || !open.target) return;
    const target = el.querySelector<HTMLElement>(`[data-doc='${open.target}']`);
    if (!target) return;
    el.scrollTop = Math.max(0, target.offsetTop - 10);
  }, [open.target]);

  const select = (id: string) => { setOpenId(id); setOnForm(true); };

  /* mk-frame-live: no hover scale, because scaling live text resamples it.
     mk-frame-hero: this one sits above the fold and takes the wider glow. */
  return (
    <div className="mk-frame mk-frame-live mk-frame-hero">
      <div className="mk-frame-inner aspect-[16/10]">
        <div className="mk-demo mk-demo-editor" role="group" aria-label="Interactive demo of the Battlepack editor">
          <div className="mk-editor" data-on-form={onForm}>

            {/* ── Left: the category nav ─────────────────────────────────── */}
            <div className="mk-editor-col mk-editor-nav-col">
              <p className="mk-editor-col-label">The Burrow Autumn Open</p>
              <nav className="mk-editor-nav" aria-label="Pack categories">
                {CATEGORIES.map(c => (
                  <div key={c.id} className="mk-editor-nav-item">
                    {c.id === PSEUDO_FROM && <span className="mk-editor-nav-rule" aria-hidden="true" />}
                    <button
                      type="button"
                      className="mk-editor-nav-btn"
                      aria-pressed={openId === c.id}
                      onClick={() => select(c.id)}
                    >
                      <span className="mk-editor-nav-name">{c.label}</span>
                      {/* The publish check's view of this category. */}
                      {c.done
                        ? <span className="mk-editor-tick" aria-label="Complete">✓</span>
                        : <span className="mk-editor-todo">Needs answers</span>}
                    </button>
                  </div>
                ))}
              </nav>
            </div>

            {/* ── Middle: the pack as a reader gets it ───────────────────── */}
            <div className="mk-editor-col mk-editor-doc-col">
              <p className="mk-editor-col-label">What your players read</p>

              <div className="mk-editor-doc" ref={doc}>
                <div className="mk-editor-banner">
                  <span className="mk-editor-banner-name">Burrow Games</span>
                </div>
                <h3 className="mk-editor-doc-title">The Burrow Autumn Open</h3>
                <p className="mk-editor-doc-host">Warhammer 40,000 · Competitive</p>

                {/*
                  Key Info is Host & Location's read-back, and the only part of
                  the document that belongs to a category with no section.
                */}
                <div
                  className="mk-editor-keyinfo"
                  data-doc="keyinfo"
                  data-lit={open.target === 'keyinfo'}
                >
                  <dl className="mk-editor-rows">
                    {KEY_INFO.map(([k, v]) => (
                      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                    ))}
                  </dl>
                </div>

                {DOCUMENT.map(s => (
                  /*
                   * A button, because in the app the document is a door back
                   * into the form: DocumentSection takes an onSelect the
                   * editor passes and the public page does not.
                   */
                  <button
                    key={s.id}
                    type="button"
                    className="mk-editor-section"
                    data-doc={s.id}
                    data-lit={open.target === s.id}
                    onClick={() => select(CATEGORIES.find(c => c.target === s.id)!.id)}
                  >
                    <span className="mk-editor-heading">{s.heading}</span>

                    {s.block.kind === 'text' && s.block.lines.map(l => (
                      <span key={l.slice(0, 24)} className="mk-editor-text">{l}</span>
                    ))}

                    {s.block.kind === 'list' && (
                      <span className="mk-editor-checklist">
                        {s.block.items.map(i => <span key={i}>{i}</span>)}
                      </span>
                    )}

                    {s.block.kind === 'pairs' && (
                      <span className="mk-editor-pairs">
                        {s.block.pairs.map(([k, v]) => (
                          <span key={k}><span>{k}</span><span>{v}</span></span>
                        ))}
                      </span>
                    )}

                    {/* A linked page shows the PAGE's own title, read live, and
                        whose it is. Unpublish it and it drops off the event. */}
                    {s.block.kind === 'links' && (
                      <span className="mk-editor-links">
                        {s.block.items.map(([title, from]) => (
                          <span key={title}>
                            <span className="mk-editor-link-title">{title}</span>
                            <span className="mk-editor-link-from">{from}</span>
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Right: the selected category's form ────────────────────── */}
            <div className="mk-editor-col mk-editor-form-col">
              {/* Below lg this is the way back to the list. Above lg both
                  columns are on screen and there is nothing to go back to. */}
              <button
                type="button"
                className="mk-editor-back"
                onClick={() => setOnForm(false)}
              >
                ← All categories
              </button>
              <p className="mk-editor-col-label mk-editor-col-label-lg">{open.label}</p>

              <div className="mk-editor-form">
                <h3 className="mk-editor-form-title">{open.label}</h3>
                {open.fields.map((f, i) => (
                  <div key={`${f.label}-${i}`} className="mk-editor-field">
                    <span className="mk-editor-field-label">{f.label}</span>
                    {f.value
                      ? <span className="mk-editor-field-value">{f.value}</span>
                      : <span className="mk-editor-field-empty">Not answered yet</span>}
                    {f.hint && <span className="mk-editor-field-hint">{f.hint}</span>}
                  </div>
                ))}
                {open.note && <p className="mk-editor-form-note">{open.note}</p>}
              </div>
            </div>
          </div>

          {/*
            Two lines, because the demo is two different things at the two
            widths. Above lg it says what the middle column IS, since the whole
            point of clicking is wasted if it reads as a preview pane. Below lg
            that column is gone, so naming it would be describing something
            that is not on screen — and what IS being demonstrated down there
            is the app's own rule that selecting navigates.
          */}
          <p className="mk-editor-foot">
            <span className="mk-editor-foot-wide">
              Pick a category, or a section of the document. The editor and the
              published page render from the same code, so the middle column is
              not a preview — it is the page.
            </span>
            <span className="mk-editor-foot-narrow">
              Pick a category and its form opens. BattlePack does exactly this
              on a phone, because a category and its form are one thing.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
