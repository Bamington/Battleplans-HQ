/**
 * HostLocationForm.tsx — the right panel for the Host & Location category.
 *
 * Split out of Event Basics so that "what is this event" and "whose is it,
 * and where" are two jobs in the left nav rather than one long form. Both
 * write to `core` columns through the same onChange, so nothing about the
 * storage changed — only where the organiser finds the fields.
 *
 * THE ADDRESS IS AN OVERRIDE, NOT THE VENUE'S. A venue's address belongs to
 * BattlePlan and to every other event held there; this field stands in for it
 * on THIS event's page only — "the back hall, enter via Smith St" — and for a
 * pack with no venue it is the only address there is. Blank means the venue's
 * own, which is why the venue's address is the placeholder.
 */

import { useEffect, useState } from 'react';
import { Callout, Input, PanelSection, SearchSelect } from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import { venueOptions } from '../../lib/pickerOptions';
import { listMyClubs } from '../../lib/packs';
import type { LocationOption } from '../../lib/packs';

const HostLocationForm = ({ pack, venues, onChange }: CategoryFormProps) => {
  /**
   * Has this event no organisation behind it — no venue, no club?
   *
   * Legal, and the third shape the create flow offers: an organiser-run event,
   * editable by the people NAMED on it rather than by a shop's admins. Both
   * fields may be cleared, because the trigger added in 20261130030000 names
   * the owner and whoever cleared them, so a pack can never end up editable by
   * nobody. Said out loud in the helper text, since the consequence — this
   * stops being the venue's event — is not obvious from emptying a picker.
   */
  const organiserRun = !pack.location_id && !pack.host_location_id;

  // The clubs this user could put their name on. Fetched here rather than
  // threaded through the registry, the same way the venue's hours are — only
  // this one form asks the question.
  const [clubs, setClubs] = useState<LocationOption[]>([]);
  useEffect(() => {
    let cancelled = false;
    listMyClubs().then(rows => { if (!cancelled) setClubs(rows); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const venue = venues.find(v => v.id === pack.location_id) ?? null;

  // Local copy so typing is not fighting a round trip on every keystroke;
  // committed on blur like every single-line field in the editor.
  const [address, setAddress] = useState(pack.address_override ?? '');
  useEffect(() => { setAddress(pack.address_override ?? ''); }, [pack.address_override]);

  const commitAddress = () => {
    const next = address.trim();
    if (next !== (pack.address_override ?? '')) onChange({ address_override: next || null });
  };

  return (
    <PanelSection title="Host & Location">
      {/* Only shown when there is a club to choose. Someone who runs no clubs
          would otherwise get a field whose only answer is None. Sits above
          Location because it answers the earlier question: whose event is this,
          before where it happens. */}
      {clubs.length > 0 && (
        <SearchSelect
          label="Host"
          placeholder="None"
          searchPlaceholder="Search clubs…"
          emptyLabel="No clubs match that."
          helperText="The club running this event. Its admins can edit the pack, and its name appears under the title."
          value={pack.host_location_id ?? ''}
          onChange={id => onChange({ host_location_id: id || null })}
          options={[{ value: '', label: 'None' }, ...venueOptions(clubs)]}
        />
      )}

      <SearchSelect
        label="Location"
        placeholder={pack.host_location_id ? 'No fixed venue' : 'Choose a location'}
        searchPlaceholder="Search venues…"
        emptyLabel="No venues match that."
        value={pack.location_id ?? ''}
        onChange={id => onChange({ location_id: id || null })}
        /* Same builder the New Event card uses, so the two pickers cannot
           drift apart on ordering or artwork. */
        options={[{ value: '', label: 'No fixed venue' }, ...venueOptions(venues)]}
        helperText={organiserRun
          ? 'No venue and no club: this event is yours, and only the people named in Event Admins can edit it.'
          : !pack.location_id
            ? 'This event has no venue — give it an address below if it has one place.'
            : undefined}
      />

      {/* The venue's own address is the placeholder, so an empty field reads
          as what the page will actually say rather than as a blank. */}
      <Input
        label="Address"
        placeholder={venue?.address ?? 'e.g. Jubilee Park, Smith Street, Werribee'}
        helperText={venue
          ? "Leave blank to use the venue's address. Fill it in to say something more exact — a hall, an entrance, a car park."
          : 'Where it happens. Shown in Key Info and in the calendar entry.'}
        value={address}
        onChange={e => setAddress(e.target.value)}
        onBlur={commitAddress}
      />

      {organiserRun && (
        <Callout>
          Nobody's shop and nobody's club. You can name other people who may
          edit it under Event Admins.
        </Callout>
      )}
    </PanelSection>
  );
};

export default HostLocationForm;
