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
 */

import { useEffect, useState } from 'react';
import {
  Button, ButtonPair, Callout, Checkbox, Input, Modal, PanelSection, PickerTile, RichTextEditor,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import { CATEGORY_BY_KEY } from '../../registry/categories';
import { saveCategoryContent } from '../../lib/packs';
import type { RegistrationMode } from '../../lib/packs';
import { useDebouncedSave } from '../../hooks/useDebouncedSave';
import RosterPanel from '../RosterPanel';
import type { RosterOps } from '../RosterPanel';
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

const RegistrationForm = ({
  pack, rows, teams, factions, played, onChange, reload,
  save: saveFn = saveCategoryContent,
  rosterOps,
}: CategoryFormProps & { save?: SaveSection; rosterOps?: RosterOps }) => {
  const definition = CATEGORY_BY_KEY['registration'];
  const content = rows['registration']?.content as { body?: string; url?: string } | null | undefined;
  const stored: SectionValue = { body: content?.body ?? '', url: content?.url ?? '' };

  const mode = pack.registration_mode;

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
              helperText="How many can be going. Blank for no limit. Add places later and you are asked about anyone waiting."
              value={capText}
              onChange={e => setCapText(e.target.value)}
              onBlur={commitCap}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            />
            {/* Only meaningful with a cap: an uncapped event is never full,
                so there is nothing to wait for. */}
            {pack.player_cap != null && (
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
              Readers get an <strong className="text-gray-300">I'm going</strong> button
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
