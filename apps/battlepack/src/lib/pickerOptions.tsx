/**
 * pickerOptions.tsx — game and venue options for <SearchSelect>.
 *
 * Both pickers follow the pattern BattlePlan's booking form established: the
 * handful you actually use first, a divider, then everything else A–Z, each row
 * carrying its artwork. Building the lists here rather than in each caller means
 * the New Event card and the Event Basics panel cannot drift apart.
 *
 * Artwork comes from the shared GAME_ICONS map (keyed by slug, auto-discovered
 * from packages/ui/src/assets/games) rather than `games.icon`, which is empty
 * for most of the catalogue. The database column is the fallback, not the
 * source.
 */

import { GAME_ICONS, StoreIcon, Widget2 } from '@battleplans/ui';
import type { SearchSelectOption } from '@battleplans/ui';
import type { Faction, GameOption, LocationOption } from './packs';

/** Square artwork chip, so rows line up whether or not a game has an icon. */
const IconChip = ({ src, fallback }: { src?: string | null; fallback: React.ReactNode }) => (
  <span className="size-6 rounded overflow-hidden bg-neutral-700 flex items-center justify-center shrink-0">
    {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : fallback}
  </span>
);

/**
 * Order a list so recently-used entries lead, then everything else by name,
 * and mark the first non-recent row so SearchSelect draws the divider there.
 */
function recentFirst<T extends { id: string; name: string }>(
  all: T[],
  recentIds: string[],
  toOption: (item: T) => Omit<SearchSelectOption, 'separatorBefore'>,
): SearchSelectOption[] {
  const recent = recentIds
    .map(id => all.find(item => item.id === id))
    .filter((item): item is T => Boolean(item));

  const recentIdSet = new Set(recent.map(item => item.id));
  const rest = all
    .filter(item => !recentIdSet.has(item.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  return [...recent, ...rest].map((item, i) => ({
    ...toOption(item),
    // The divider sits on the first row after the recent block, and only when
    // there is a recent block to separate.
    separatorBefore: recent.length > 0 && i === recent.length,
  }));
}

/**
 * The value a game-agnostic pack carries in the picker.
 *
 * A row rather than an empty field: "no game" is a thing an organiser CHOOSES —
 * a narrative campaign that welcomes any ruleset, a club night that plays
 * whatever people bring — and a blank required field says "you forgot" instead.
 * Empty string, not null, because that is what <SearchSelect> round-trips.
 */
export const ANY_GAME = '';

export function gameOptions(games: GameOption[], recentIds: string[] = []): SearchSelectOption[] {
  return recentFirst(games, recentIds, g => ({
    value: g.id,
    label: g.name,
    icon: (
      <IconChip
        src={GAME_ICONS[g.slug] ?? g.icon}
        fallback={<Widget2 className="w-3.5 h-3.5 text-neutral-400" />}
      />
    ),
  }));
}

/**
 * The same list with "Any game system" at the top.
 *
 * Above the recents, not buried at the bottom of 116 games: an organiser who
 * wants it is looking for it, and an organiser who does not reads one extra row
 * before the game they came for.
 */
export function gameOptionsWithAny(games: GameOption[], recentIds: string[] = []): SearchSelectOption[] {
  return [
    {
      value: ANY_GAME,
      label: 'Any game system',
      icon: <IconChip fallback={<Widget2 className="w-3.5 h-3.5 text-neutral-400" />} />,
    },
    ...gameOptions(games, recentIds),
  ];
}

/**
 * Venues, with the venue's OWN icon.
 *
 * Every row used to get the same map pin, so a list of shops was a column of
 * identical markers — the one place artwork actually helps you pick. `StoreIcon`
 * is the chip BattlePlan's venue switcher uses, and it already handles the three
 * cases a location can be in: an uploaded image, a plain emoji, or nothing at
 * all, which falls back to the initial. Reusing it means the two apps show a
 * venue the same way rather than agreeing by coincidence.
 */
export function venueOptions(venues: LocationOption[], recentIds: string[] = []): SearchSelectOption[] {
  return recentFirst(venues, recentIds, v => ({
    value: v.id,
    label: v.name,
    icon: <StoreIcon location={{ id: v.id, name: v.name, icon: v.icon ?? '' }} />,
  }));
}

/**
 * A game's factions, A–Z, for the sign-up picker.
 *
 * The same searchable list a game or a venue gets, because twenty-eight
 * armies in a plain <select> is a scroll, not a choice. A faction with
 * artwork shows it in the same square chip a game does; one without shows
 * none rather than a placeholder, since today none has any — see Faction.icon.
 */
export function factionOptions(factions: Faction[]): SearchSelectOption[] {
  return [...factions]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(f => ({
      value: f.id,
      label: f.name,
      ...(f.icon ? { icon: <IconChip src={f.icon} fallback={null} /> } : {}),
    }));
}
