/**
 * ProfileDemo.tsx — a club's own address, and what sits on it
 *
 * The "Your shopfront" section's clickable example. A profile is a set of
 * pages sharing one navigation, so the thing to show is the navigation: click
 * between Home, a page the club wrote, and its news.
 *
 * MINI MYTHS, because this is the club example across the site and a shopfront
 * is exactly where the club/store distinction shows. Burrow Games is the store
 * — it has the event list two sections up and the table diary one section down.
 *
 * WHAT IT REPLICATES, from the root CLAUDE.md's "location content" rules:
 *
 *   - A profile and its pages share ONE navigation (`LocationProfileNav`):
 *     Home, then every PUBLIC page, in `sort_order`.
 *   - News and pages are the same thing underneath, told apart by `kind`.
 *     A post is DATED and lists newest first; a page is ORDERED and shows no
 *     date. That is why the news rows carry dates here and the pages don't.
 *   - A page is Draft, Hidden or Public; Hidden is published and not listed,
 *     so it is reachable by link and absent from this navigation. The Hidden
 *     row in the admin strip is there to make that visible, since it is the
 *     state people get wrong.
 *   - Addresses are `/@name`, `/@name/news` and `/@name/<slug>` — and the "@"
 *     is optional when typing, never when linking, so the address bar here
 *     shows the canonical form.
 *
 * What it leaves out: the table of contents a page under headings grows, the
 * identity bar's scroll behaviour, Where We Play, and the admin's editor. The
 * events are the club's own, invented; the club is real, so nothing here puts
 * a price or a promise in its mouth.
 */

import { useState } from 'react';

interface Page {
  /** The slug, which is also the tab's identity. 'home' and 'news' are built in. */
  id: string;
  label: string;
  /** Public pages are listed; hidden ones are reachable but not in the nav. */
  listed: boolean;
}

const PAGES: Page[] = [
  { id: 'home',             label: 'Home',             listed: true },
  { id: 'hobby-standards',  label: 'Hobby Standards',  listed: true },
  { id: 'finding-us',       label: 'Finding Us',       listed: true },
  { id: 'news',             label: 'News',             listed: true },
  { id: 'committee',        label: 'Committee Notes',  listed: false },
];

const EVENTS = [
  { name: 'Thursday Night 40K', when: 'Every Thursday · 6:30 PM', tag: 'Casual' },
  { name: 'Winter Escalation League', when: '14/01/27 – 25/03/27', tag: 'Casual' },
  { name: 'Mythic Doubles', when: 'Saturday 21/02/27', tag: 'Competitive' },
];

const NEWS = [
  { title: 'Escalation league sign-ups are open', date: '08/12/26' },
  { title: 'New terrain for the back tables', date: '27/11/26' },
  { title: 'Thursday nights move to 6:30', date: '14/11/26' },
];

const BODY: Record<string, { heading: string; lines: string[] }> = {
  'hobby-standards': {
    heading: 'Hobby Standards',
    lines: [
      'Three colours and a based model for league and tournament play. Club nights are come-as-you-are — an undercoated army has never stopped anybody getting a game here.',
      'Proxies are fine if the model is clearly the right size on the right base, and you tell your opponent before deployment.',
      'If you are working towards the standard and want a hand, say so. Somebody will have a spare evening and a wet palette.',
    ],
  },
  'finding-us': {
    heading: 'Finding Us',
    lines: [
      'We play upstairs. The door beside the bakery is the right one, and it looks closed even when it is not.',
      'Street parking is free after six. The car park behind the row is not ours, and they do tow.',
      'Buses stop two minutes away. Ring the bell if the door is locked — somebody will come down.',
    ],
  },
};

export function ProfileDemo() {
  const [tab, setTab] = useState('home');
  const listed = PAGES.filter(p => p.listed);

  /* mk-frame-live: no hover scale, because scaling live text resamples it. */
  return (
    <div className="mk-frame mk-frame-live">
      <div className="mk-frame-inner aspect-[9/14]">
        <div className="mk-demo" role="group" aria-label="Interactive demo of a club's profile page">
          <div className="mk-demo-panel mk-profile">
            {/* The address bar. The "@" is the canonical form — a bare name
                redirects to it, which is why it is never what we link. */}
            <div className="mk-profile-url" aria-hidden="true">
              battlepack.app/@mini-myths{tab === 'home' ? '' : `/${tab === 'news' ? 'news' : tab}`}
            </div>

            <div className="mk-profile-card">
              <span className="mk-profile-avatar" aria-hidden="true">MM</span>
              <span className="mk-profile-id">
                <span className="mk-profile-name">Mini Myths Clubhouse</span>
                <span className="mk-profile-kind">Club</span>
              </span>
            </div>

            {/* One navigation for the profile and all its public pages. */}
            <nav className="mk-profile-nav" aria-label="Profile">
              {listed.map(p => (
                <button
                  key={p.id}
                  type="button"
                  className="mk-profile-tab"
                  aria-pressed={tab === p.id}
                  onClick={() => setTab(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </nav>

            <div className="mk-demo-list mk-profile-body">
              {tab === 'home' && (
                <>
                  <h4 className="mk-profile-label">What&rsquo;s on</h4>
                  <ul className="mk-profile-rows">
                    {EVENTS.map(e => (
                      <li key={e.name}>
                        <span className="mk-profile-row-main">
                          <span className="mk-profile-row-title">{e.name}</span>
                          <span className="mk-profile-row-sub">{e.when}</span>
                        </span>
                        <span className="mk-profile-pill">{e.tag}</span>
                      </li>
                    ))}
                  </ul>

                  <h4 className="mk-profile-label mk-profile-label-gap">Latest</h4>
                  <ul className="mk-profile-rows">
                    {NEWS.slice(0, 2).map(n => (
                      <li key={n.title}>
                        <span className="mk-profile-row-main">
                          <span className="mk-profile-row-title">{n.title}</span>
                          <span className="mk-profile-row-sub">{n.date}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {tab === 'news' && (
                <>
                  <h4 className="mk-profile-label">News</h4>
                  {/* Dated, newest first — that is what makes a post a post. */}
                  <ul className="mk-profile-rows">
                    {NEWS.map(n => (
                      <li key={n.title}>
                        <span className="mk-profile-row-main">
                          <span className="mk-profile-row-title">{n.title}</span>
                          <span className="mk-profile-row-sub">{n.date}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {BODY[tab] && (
                <article className="mk-profile-article">
                  <h4 className="mk-profile-heading">{BODY[tab].heading}</h4>
                  {BODY[tab].lines.map(line => (
                    <p key={line.slice(0, 24)} className="mk-profile-text">{line}</p>
                  ))}
                </article>
              )}
            </div>

            {/* What the club's admins see, and the one state people get wrong:
                Hidden is published and NOT listed — reachable by link, absent
                from the navigation above. */}
            <div className="mk-profile-admin" aria-hidden="true">
              <span className="mk-profile-admin-label">Your pages</span>
              {PAGES.filter(p => p.id !== 'home' && p.id !== 'news').map(p => (
                <span key={p.id} className="mk-profile-state" data-listed={p.listed}>
                  {p.label} · {p.listed ? 'Public' : 'Hidden'}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
