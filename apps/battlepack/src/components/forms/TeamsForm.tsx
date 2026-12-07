/**
 * TeamsForm.tsx — the right panel for the Teams category.
 *
 * An event's SIDES: "Blue Team", "Forces of Good". They belong to this pack and
 * mean nothing outside it, which is what makes them different from a FACTION —
 * "Space Marines" is a fact about the game, lives on the game, and is asked for
 * at sign-up whenever the game has a list, with nothing to configure here.
 *
 * Four things are decided in this form, and they are written to three places:
 *
 *   HOW people get onto a team   → battlepacks.team_mode, through `onChange`
 *   WHICH teams there are        → rows in battlepack_teams, through `ops`
 *   WHO is on each team          → battlepack_participants.team_id, through
 *                                  `ops.place` (0.39.0 — it used to be a
 *                                  picker on each roster row in Registration)
 *   whether choices are LOCKED,
 *   whether members are PUBLIC   → two more pack columns, through `onChange`
 *
 * The teams are rows rather than jsonb because a participant points at one by
 * id, and because scoring will total by that id. Renaming a team must not
 * orphan the people on it, which a name-keyed list would do.
 *
 * Placing people happens ON THE TEAM: each card lists who is on it as a
 * badge with an ×, and an Assign player dropdown of everyone going who is not.
 * The roster in Registration keeps the one picker that is about the player
 * rather than the event — their faction.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Badge, Button, Callout, Checkbox, EditableListItem, Input, PanelSection, PickerTile, Select, AddCircle,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import type { Choice, Participant, Team, TeamMode } from '../../lib/packs';
import {
  addTeam, deleteTeam, listParticipants, playerLabel, reorderTeams, setParticipantChoice, updateTeam,
} from '../../lib/packs';
import { friendlyError } from '@battleplans/ui';

/** The writes this form makes, and the roster it reads, injectable so the gallery can drive it from memory. */
export interface TeamOps {
  add:     (packId: string, name: string, sortOrder: number) => Promise<void>;
  update:  (id: string, patch: Partial<Pick<Team, 'name' | 'capacity' | 'sort_order'>>) => Promise<void>;
  remove:  (id: string) => Promise<void>;
  reorder: (teams: Team[]) => Promise<void>;
  /** Who is coming, for the Assign player dropdown and the badges. */
  roster:  (packId: string) => Promise<Participant[]>;
  /** Put somebody on a team (or take them off: team_id null). The organiser's override — ignores the lock and the cap. */
  place:   (packId: string, userId: string, choice: Choice) => Promise<void>;
}

const LIVE_OPS: TeamOps = {
  add: addTeam, update: updateTeam, remove: deleteTeam, reorder: reorderTeams,
  roster: listParticipants, place: setParticipantChoice,
};

const MODES: { id: TeamMode; title: string; description: string }[] = [
  { id: 'none',      title: 'No teams',        description: 'Everyone plays for themselves.' },
  { id: 'player',    title: 'Players choose',  description: 'Pick a side when you sign up.' },
  { id: 'organiser', title: 'Organiser sorts', description: 'You place people once they have signed up.' },
];

export default function TeamsForm({
  pack, teams, factions, onChange, reload, ops = LIVE_OPS,
}: CategoryFormProps & { ops?: TeamOps }) {
  const [newName, setNewName] = useState('');
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [roster,  setRoster]  = useState<Participant[]>([]);

  // Best-effort: a form with teams but no names to assign is a lesser
  // screen, not a broken one.
  const loadRoster = useCallback(
    () => ops.roster(pack.id).then(setRoster).catch(() => {}),
    [ops, pack.id],
  );
  useEffect(() => { void loadRoster(); }, [loadRoster]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await loadRoster();
      await reload();
    } catch (e) {
      setError(friendlyError(e, 'Could not save the teams.'));
    } finally {
      setBusy(false);
    }
  }

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    return run(async () => {
      await ops.add(pack.id, name, teams.length);
      setNewName('');
    });
  };

  const move = (index: number, delta: -1 | 1) => {
    const next = [...teams];
    const [row] = next.splice(index, 1);
    next.splice(index + delta, 0, row);
    return run(() => ops.reorder(next));
  };

  /**
   * Put somebody on this team, or take them off it. The faction is carried
   * across untouched — `place` sets both at once, and this form has no
   * opinion about what anyone is bringing.
   */
  const place = (who: Participant, teamId: string | null) =>
    run(() => ops.place(pack.id, who.user_id, { faction_id: who.faction_id, team_id: teamId }));

  /** Only people who are going can be on a side; the waitlist and the dropped hold no place. */
  const going = roster.filter(p => !p.waitlisted && !p.dropped_at);

  const hasTeams = pack.team_mode !== 'none';

  return (
    <div className="flex flex-col gap-5">
      <PanelSection title="How teams work" />
      <div role="radiogroup" aria-label="How teams work" className="flex flex-col gap-1.5">
        {MODES.map(m => (
          <PickerTile
            key={m.id}
            align="start"
            title={m.title}
            description={m.description}
            selected={pack.team_mode === m.id}
            onSelect={() => onChange({ team_mode: m.id })}
          />
        ))}
      </div>

      {hasTeams && (
        <>
          <PanelSection
            title="Teams"
            action={teams.length > 0 ? `${teams.length}` : undefined}
          />
          <div className="flex flex-col gap-2">
            {teams.map((t, i) => (
              <TeamRow
                key={t.id}
                team={t}
                index={i}
                count={teams.length}
                disabled={busy}
                members={going.filter(p => p.team_id === t.id)}
                candidates={going.filter(p => p.team_id !== t.id)}
                onMove={delta => void move(i, delta)}
                onRemove={() => void run(() => ops.remove(t.id))}
                onSave={patch => void run(() => ops.update(t.id, patch))}
                onAssign={who => void place(who, t.id)}
                onUnassign={who => void place(who, null)}
              />
            ))}

            <div className="flex items-end gap-1.5">
              <div className="flex-1 min-w-0">
                <Input
                  id="pack-new-team"
                  label={teams.length > 0 ? 'Add another team' : 'Add a team'}
                  placeholder={teams.length === 0 ? 'e.g. Forces of Good' : 'e.g. Forces of Evil'}
                  value={newName}
                  disabled={busy}
                  onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
                />
              </div>
              <Button size="sm" disabled={busy || !newName.trim()} onClick={() => void add()}>
                <AddCircle className="w-4 h-4" /> Add
              </Button>
            </div>

            {teams.length < 2 && (
              <p className="font-body text-xs text-gray-500">
                An event needs at least two sides before it can be published with teams.
              </p>
            )}
          </div>

          <PanelSection title="Choices" />
          <div className="flex flex-col gap-3">
            {/* The lock freezes BOTH of a player's own choices — see
                battlepack_join / battlepack_set_choice — so the sentence
                names both when the game has factions to pick from. */}
            <Checkbox
              label="Lock choices"
              helperText={`Players can no longer pick or change their team${factions.length > 0 ? ' or faction' : ''} themselves. You still can — assign players above${factions.length > 0 ? ', and set factions from Who is coming in Registration' : ''}.`}
              checked={pack.signup_locked}
              onChange={e => onChange({ signup_locked: e.target.checked })}
            />
            <Checkbox
              label="Show who is on each team"
              helperText="Readers of the event page see the names on each team, not just how many. Off, they see the numbers."
              checked={pack.teams_public}
              onChange={e => onChange({ teams_public: e.target.checked })}
            />
          </div>

          {pack.team_mode === 'organiser' && teams.length > 0 && going.some(p => p.team_id == null) && (
            <Callout>
              {going.filter(p => p.team_id == null).length === 1
                ? '1 person who is going is on no side yet. Assign them to a team above.'
                : `${going.filter(p => p.team_id == null).length} people who are going are on no side yet. Assign them to a team above.`}
            </Callout>
          )}
        </>
      )}

      {error && <Callout flavour="bad" onDismiss={() => setError(null)}>{error}</Callout>}
    </div>
  );
}

// ── One team ─────────────────────────────────────────────────────────────────

/**
 * A team's name and capacity, saved on blur, and who is on it. Local drafts
 * for the text rather than optimistic writes, because a name is typed one
 * letter at a time and a round trip per letter would be the wrong unit of
 * work; assignments write at once, since a pick is a pick.
 */
function TeamRow({ team, index, count, disabled, members, candidates, onMove, onRemove, onSave, onAssign, onUnassign }: {
  team: Team;
  index: number;
  count: number;
  disabled: boolean;
  /** Going, and on this team. */
  members: Participant[];
  /** Going, and not on this team — on another, or on none. */
  candidates: Participant[];
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onSave: (patch: Partial<Pick<Team, 'name' | 'capacity'>>) => void;
  onAssign: (who: Participant) => void;
  onUnassign: (who: Participant) => void;
}) {
  const [name,     setName]     = useState(team.name);
  const [capacity, setCapacity] = useState(team.capacity == null ? '' : String(team.capacity));

  const saveName = () => {
    const next = name.trim();
    if (!next) { setName(team.name); return; }
    if (next !== team.name) onSave({ name: next });
  };

  const saveCapacity = () => {
    const n = capacity.trim() === '' ? null : Math.max(1, Math.floor(Number(capacity)));
    const next = n != null && Number.isFinite(n) ? n : null;
    setCapacity(next == null ? '' : String(next));
    if (next !== team.capacity) onSave({ capacity: next });
  };

  const full = team.capacity != null && team.count >= team.capacity;

  return (
    <EditableListItem
      index={index}
      count={count}
      disabled={disabled}
      onMove={onMove}
      onRemove={onRemove}
      removeLabel={`Remove ${team.name}`}
      header={
        <span className="font-body text-xs text-gray-400">
          {team.count} going{team.capacity != null ? ` of ${team.capacity}` : ''}{full ? ' · full' : ''}
        </span>
      }
    >
      <div className="flex flex-col gap-2">
        <Input
          id={`team-name-${team.id}`}
          label="Name"
          value={name}
          disabled={disabled}
          onChange={e => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
        />
        <Input
          id={`team-capacity-${team.id}`}
          label="Places"
          type="number"
          min={1}
          inputMode="numeric"
          placeholder="No limit"
          helperText="Only stops players choosing it. You can still place people on a full team."
          value={capacity}
          disabled={disabled}
          onChange={e => setCapacity(e.target.value)}
          onBlur={saveCapacity}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
        />

        {/* Who is on it, as badges with an × — the × takes them off the
            team, not off the event. Then everyone going who is not here,
            to pick from; the value is pinned blank so it reads as a verb. */}
        {members.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label={`On ${team.name}`}>
            {members.map(p => (
              <Badge
                key={p.user_id}
                color="gray"
                variant="outline"
                onDismiss={disabled ? undefined : () => onUnassign(p)}
              >
                {playerLabel(p)}
              </Badge>
            ))}
          </div>
        )}
        <Select
          id={`team-assign-${team.id}`}
          size="sm"
          label="Assign player"
          value=""
          disabled={disabled || candidates.length === 0}
          onChange={e => {
            const who = candidates.find(p => p.user_id === e.target.value);
            if (who) onAssign(who);
          }}
          options={[
            { value: '', label: candidates.length === 0 ? 'Everyone going is on this team' : 'Choose a player…' },
            ...candidates.map(p => ({ value: p.user_id, label: playerLabel(p) + (p.team_id ? ' (on another team)' : '') })),
          ]}
        />
      </div>
    </EditableListItem>
  );
}
