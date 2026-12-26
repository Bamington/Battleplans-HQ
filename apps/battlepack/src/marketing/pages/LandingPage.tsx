/**
 * LandingPage.tsx — battlepack.app, for the people running the events
 *
 * The reader is a tournament organiser, a league runner, a club night host.
 * Not an attendee: an attendee never sees this page, because they arrive at
 * battlepack.app/<slug> from a link somebody sent them. That single fact
 * settles most of the copy — nothing here has to explain what a Battlepack is
 * to a player, and everything can be about the evening the organiser is about
 * to spend on a spreadsheet.
 *
 * REWRITTEN FOR 0.42. The first version of this page was written against
 * 0.11, when BattlePack was a document builder: write the event down, share a
 * link, email people when it moves. All of that is still true and is still the
 * first two sections — but the product now takes the sign-ups, holds a
 * waitlist, pairs the rounds and keeps the score, and a page that leads with
 * "write it down once" undersells it by about thirty versions. The shape of
 * the page follows the shape of running an event: write it, fill it, pair it,
 * score it.
 *
 * Every claim here is checked against apps/battlepack/CLAUDE.md. Do not add
 * one that isn't — a marketing page is the easiest place in the repo to say
 * something the app does not do, and the hardest place to notice.
 *
 * Surfaces alternate base / raised down the page so sections separate without
 * hard rules, and the only two accent moments are the hero and the closing CTA.
 *
 * SCREENSHOTS: there are none, and no placeholders either. Every frame on this
 * page is a live replica — the hero included since 2026-12-12. See this
 * directory's CLAUDE.md for which demo belongs to which section, and for what
 * a replica costs when the app gets restyled.
 */

import {
  MarketingLayout, Section, Hero, PillarGrid, FeatureDeepDive, Callout,
  TileGrid, ClosingCTA,
  Document, Users, Layers, Trophy, Clock, Repeat, Bell, Grid, Shield, Bolt,
  type Pillar, type Tile,
} from '@battleplans/marketing';
import { useSignedIn } from '@battleplans/ui';
import { BATTLEPACK_BRAND } from '../brand';
import { EditorDemo } from '../components/demos/EditorDemo';
import { PackDemo } from '../components/demos/PackDemo';
import { PairingsDemo } from '../components/demos/PairingsDemo';
import { RosterDemo } from '../components/demos/RosterDemo';
import { LeagueDemo } from '../components/demos/LeagueDemo';
import '../demos.css';

const PILLARS: Pillar[] = [
  {
    icon: Document,
    title: 'Write it down once',
    body: 'The schedule, the list rules, the prizes, the FAQ. In one place, in a form that asks you the right questions.',
  },
  {
    icon: Users,
    title: 'Take the sign-ups',
    body: 'Players put their name down on the page itself. Set a cap and the waitlist behind it looks after itself.',
  },
  {
    icon: Layers,
    title: 'Pair every round',
    body: 'Swiss, a round robin, or by hand. Nobody plays the same opponent twice, and the bye goes where it should.',
  },
  {
    icon: Trophy,
    title: 'Keep the score',
    body: 'Players report their own results, you confirm them, and the standings add themselves up.',
  },
];

const TILES: Tile[] = [
  { icon: Clock, title: 'Timetables that add up', body: 'Give a round a length and the times follow. Change one and the rest move.' },
  { icon: Repeat, title: 'Repeats', body: 'A monthly club night is one event with a rule, not twelve copies to keep in step.' },
  { icon: Grid, title: 'The event on a projector', body: 'Put the current round and the standings on the wall of the shop.' },
  { icon: Users, title: 'Walk-ins welcome', body: 'Somebody turns up without an account? Put them in the draw anyway.' },
  { icon: Bell, title: 'Nothing sends by surprise', body: 'Every path that emails your attendees asks first, and tells you how many people that is.' },
  { icon: Shield, title: 'Drafts are private', body: 'A pack has no address until you publish it. Work on it for a month if you like.' },
  { icon: Trophy, title: 'Factions and teams', body: 'Ask what army people are bringing, and put them on a side — or place them yourself.' },
  { icon: Bolt, title: 'Any game, or none', body: 'A game from the catalogue, one you add yourself, or an event that welcomes whatever people bring.' },
];

export default function LandingPage() {
  const signedIn = useSignedIn();
  return (
    <MarketingLayout
      brand={BATTLEPACK_BRAND}
      signedIn={signedIn}
      title="BattlePack — Write the event. Take the sign-ups. Pair every round."
      description="Run your tournament, league or club night from one page: the pack players read, the sign-ups, the waitlist, the pairings and the scores."
    >
      <Hero
        title={
          <>
            Write the event.<br />
            Take the sign-ups.<br />
            Pair every round.
          </>
        }
        longTitle
        lead="Your tournament, league or club night on one page — the details players read, the list of who's coming, the draw for each round and the standings as they change."
        primaryCta={{ to: '/stores#get-battlepack', label: 'Get it for your venue' }}
        secondaryCta={{ to: '/login', label: 'Sign in to BattlePack' }}
        /*
         * Not a pricing claim, because there isn't one to make yet. BattlePack
         * is switched on a venue at a time (see brand.ts), and the honest note
         * is the one that says so rather than one that implies self-serve.
         */
        note="Switched on venue by venue. Ask us about yours."
        /*
         * No proof strip. BattlePlan's hero carries its venue logos because a
         * player's first question is "is my shop on this?" — an organiser's
         * first question is "will this save me an evening", and a logo wall
         * doesn't answer it. It goes in when there are events worth naming.
         */
        /*
         * THE EDITOR, not the published pack.
         *
         * The headline promises three verbs and the editor is the one screen
         * all three happen in — and it is the only demo of it on the site,
         * which is why it is up here rather than in a section. The published
         * pack has its own demo one section down, so putting it here too would
         * have said the same thing twice before the reader had scrolled.
         */
        demo={<EditorDemo />}
      />

      <Section tone="raised">
        <PillarGrid
          eyebrow="For tournament organisers"
          title="Everything between “we should run one” and “well played.”"
          pillars={PILLARS}
        />
      </Section>

      <Section tone="base">
        <FeatureDeepDive
          eyebrow="The pack"
          title="Everything they’ll ask, answered."
          body="A pack is built from a catalogue of sections — Event Basics, Schedule, What you’ll need, Registration, Tickets, Prizes, Resources, FAQ. Each one is a form that asks you the specific questions it needs, not an empty box you have to think of everything for."
          bullets={[
            'Add only the sections your event actually has.',
            'Every section has its own form, with helper text written for it.',
            'The FAQ is the one you answer in the group chat every week. Write it once.',
            'Point at your club’s own pages for the house rules and the directions.',
          ]}
          imageSide="left"
          demo={<PackDemo />}
          wideFrame
          alt="A published Battlepack, with tabs for Event Format, Registration and FAQ."
          narrowImage
        />
      </Section>

      <Section tone="raised">
        <FeatureDeepDive
          eyebrow="Sign-ups"
          title="Find out who’s actually coming."
          body="Turn sign-ups on and the page grows an “I’m going” button. You get a roster you can count, and the people who said yes in the shop can go on it too — including the ones who turn up on the day without an account."
          bullets={[
            'A cap, and a waitlist behind it that moves up by itself when somebody drops.',
            'Raise the cap and it asks before promoting anyone — the places may be spoken for.',
            'Ask what faction people are bringing, and put them on a team.',
            'Somebody drops out? They’re flagged, not deleted, so the rounds they played still count.',
          ]}
          imageSide="right"
          demo={<RosterDemo />}
          wideFrame
          alt="An event's roster: who is going, who is waitlisted, and the faction each player is bringing."
          narrowImage
        >
          <Callout
            quote="Three on the waitlist. One just dropped."
            body="The waitlist promotes itself the moment a place opens, earliest sign-up first, and the person who moved down doesn’t bounce straight back. A reader only ever sees the number going — a roster is a list of real people’s movements, and it stays with the organiser."
          />
        </FeatureDeepDive>
      </Section>

      <Section tone="base">
        <FeatureDeepDive
          eyebrow="Rounds and results"
          title="The draw, the scores, the standings."
          body="Pair a round with Swiss, run a full round robin, or build the matches by hand. Players report their own results from the event page; nothing counts until you confirm it, and the standings add themselves up as you go."
          bullets={[
            'Swiss pairs within score groups and won’t give anyone the same opponent twice.',
            'The bye goes to the lowest-ranked player who hasn’t had one.',
            'What a win is worth is yours to set — majors and minors, or just wins and losses.',
            'Each game brings its own default scheme, so most events need no setting up at all.',
          ]}
          /* Full width above the copy, and a live demo rather than a mock:
             the claim is that the NEXT round depends on the last one, which a
             still picture cannot show. It lays the draw beside the table, so
             it needs the whole column. */
          layout="stacked"
          demo={<PairingsDemo />}
          alt="A round's pairings beside the standings: who plays whom, who has the bye, and the running total."
        />
      </Section>

      <Section tone="raised">
        <FeatureDeepDive
          eyebrow="Leagues"
          title="A league that dates itself."
          body="Give it a start date and a round length, and the rounds work out their own dates. Drop a painting week in between rounds two and three and everything after it moves — which is what makes “week three is the break week” a thing you can say at all."
          bullets={[
            'Rounds run end to end from the day the league starts.',
            'A break occupies the calendar, so the rounds after it shift.',
            'Rounds stay numbered among themselves — the one after the break is still Round 3.',
            'The end date follows from the last round. You never type it in.',
          ]}
          imageSide="left"
          demo={<LeagueDemo />}
          wideFrame
          alt="A league's schedule, with the round length and a painting week both adjustable."
          narrowImage
        />
      </Section>

      <Section tone="base">
        <TileGrid title="The rest of it." tiles={TILES} />
      </Section>

      <ClosingCTA
        title="Your next event deserves better than a pinned message."
        body="BattlePack is switched on for one venue at a time. Tell us about yours and we’ll get you set up."
        primaryCta={{ to: '/stores#get-battlepack', label: 'See it for stores & clubs' }}
        secondaryCta={{ to: '/login', label: 'Already have it? Sign in' }}
      />
    </MarketingLayout>
  );
}
