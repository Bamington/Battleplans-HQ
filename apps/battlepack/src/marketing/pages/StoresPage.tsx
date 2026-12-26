/**
 * StoresPage.tsx — battlepack.app/stores, for stores and clubs
 *
 * Same components, same order, same accent as the organiser page. That's
 * deliberate: it's one product addressed to a different reader, and looking
 * identical is the point. The differences are the ones the reader forces — an
 * FAQ, because a shop deciding whether to ask for this has questions an
 * organiser doesn't, and a form instead of a button at the end, because getting
 * BattlePack is a conversation rather than a signup.
 *
 * The reader here runs the venue rather than the event. Their question is not
 * "will this save me an evening" — it's "what does this do for the shop", so
 * the page leads with the calendar, the page people land on, and the tables.
 *
 * REWRITTEN FOR 0.42 alongside the organiser page. The thing that changed most
 * for THIS reader is that a store or club now has a page of its own — a
 * profile at /@name with news and free-standing pages — and its events show on
 * it. The first version of this page predated all of that and sold a list of
 * events; this one sells the shopfront.
 *
 * THE ONE CLAIM TO BE CAREFUL WITH is the BattlePlan integration. It is real
 * (publishing a pack holds the venue's tables, and unpublishing releases them)
 * but it only applies to venues running their bookings on BattlePlan, and the
 * copy below says so rather than implying every shop gets it.
 */

import {
  MarketingLayout, Section, Hero, PillarGrid, FeatureDeepDive, TileGrid, FAQ,
  ClosingCTA, Store, Calendar, Users, Megaphone, Link, Shield, Bolt, Phone,
  Buildings, Mail, Document, Trophy,
  type Pillar, type Tile, type FAQItem,
} from '@battleplans/marketing';
import { useSignedIn } from '@battleplans/ui';
import { BATTLEPACK_BRAND } from '../brand';
import { StoreSignupForm } from '../components/StoreSignupForm';
import { VenueDemo } from '../components/demos/VenueDemo';
import { EventsDemo } from '../components/demos/EventsDemo';
import { ProfileDemo } from '../components/demos/ProfileDemo';
import { HoldTablesDemo } from '../components/demos/HoldTablesDemo';
import '../demos.css';

const PILLARS: Pillar[] = [
  {
    icon: Store,
    title: 'Your whole calendar, in one place',
    body: 'Every event the shop is running — drafts, published, finished — in one column instead of six group chats.',
  },
  {
    icon: Megaphone,
    title: 'A page people can land on',
    body: 'Your own address, with your events on it, your news, and whatever pages you want to write.',
  },
  {
    icon: Users,
    title: 'Anyone on the team can run it',
    body: 'Every admin at your venue can edit every pack. Nobody has to wait for the one person who wrote it.',
  },
  {
    icon: Calendar,
    title: 'It holds your tables',
    body: 'If you take bookings on BattlePlan, publishing an event closes the tables it needs. Unpublish and they come back.',
  },
];

const TILES: Tile[] = [
  { icon: Bolt, title: 'Nothing to install', body: 'It runs in a browser, on whatever you already have behind the counter.' },
  { icon: Phone, title: 'Works on a phone', body: 'Fix a time from the shop floor without going back to the office.' },
  { icon: Link, title: 'Links that keep working', body: 'An event’s address is permanent. A flyer printed in March still works in June.' },
  { icon: Shield, title: 'Drafts stay private', body: 'Neither a pack nor a page is public until somebody publishes it.' },
  { icon: Buildings, title: 'More than one venue', body: 'Run several shops and each one keeps its own events, from the same login.' },
  { icon: Mail, title: 'One account across the apps', body: 'The same login as BattlePlan and BattleBox. No second password for your staff.' },
  { icon: Trophy, title: 'The event on a projector', body: 'Put the current round and the standings on the wall while it runs.' },
  { icon: Document, title: 'Write it once, link it forever', body: 'House rules and directions live on your pages, and every event points at them.' },
];

const FAQS: FAQItem[] = [
  {
    question: 'How do we get BattlePack?',
    answer: 'Ask us. It’s switched on one venue at a time rather than being self-serve, so we turn it on for your shop and your admins have it the next time they sign in. The form at the bottom of this page is the whole process.',
  },
  {
    question: 'Do our players need an account?',
    answer: 'To read an event, no — a published event is a public page, and anyone with the link can read it and put it in their calendar. To put their name down they do, and it’s free. If somebody turns up on the day without one, you can add them yourself.',
  },
  {
    question: 'Do we have to use BattlePlan as well?',
    answer: 'No. BattlePack works on its own. If you do run your bookings on BattlePlan, the two join up — publishing an event holds the tables it needs and your events show to players booking with you — but nothing here depends on it.',
  },
  {
    question: 'What happens if we take an event down?',
    answer: 'The address stops resolving to the event and says the organiser withdrew it, rather than going to a dead end — and everyone who put it in their calendar is emailed. The address is never handed to a different event.',
  },
  {
    question: 'Who can edit our events?',
    answer: 'Every admin of your venue, on every pack at that venue. That’s deliberate: an event nobody can fix because its author is away is worse than one anybody can. Ownership follows the store, not the person.',
  },
  {
    question: 'Can we see who signed up?',
    answer: 'You can — the roster is yours, with who put their own name down and who you added. Readers only ever see the number going. An attendee list on a public page is a list of real people’s movements, and that isn’t ours to publish on your behalf.',
  },
];

export default function StoresPage() {
  const signedIn = useSignedIn();
  return (
    <MarketingLayout
      brand={BATTLEPACK_BRAND}
      signedIn={signedIn}
      title="BattlePack for stores & clubs — Every event you run, in one place."
      description="Give every tournament, league and club night its own page, run them from one screen, and give your shop an address people can land on."
    >
      <Hero
        title={<>Every event you run, in one place.</>}
        lead="Your tournaments, leagues and club nights on one screen, each with a page you can send to anybody — and a page of your own for people who want to know what's on."
        primaryCta={{ to: '/stores#get-battlepack', label: 'Ask about your venue' }}
        secondaryCta={{ to: '/', label: 'Benefits for organisers' }}
        note="Switched on venue by venue. It takes one conversation."
        /*
         * "In one place" is a claim about the PICKER, so the picker is the
         * thing to click: one login, every shop you run, and a third view that
         * is not a shop at all. The events list three sections down moves
         * along the other axis — which period, at one venue — and the two are
         * deliberately both here. See VenueDemo's header.
         */
        demo={<VenueDemo />}
      />

      <Section tone="raised">
        <PillarGrid
          eyebrow="Built for game stores and clubs"
          title="Run your events like you run your tables."
          pillars={PILLARS}
        />
      </Section>

      <Section tone="base">
        <FeatureDeepDive
          eyebrow="Your calendar"
          title="Open one screen and know what’s on."
          body="Every event at your venue in one column — what’s coming up, what’s still a draft, what’s been and gone. Start a new one in a minute, and hand it to whoever has time to finish it."
          bullets={[
            'Drafts and published events side by side, so nothing is forgotten in someone’s notes app.',
            'Filter to what’s coming up, or look back at what you ran last year.',
            'Every admin at the venue sees the same list and can pick anything up.',
            'Losing a staff member doesn’t lose you the events they wrote.',
          ]}
          imageSide="left"
          demo={<EventsDemo />}
          wideFrame
          alt="A venue's events, filtered to what is current and upcoming."
          narrowImage
        />
      </Section>

      <Section tone="raised">
        <FeatureDeepDive
          eyebrow="Your shopfront"
          title="An address of your own."
          body="Your shop gets a page people can land on — what's coming up, what you've just announced, and whatever else you want to write down. The house rules, the hobby standards, how to find the car park: write them once as pages and point every event at them."
          bullets={[
            'Your events, listed on your own page.',
            'News posts for the things worth announcing.',
            'Pages for the things that don’t change — rules, directions, standards.',
            'Draft, hidden or public, so you can write it before anybody reads it.',
          ]}
          imageSide="right"
          demo={<ProfileDemo />}
          wideFrame
          alt="A club's profile page: its upcoming events, its latest news, and the pages it has written."
          narrowImage
        />
      </Section>

      <Section tone="base">
        <FeatureDeepDive
          eyebrow="With BattlePlan"
          title="An event that takes its own tables out."
          body="If your bookings run on BattlePlan, publishing an event closes the tables it needs for the days it runs — so a customer can never book a table you’ve already given to a tournament. Unpublish it and they’re released again."
          bullets={[
            'Choose all your tables or just the ones the event actually uses.',
            'A monthly club night holds its tables as one repeating rule, not seventeen entries.',
            'Unpublishing releases them automatically — a closed tab can’t leave you blocked.',
            'Your upcoming events show to the players already booking with you.',
          ]}
          /* Full width above the copy, and a live demo: the claim is that
             unpublishing GIVES THE TABLES BACK, which only a switch can show.
             It lays the event's tables beside the diary they come out of, so
             it needs the whole column. */
          layout="stacked"
          demo={<HoldTablesDemo />}
          alt="Publishing an event, with the option to hold the venue's tables for the days it runs."
        />
      </Section>

      <Section tone="raised">
        <TileGrid title="What you don’t have to worry about." tiles={TILES} />
      </Section>

      <Section tone="base">
        <FAQ title="Questions we get asked." items={FAQS} />
      </Section>

      {/* Closes on a form rather than two buttons — it writes to venue_leads
          and emails us. See StoreSignupForm. */}
      <ClosingCTA
        id="get-battlepack"
        title="Tell us about your venue."
        body="We’ll switch BattlePack on for your shop and show your team around it. There’s nothing to install and nothing to sign."
      >
        <StoreSignupForm />
      </ClosingCTA>
    </MarketingLayout>
  );
}
