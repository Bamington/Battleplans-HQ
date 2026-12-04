/**
 * TeamsForm.tsx — the right panel for the Teams category.
 *
 * An event's SIDES: "Blue Team", "Forces of Good". They belong to this pack and
 * mean nothing outside it, which is what makes them different from a FACTION —
 * "Space Marines" is a fact about the game, lives on the game, and is asked for
 * at sign-up whenever the game has a list, with nothing to configure here.
 *
 * Three things are decided in this form, and they are written to two places:
 *
 *   HOW people get onto a team   → battlepacks.team_mode, through `onChange`
 *   WHICH teams there are        → rows in battlepack_teams, through `ops`
 *   whether choices are LOCKED,
 *   whether members are PUBLIC   → two more pack columns, through `onChange`
 *
 * The teams are rows rather than jsonb because a participant points at one by
 * id, and because scoring will total by that id. Renaming a team must not
 * orphan the people on it, which a name-keyed list would do.
 *
 * Placing people is NOT done here. The roster lives in the Publish panel under
 * "Who is coming", and each row there has a team picker — this form decides the
 * shape of the thing, that one fills it.
 */

import { useState } from 'react';
import {
  Button, Callout, Checkbox, EditableListItem, Input, PanelSection, PickerTile, AddCircle,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import type { Team, TeamMode } from '../../lib/packs';
import { addTeam, deleteTeam, reorderTeams, updateTeam } from '../../lib/packs';
import { friendlyError } from '@battleplans/ui';

/** The four writes this form makes, injectable so the gallery can drive it from memory. */
export interface TeamOps {
  add:     (packId: string, name: string, sortOrder: number) => Promise<void>;
  update:  (id: string, patch: Partial<Pick<Team, 'name' | 'capacity' | 'sort_order'>>) => Promise<void>;
  remove:  (id: string) => Promise<void>;
  reorder: (teams: Team[]) => Promise<void>;
}

const LIVE_OPS: TeamOps = { add: addTeam, update: updateTeam, remove: deleteTeam, reorder: reorderTeams };

const MODES: { id: TeamMode; title: string; description: string }[] = [
  { id: 'none',      title: 'No teams',        description: 'Everyone plays for themselves.' },
  { id: 'player',    title: 'Players choose',  description: 'Pick a side when you sign up.' },
  { id: 'organiser', title: 'Organiser sorts', description: 'You place people once they have signed up.' },
];

export default function TeamsForm({
  pack, teams, onChange, reload, ops = LIVE_OPS,
}: CategoryFormProps & { ops?: TeamOps }) {
  const [newName, setNewName] = useState('');
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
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

  const hasTeams = pack.team_mode !== 'none';

  return (
    <div className="flex flex-col gap-5">
      <PanelSection title="How teams work" />
      <div role="radiogroup" aria-label="How teams work" className="flex flex-col gap-1.5">
        {MODES.map(m => (
          <PickerTile
            key={m.id}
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
                onMove={delta => void move(i, delta)}
                onRemove={() => void run(() => ops.remove(t.id))}
                onSave={patch => void run(() => ops.update(t.id, patch))}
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
            <Checkbox
              label="Lock choices"
              helperText={pack.team_mode === 'player'
                ? 'Players can no longer pick or change their team or faction. You still can, from the Publish panel.'
                : 'Players can no longer change their faction. You still can, from the Publish panel.'}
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

          {pack.team_mode === 'organiser' && (
            <Callout>
              Place people from the Publish panel, under Who is coming — each
              person there has a team picker. Until you do, they are signed up
              and on no side.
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
 * A team's name and capacity, saved on blur. Local drafts rather than
 * optimistic writes, because a name is typed one letter at a time and a
 * round trip per letter would be the wrong unit of work.
 */
function TeamRow({ team, index, count, disabled, onMove, onRemove, onSave }: {
  team: Team;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onSave: (patch: Partial<Pick<Team, 'name' | 'capacity'>>) => void;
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
      </div>
    </EditableListItem>
  );
}
