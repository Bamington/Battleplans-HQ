/**
 * RegistrationForm.tsx — the right panel for the Registration category.
 *
 * Registration used to be a plain section: a blurb and a link out. It is now
 * the place the organiser says HOW people get in, which is a column on the
 * pack rather than section content — the public page reads it to decide
 * whether to show the "I'm going" button at all.
 *
 *   link        the old shape. Prose, and usually a link to wherever sign-ups
 *               happen. Nothing is collected here.
 *   battlepack  sign-ups taken on the event page. The roster lives in this
 *               form, with the faction picker, because who is coming is part
 *               of registration and not of publishing. (Teams are assigned
 *               in the Teams category, since 0.39.0.)
 *
 * There is no "none" tile: a pack that takes no registration has no
 * Registration category, and removing the category sets the mode back to
 * none (see removeCategory in PackEditor). A category that is visible with no
 * mode — added through Add Category — asks for one and counts as incomplete
 * until it has one.
 *
 * SWITCHING MODES ASKS FIRST once a mode is set. Each direction changes what
 * the event page offers and hides something the organiser has typed or
 * collected — the link, or the roster — and the tile they pressed shows none
 * of that. The first choice, on a category with no mode yet, goes straight in.
 *
 * WHAT IT COSTS is asked under sign-ups taken here: free, paid through the
 * store or club running it, or paid on a page of the organiser's own. The last
 * of those is always on offer; the middle one only where payments have been
 * switched on. None of it is drawn until the editor knows which (`payment`).
 */

import { useEffect, useState } from 'react';
import {
  Button, ButtonPair, Callout, Checkbox, Input, Modal, PanelSection, PickerTile, RichTextEditor, Select, friendlyError,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import { CATEGORY_BY_KEY } from '../../registry/categories';
import { saveCategoryContent } from '../../lib/packs';
import type { Pack, RegistrationMode } from '../../lib/packs';
import {
  CURRENCIES, connectPayments, parsePaymentUrl, parsePrice,
} from '../../lib/payments';
import type { PaymentMode, PaymentSetup } from '../../lib/payments';
import { useDebouncedSave } from '../../hooks/useDebouncedSave';
import RosterPanel from '../RosterPanel';
import type { RosterOps, RosterPaymentOps } from '../RosterPanel';
import type { SaveSection } from './SectionForm';

const MODES: { id: Exclude<RegistrationMode, 'none'>; title: string; description: string }[] = [
  { id: 'link',       title: 'Link out',      description: 'Sign-ups happen somewhere else. Say where.' },
  { id: 'battlepack', title: 'On BattlePack', description: 'People say they are going on the event page.' },
];

/** What a switch does, said before it is made. */
const SWITCH_COPY: Record<Exclude<RegistrationMode, 'none'>, { title: string; body: string; confirm: string }> = {
  battlepack: {
    title:   'Take sign-ups on BattlePack?',
    body:    'Readers get an I\u2019m going button on the event page and under Key Info, and the people who press it appear in Who is coming below. The link you entered is kept but no longer shown.',
    confirm: 'Take sign-ups here',
  },
  link: {
    title:   'Send people to a link instead?',
    body:    'The I\u2019m going button comes off the event page and readers are sent to your link. Anyone already on the roster is kept, but hidden until you switch back, and nobody new can sign up here.',
    confirm: 'Link out',
  },
};

interface SectionValue {
  body: string;
  url: string;
}

/** Leaving a paid mode, said before it happens. Nobody already going is touched. */
const PAYMENT_SWITCH_COPY: Record<PaymentMode, { title: string; body: string; confirm: string }> = {
  free: {
    title:   'Make this event free?',
    body:    'Nobody new is asked to pay. Everyone going keeps their place, and anyone who has already paid stays marked as paid until you refund them.',
    confirm: 'Make it free',
  },
  native: {
    title:   'Take payment on BattlePack?',
    body:    'People pay by card before they get a place, and your payment link is no longer shown. Everyone already going keeps their place and shows as Not paid until they pay. Paid events have no waitlist.',
    confirm: 'Take payment here',
  },
  link: {
    title:   'Use your own payment page?',
    body:    'People get their place when they sign up and are then sent to your page to pay. BattlePack can\u2019t see those payments, so you mark who has paid. Anyone who already paid here stays marked as paid.',
    confirm: 'Use my own page',
  },
};

/** Send the organiser to Stripe, and where to bring them back to. Injectable for the gallery. */
export type ConnectPayments = (locationId: string, returnPath: string) => Promise<{ url?: string; ready?: boolean }>;

/**
 * What it costs and who takes the money.
 *
 * Every field commits on blur, and an unusable one says so and keeps what was
 * typed, rather than putting the old value back over it.
 */
const EntryFee = ({ pack, setup, onChange, reload, connect }: {
  pack: Pack;
  setup: PaymentSetup;
  onChange: (patch: Record<string, unknown>) => void;
  reload: () => Promise<void>;
  connect: ConnectPayments;
}) => {
  const mode = pack.payment_mode ?? 'free';
  const seller = setup.seller_name ?? 'the host';

  const priceOf = (p: Pack) => (p.entry_price_cents == null ? '' : (p.entry_price_cents / 100).toFixed(2).replace(/\.00$/, ''));
  const [price, setPrice] = useState(priceOf(pack));
  useEffect(() => { setPrice(priceOf(pack)); }, [pack.entry_price_cents]); // eslint-disable-line react-hooks/exhaustive-deps
  const [url, setUrl] = useState(pack.payment_url ?? '');
  useEffect(() => { setUrl(pack.payment_url ?? ''); }, [pack.payment_url]);
  const [pending, setPending] = useState<PaymentMode | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  // A connected account takes one currency, so it is not the organiser's to choose.
  const currency = mode === 'native' ? setup.currency : pack.entry_currency ?? setup.currency ?? 'aud';
  const badPrice = parsePrice(price) === 'invalid';
  const badUrl   = parsePaymentUrl(url) === 'invalid';

  const commitPrice = () => {
    const cents = parsePrice(price);
    if (cents === 'invalid' || (cents === (pack.entry_price_cents ?? null) && currency === pack.entry_currency)) return;
    onChange({ entry_price_cents: cents, entry_currency: currency });
  };
  const commitUrl = () => {
    const next = parsePaymentUrl(url);
    if (next === 'invalid' || next === (pack.payment_url ?? null)) return;
    onChange({ payment_url: next });
  };

  const switchTo = (next: PaymentMode) => {
    setPending(null);
    // A price in the club's currency or none: 40 NZD must not become 40 AUD unasked.
    const recount = next === 'native' && pack.entry_price_cents != null && setup.currency !== pack.entry_currency;
    onChange({ payment_mode: next, ...(recount ? { entry_price_cents: null, entry_currency: setup.currency } : {}) });
  };
  const pick = (next: PaymentMode) => {
    if (next === mode) return;
    if (mode === 'free') switchTo(next); else setPending(next);
  };

  const startConnect = async () => {
    if (!setup.seller_id) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const { url: to } = await connect(setup.seller_id, `/app/${pack.id}/edit`);
      if (to) { window.location.assign(to); return; }
      await reload();
    } catch (e) {
      setConnectError(friendlyError(e, 'Couldn\u2019t reach Stripe. Please try again in a moment.'));
    }
    setConnecting(false);
  };

  const TILES: { id: PaymentMode; title: string; description: string }[] = [
    { id: 'free', title: 'Free', description: 'Nothing to pay.' },
    ...(setup.enabled || mode === 'native'
      ? [{ id: 'native' as const, title: `Pay ${seller}`, description: 'They pay by card to sign up, straight into the club\u2019s or store\u2019s own account.' }]
      : []),
    { id: 'link', title: 'Separate payment link', description: 'They sign up here, then pay on a page of your own.' },
  ];

  const priceField = (
    <Input
      id="pack-entry-price"
      label={mode === 'link' ? 'Price (optional)' : 'Price'}
      inputMode="decimal"
      placeholder="e.g. 40"
      rightElement={<span className="font-body text-sm text-gray-400">{currency?.toUpperCase()}</span>}
      state={badPrice ? 'error' : 'default'}
      helperText={badPrice ? 'Enter an amount between 1 and 2,000, like 40 or 40.50.'
        : mode === 'link' ? 'Shown on the event page.'
        : 'Changing it only affects people who haven\u2019t paid yet.'}
      value={price}
      onChange={e => setPrice(e.target.value)}
      onBlur={commitPrice}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
  const switching = pending ? PAYMENT_SWITCH_COPY[pending] : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="block font-body text-sm font-medium text-white">What it costs</span>
        <div role="radiogroup" aria-label="What it costs" className="flex flex-col gap-1.5">
          {TILES.map(t => (
            <PickerTile key={t.id} align="start" title={t.title} description={t.description}
              selected={mode === t.id} onSelect={() => pick(t.id)} />
          ))}
        </div>
      </div>

      {mode === 'native' && (!setup.enabled ? (
        <Callout flavour="warning">
          Payments have been switched off for {seller}, so nobody new can sign up. Use a separate payment link, or make the event free.
        </Callout>
      ) : !setup.ready ? (
        <Callout flavour="warning" leadingIcon={false}>
          {setup.can_connect ? (
            <div className="flex flex-col items-start gap-2">
              <span>
                {setup.connected
                  ? `Stripe still needs a few details before ${seller} can take payments.`
                  : `Connect ${seller} to Stripe to take payments. You\u2019ll need its bank and business details.`}
              </span>
              <Button size="sm" disabled={connecting} onClick={() => void startConnect()}>
                {connecting ? 'Opening Stripe\u2026' : setup.connected ? 'Finish on Stripe' : 'Connect payments'}
              </Button>
            </div>
          ) : `${seller} isn\u2019t set up to take payments yet. Ask one of its admins to connect payments, here or in Payments on its profile.`}
        </Callout>
      ) : null)}
      {connectError && <Callout flavour="bad" onDismiss={() => setConnectError(null)}>{connectError}</Callout>}

      {/* The account decides the currency, so there is no price to type before it exists. */}
      {mode === 'native' && setup.currency && priceField}
      {mode === 'native' && setup.currency && pack.entry_price_cents != null && pack.entry_currency !== setup.currency && (
        <Callout flavour="warning">
          {seller} takes payments in {setup.currency.toUpperCase()}. Enter the price again in that currency.
        </Callout>
      )}

      {mode === 'link' && (
        <>
          <Input
            id="pack-payment-url"
            label="Payment link"
            type="url"
            inputMode="url"
            placeholder="https://\u2026"
            state={badUrl ? 'error' : 'default'}
            helperText={badUrl ? 'That isn\u2019t a web address we can send people to. It needs to start with https://'
              : 'Where people go to pay. You mark who has paid in the list below.'}
            value={url}
            onChange={e => setUrl(e.target.value)}
            onBlur={commitUrl}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
          {priceField}
          <Select
            label="Currency"
            value={currency ?? 'aud'}
            onChange={e => onChange({ entry_currency: e.target.value })}
            options={CURRENCIES.map(c => ({ value: c, label: c.toUpperCase() }))}
          />
        </>
      )}

      <Modal open={switching != null} onClose={() => setPending(null)} className="max-w-sm">
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-xl text-white">{switching?.title}</h2>
          <p className="font-body text-sm text-gray-300">{switching?.body}</p>
          <ButtonPair>
            <Button onClick={() => pending && switchTo(pending)}>{switching?.confirm ?? 'Switch'}</Button>
            <Button variant="outline" color="secondary" onClick={() => setPending(null)}>Keep it as it is</Button>
          </ButtonPair>
        </div>
      </Modal>
    </div>
  );
};

const RegistrationForm = ({
  pack, rows, teams, factions, played, payment, onChange, reload,
  save: saveFn = saveCategoryContent,
  rosterOps, paymentOps, connect = connectPayments,
}: CategoryFormProps & {
  save?: SaveSection;
  rosterOps?: RosterOps;
  paymentOps?: RosterPaymentOps;
  connect?: ConnectPayments;
}) => {
  const definition = CATEGORY_BY_KEY['registration'];
  const content = rows['registration']?.content as { body?: string; url?: string } | null | undefined;
  const stored: SectionValue = { body: content?.body ?? '', url: content?.url ?? '' };

  const mode = pack.registration_mode;
  const paidHere = pack.payment_mode === 'native';

  /** The mode a tile asked for, waiting on the dialog. */
  const [pendingMode, setPendingMode] = useState<Exclude<RegistrationMode, 'none'> | null>(null);
  const pick = (next: Exclude<RegistrationMode, 'none'>) => {
    if (next === mode) return;
    // No mode yet: nothing on the page or in the pack changes shape, so
    // there is nothing to warn about.
    if (mode === 'none') { onChange({ registration_mode: next }); return; }
    setPendingMode(next);
  };
  const confirmSwitch = () => {
    const next = pendingMode;
    setPendingMode(null);
    if (next) onChange({ registration_mode: next });
  };

  // The cap, held locally while it is typed and committed on blur like every
  // single-line field in the editor. Blank is no limit.
  const [capText, setCapText] = useState(pack.player_cap != null ? String(pack.player_cap) : '');
  useEffect(() => { setCapText(pack.player_cap != null ? String(pack.player_cap) : ''); }, [pack.player_cap]);
  const commitCap = () => {
    const n = parseInt(capText, 10);
    const next = Number.isFinite(n) && n > 0 ? n : null;
    if (next !== pack.player_cap) onChange({ player_cap: next });
    else setCapText(next != null ? String(next) : '');
  };

  const { value, setValue, state } = useDebouncedSave<SectionValue>(stored, async next => {
    // A section is empty only when BOTH fields are — otherwise a link with no
    // blurb yet would be thrown away the moment it was typed.
    const payload = next.body.trim() || next.url.trim()
      ? { body: next.body, url: next.url.trim() || undefined }
      : null;
    await saveFn(pack.id, 'registration', payload);
    await reload();
  });

  const switching = pendingMode ? SWITCH_COPY[pendingMode] : null;

  return (
    <div className="flex flex-col gap-4">
      <PanelSection
        title="Registration"
        action={state === 'saving' ? 'Saving…' : state === 'error' ? 'Not saved' : ''}
      >
        {definition?.formHint && (
          <p className="font-body text-xs text-gray-400">{definition.formHint}</p>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="block font-body text-sm font-medium text-white">How people sign up</span>
          {/* Stacked: two tiles side by side in a narrow panel truncated both
              titles, and a list reads as the choice it is. */}
          <div role="radiogroup" aria-label="How people sign up" className="flex flex-col gap-1.5">
            {MODES.map(m => (
              <PickerTile
                key={m.id}
                align="start"
                title={m.title}
                description={m.description}
                selected={mode === m.id}
                onSelect={() => pick(m.id)}
              />
            ))}
          </div>
          {mode === 'none' && (
            <Callout flavour="warning">
              Choose one before publishing. If nobody needs to register, remove
              this category from the list instead.
            </Callout>
          )}
        </div>

        {/* The blurb is wanted either way: a link needs saying what it is, and
            sign-ups taken here still want "by Friday" or "bring your list". */}
        <div className="flex flex-col gap-1.5">
          <span className="block font-body text-sm font-medium text-white">Signup Instructions (optional)</span>
          <RichTextEditor
            value={value.body}
            onChange={body => setValue({ ...value, body })}
            placeholder={mode === 'battlepack'
              ? 'e.g. Sign up by Friday so we can sort the tables.'
              : definition?.placeholder ?? 'Write this section…'}
          />
        </div>

        {/* The link is its own field rather than something to remember to
            paste into the prose, so the document can render it as a proper
            preview. Only when sign-ups are elsewhere: a link under "sign up
            on this page" would be pointing away from the button. */}
        {mode === 'link' && (
          <Input
            label="Link"
            type="url"
            inputMode="url"
            placeholder="https://…"
            helperText="Where people register. Shown under this section as a link."
            value={value.url}
            onChange={e => setValue({ ...value, url: e.target.value })}
          />
        )}

        {mode === 'battlepack' && payment && (
          <EntryFee pack={pack} setup={payment} onChange={onChange} reload={reload} connect={connect} />
        )}

        {mode === 'battlepack' && (
          <>
            {/* The cap. A number, not a switch and a number: an empty field
                is the plainest way to say "no limit", and most events have
                none. What happens past it is the switch beneath — the
                organiser is never refused either way, see RosterPanel. */}
            <Input
              label="Max Participants"
              type="number"
              inputMode="numeric"
              min={1}
              placeholder="No limit"
              helperText={paidHere
                ? 'How many can be going. Blank for no limit. Paid events have no waitlist: once the places are taken, the event is full.'
                : 'How many can be going. Blank for no limit. Add places later and you are asked about anyone waiting.'}
              value={capText}
              onChange={e => setCapText(e.target.value)}
              onBlur={commitCap}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            />
            {/* Only meaningful with a cap: an uncapped event is never full,
                so there is nothing to wait for. */}
            {pack.player_cap != null && !paidHere && (
              <Checkbox
                label="Allow a waitlist"
                helperText={pack.waitlist_open
                  ? 'Once the places are taken, readers join a waitlist and move up automatically when someone drops out.'
                  : 'Once the places are taken, the event page says Full and nobody else can sign up. You can still add people yourself.'}
                checked={pack.waitlist_open}
                onChange={e => onChange({ waitlist_open: e.target.checked })}
              />
            )}
            <p className="font-body text-xs text-gray-500">
              Readers get {paidHere ? 'a ' : 'an '}
              <strong className="text-gray-300">{paidHere ? 'Pay to join' : "I'm going"}</strong> button
              under Key Info and in this section — the document shows it as they will see it.
              {factions.length > 0 ? ' They are asked what they are bringing.' : ''}
              {pack.team_mode === 'player' ? ' They pick a side.' : ''}
            </p>
          </>
        )}
      </PanelSection>

      {/* Who is coming, only when sign-ups come here. A link-out event keeps
          its list wherever it registers people; showing an empty roster under
          it would invite double entry. */}
      {mode === 'battlepack' && (
        <RosterPanel
          pack={pack}
          teams={teams}
          factions={factions}
          rosterOps={rosterOps}
          paymentOps={paymentOps}
          played={played}
          /* Placing somebody changes a team's headcount, which the document
             shows — so the roster tells the editor and the editor re-reads. */
          onRosterChanged={() => { void reload(); }}
        />
      )}

      {/* The stop before a switch. Says what the page will offer and what is
          put away, so the tile is never a surprise to the readers. */}
      <Modal open={switching != null} onClose={() => setPendingMode(null)} className="max-w-sm">
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-xl text-white">{switching?.title}</h2>
          <p className="font-body text-sm text-gray-300">{switching?.body}</p>
          <ButtonPair>
            <Button onClick={confirmSwitch}>{switching?.confirm ?? 'Switch'}</Button>
            <Button variant="outline" color="secondary" onClick={() => setPendingMode(null)}>
              Keep it as it is
            </Button>
          </ButtonPair>
        </div>
      </Modal>
    </div>
  );
};

export default RegistrationForm;
