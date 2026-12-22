/**
 * ThemeEditorPage.tsx — /app/admin/themes, the Theme Editor.
 *
 * Where a platform admin makes and changes BattlePack's event themes: the rows
 * in `event_themes` (20261222100000) that organisers pick from in an event's
 * Theme section. Listed in every app's Admin Tools, but it lives HERE because
 * its preview is built from the event page's own parts (PackDocument), and a
 * tool built on one app's code stays in that app.
 *
 * LAYOUT is the builder's: the themes down the left, an example event in the
 * middle, the form on the right. The example takes every change as it is made
 * — colour, texture, scale, rotation — before anything is saved, and only it
 * does: the panels keep the app's own colour, so the form never changes under
 * the admin's hands.
 *
 * Battlepack, the plain theme, is not here: it is not a row but the app's
 * fallback, and has nothing to edit but a colour every event already chooses.
 *
 * WHITE-LABELLED, always: name a theme for its feel, never for a game or its
 * maker, and upload nothing official.
 */

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AdminRoute, BuilderShell, ListPanel, EditorPanel, PanelSection, PickerTile, SwatchPicker, TexturePicker,
  Button, Input, Tabs, Modal, MultiSelectDropdown, Callout, HR,
  GAME_BANNERS, GAME_ICONS,
  AddCircle, Calendar, InfoCircle, MapPin,
  friendlyError,
} from '@battleplans/ui';
import AppNavbar from '../components/AppNavbar';
import { PackHero, DocumentSection, DocumentRow, KeyInfoCard } from '../components/PackDocument';
import { listGames, type GameOption } from '../lib/packs';
import {
  THEME_COLORS, TEXTURE_CLASS, TEXTURE_TILE_PX, textureLayerStyle, themeColorVars,
  type Theme, type ThemeColorKey, type ThemeStatus,
} from '@battleplans/ui';
import {
  deleteTheme, saveTheme, themeKeyFromName, themePageUsage, themeUsage, uploadThemeTexture, useThemeCatalogue,
} from '@battleplans/ui';

const NAME_MAX = 40;
const DESCRIPTION_MAX = 120;
const SCALE_MIN = 25;   // percent
const SCALE_MAX = 400;

const SWATCHES = THEME_COLORS.map(c => ({ key: c.key, name: c.name, color: c.scale[5] }));

const STATUS_OPTIONS: { id: ThemeStatus; label: string }[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'public', label: 'Public' },
];

/** A blank theme for New theme. Draft, so nobody is offered it half-made. */
function blankTheme(sortOrder: number): Theme {
  return {
    key: '', name: '', description: '', texture: null, scale: 1, rotation: 0,
    defaultColor: 'green', games: [], status: 'draft', sortOrder,
  };
}

function sameTheme(a: Theme, b: Theme): boolean {
  return a.name === b.name && a.description === b.description && a.texture === b.texture
    && a.scale === b.scale && a.rotation === b.rotation && a.defaultColor === b.defaultColor
    && a.status === b.status && a.games.length === b.games.length && a.games.every(g => b.games.includes(g));
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export default function ThemeEditorPage() {
  return (
    <AdminRoute>
      <ThemeEditor />
    </AdminRoute>
  );
}

function ThemeEditor() {
  const navigate = useNavigate();
  const themes = useThemeCatalogue();
  const [games, setGames] = useState<GameOption[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [pageUsage, setPageUsage] = useState<Record<string, number>>({});

  /** The theme being edited, as saved — null while making a new one. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  /** The working copy the form edits and the preview shows. */
  const [draft, setDraft] = useState<Theme | null>(null);
  const [isNew, setIsNew] = useState(false);
  /** undefined: texture untouched; Blob: a new one to upload on save; null: removed. */
  const [pendingTexture, setPendingTexture] = useState<Blob | null | undefined>(undefined);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: 'delete' } | { kind: 'discard'; then: () => void }>(null);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  // ListPanel's title is editable elsewhere; here it is a fixed heading.
  const listTitleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listGames().then(setGames).catch(e => setError(friendlyError(e, 'Couldn’t load the games.')));
    themeUsage().then(setUsage).catch(() => { /* the count is a courtesy */ });
    themePageUsage().then(setPageUsage).catch(() => { /* likewise */ });
  }, []);

  // Open the first theme once the list arrives.
  useEffect(() => {
    if (!draft && !isNew && themes.length) open(themes[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themes]);

  // The pending upload, as something the preview can draw.
  useEffect(() => {
    if (!(pendingTexture instanceof Blob)) { setPendingUrl(null); return; }
    const url = URL.createObjectURL(pendingTexture);
    setPendingUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingTexture]);

  const savedTheme = themes.find(t => t.key === selectedKey) ?? null;
  const dirty = !!draft && (isNew || pendingTexture !== undefined || !savedTheme || !sameTheme(draft, savedTheme));

  /** The theme as the preview should show it, unsaved texture included. */
  const shown: Theme | null = draft && {
    ...draft,
    texture: pendingTexture === undefined ? draft.texture : pendingTexture ? pendingUrl : null,
  };

  function open(t: Theme) {
    setSelectedKey(t.key);
    setDraft({ ...t, games: [...t.games] });
    setIsNew(false);
    setPendingTexture(undefined);
    setError(null);
    setSaved(false);
  }

  function startNew() {
    const next = Math.max(0, ...themes.map(t => t.sortOrder)) + 10;
    setSelectedKey(null);
    setDraft(blankTheme(next));
    setIsNew(true);
    setPendingTexture(undefined);
    setError(null);
    setSaved(false);
    setRightOpen(true);
    setLeftOpen(false);
  }

  /** Leave the current theme, asking first if that would lose edits. */
  function leave(then: () => void) {
    if (dirty) setConfirm({ kind: 'discard', then });
    else then();
  }

  /** A breadcrumb asks first too; a new-tab click leaves this page alone. */
  const crumb = (label: string, href: string) => ({
    label, href,
    onClick: (e: MouseEvent) => {
      if (!dirty || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      leave(() => navigate(href));
    },
  });

  const patch = (p: Partial<Theme>) => { setDraft(d => (d ? { ...d, ...p } : d)); setSaved(false); };

  // Games, by name in the dropdown and by id in the theme. A game the
  // catalogue does not list (an unsupported one linked by SQL) is kept as it
  // is, so saving never drops it unseen.
  const gameName = useMemo(() => new Map(games.map(g => [g.id, g.name])), [games]);
  const gameId = useMemo(() => new Map(games.map(g => [g.name, g.id])), [games]);
  const hiddenGames = draft ? draft.games.filter(id => !gameName.has(id)) : [];
  const exampleGame = draft ? games.find(g => draft.games.includes(g.id)) ?? null : null;

  const nameProblem = !draft ? null
    : !draft.name.trim() ? 'Give the theme a name.'
    : draft.name.trim().length > NAME_MAX ? `Keep the name to ${NAME_MAX} characters.`
    : isNew && !themeKeyFromName(draft.name) ? 'Use some letters or numbers in the name.'
    : isNew && (themeKeyFromName(draft.name) === 'battlepack' || themes.some(t => t.key === themeKeyFromName(draft.name)))
      ? 'A theme already has that name.'
    : null;

  async function save() {
    if (!draft || nameProblem || saving) return;
    setSaving(true);
    setError(null);
    try {
      const key = isNew ? themeKeyFromName(draft.name) : draft.key;
      let texture = draft.texture;
      if (pendingTexture instanceof Blob) texture = await uploadThemeTexture(key, pendingTexture);
      else if (pendingTexture === null) texture = null;
      const next = { ...draft, key, texture };
      await saveTheme(next, isNew);
      setSelectedKey(key);
      setDraft(next);
      setIsNew(false);
      setPendingTexture(undefined);
      setSaved(true);
    } catch (e) {
      setError(friendlyError(e, 'Couldn’t save the theme.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!draft || isNew) return;
    setSaving(true);
    setError(null);
    try {
      await deleteTheme(draft.key);
      setConfirm(null);
      setDraft(null);
      setSelectedKey(null);
    } catch (e) {
      setError(friendlyError(e, 'Couldn’t delete the theme.'));
    } finally {
      setSaving(false);
    }
  }

  const texture = shown ? textureLayerStyle(shown) : null;
  const usedBy = draft && !isNew ? usage[draft.key] ?? 0 : 0;
  const pagesUsing = draft && !isNew ? pageUsage[draft.key] ?? 0 : 0;
  const usedByText = [
    usedBy ? `${usedBy} event${usedBy === 1 ? '' : 's'}` : '',
    pagesUsing ? `${pagesUsing} club or store page${pagesUsing === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' and ');

  return (
    <BuilderShell
      navbar={
        <AppNavbar
          fixed={false}
          breadcrumbs={[crumb('Home', '/app'), crumb('Admin Tools', '/app/admin'), { label: 'Theme Editor' }]}
        />
      }
      topBar={
        <div className="lg:hidden shrink-0 px-3 py-2 flex gap-2 bg-gray-900 border-b border-gray-700">
          <Button size="sm" variant="outline" onClick={() => { setLeftOpen(o => !o); setRightOpen(false); }}>Themes</Button>
          <Button size="sm" variant="outline" onClick={() => { setRightOpen(o => !o); setLeftOpen(false); }}>Edit</Button>
        </div>
      }
      onClosePanels={() => { setLeftOpen(false); setRightOpen(false); }}

      leftPanelOpen={leftOpen}
      leftPanel={
        <ListPanel
          title="Theme Editor"
          editingTitle={false}
          inputRef={listTitleRef}
          onStartEdit={() => {}}
          onCommit={() => {}}
          onCancelEdit={() => {}}
          headerSubtitle={
            <p className="font-body text-xs font-bold text-gray-500 uppercase tracking-[1.2px]">
              {themes.length} theme{themes.length === 1 ? '' : 's'}
            </p>
          }
          footer={
            <>
              <HR />
              <p className="font-body text-xs text-gray-500">
                Battlepack, the plain theme, is always offered and can’t be edited.
              </p>
              <Button
                variant="outline"
                leftIcon={<AddCircle className="w-4 h-4" />}
                className="w-full"
                onClick={() => leave(startNew)}
              >
                New theme
              </Button>
            </>
          }
        >
          <div role="list" className="flex flex-col gap-1.5 p-1">
            {isNew && draft && (
              <PickerTile
                align="start"
                title={draft.name.trim() || 'New theme'}
                description="Not saved yet"
                selected
                onSelect={() => {}}
              />
            )}
            {themes.map(t => {
              const tex = textureLayerStyle(t);
              return (
                <PickerTile
                  key={t.key}
                  align="start"
                  title={t.name}
                  description={t.status === 'draft' ? (t.description ? `Draft — ${t.description}` : 'Draft') : t.description}
                  selected={!isNew && t.key === selectedKey}
                  onSelect={() => {
                    if (t.key !== selectedKey || isNew) leave(() => { open(t); setRightOpen(true); setLeftOpen(false); });
                  }}
                  preview={
                    <span className="relative block w-12 h-12 rounded overflow-hidden bg-gray-950 border border-gray-700" style={themeColorVars(t.defaultColor)}>
                      {tex && <span className={`${TEXTURE_CLASS} absolute inset-0`} style={{ ...tex, opacity: 0.5, maskImage: 'none', WebkitMaskImage: 'none' }} />}
                      <span className="absolute left-1.5 bottom-1.5 w-3 h-3 rounded-full bg-primary-500" />
                    </span>
                  }
                />
              );
            })}
          </div>
        </ListPanel>
      }

      center={
        /* The example event, in the theme as it stands in the form. Coloured
           here and only here, so the panels keep the app's own colour. */
        <main className="relative isolate flex-1 min-w-0 flex flex-col lg:order-2" style={themeColorVars(shown?.defaultColor)}>
          {texture && <div aria-hidden="true" className={`${TEXTURE_CLASS} pointer-events-none absolute inset-0`} style={texture} />}
          <div className="relative flex-1 min-h-0 overflow-y-auto p-2 lg:p-4">
            {!shown ? (
              <div className="mx-auto max-w-xl mt-10">
                <Callout>Pick a theme on the left, or make a new one.</Callout>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-4xl bg-gray-800 border border-gray-700 rounded-lg shadow-md overflow-hidden">
                <PackHero
                  name="Example Event — Winter Open"
                  gameName={exampleGame?.name ?? 'Any game system'}
                  gameIcon={exampleGame ? GAME_ICONS[exampleGame.slug] ?? exampleGame.icon : null}
                  gameImage={exampleGame ? GAME_BANNERS[exampleGame.slug] ?? exampleGame.image : null}
                  gameLogo={exampleGame ? GAME_BANNERS[exampleGame.slug] ?? exampleGame.image : null}
                  eventStyle="Competitive"
                  subtitle="Swiss"
                />
                <div className="px-5 pt-5 pb-5 flex flex-col gap-6">
                  <Tabs
                    variant="segmented"
                    defaultTab="format"
                    panelClassName="border-0 rounded-none p-0 pt-5"
                    tabs={[
                      { id: 'format', label: 'Event Format', content: <ExampleFormat /> },
                      { id: 'schedule', label: 'Registration & Schedule', content: <ExampleFormat /> },
                      { id: 'results', label: 'Results', content: <ExampleFormat /> },
                      { id: 'faq', label: 'FAQ', content: <ExampleFormat /> },
                    ]}
                  />
                </div>
              </div>
            )}
          </div>
        </main>
      }

      rightPanelOpen={rightOpen}
      rightPanel={
        <EditorPanel title={isNew ? 'New Theme' : 'Edit Theme'}>
          {draft && (
            <div className="flex flex-col gap-6 px-3 py-4">
              <PanelSection title="Details">
                <div className="flex flex-col gap-3">
                  <Input
                    label="Name"
                    required
                    value={draft.name}
                    maxLength={NAME_MAX}
                    onChange={e => patch({ name: e.target.value })}
                    state={draft.name && nameProblem ? 'error' : undefined}
                    helperText={draft.name && nameProblem ? nameProblem
                      : `${draft.name.length}/${NAME_MAX}. Name it for the feel, never a game or its maker.`}
                  />
                  <Input
                    label="Description"
                    value={draft.description}
                    maxLength={DESCRIPTION_MAX}
                    onChange={e => patch({ description: e.target.value })}
                    helperText={`${draft.description.length}/${DESCRIPTION_MAX}. One line under the name in the picker.`}
                  />
                </div>
              </PanelSection>

              <PanelSection title="Colour">
                <SwatchPicker
                  label="Theme colour"
                  hideLabel
                  options={SWATCHES}
                  value={draft.defaultColor ?? 'green'}
                  onChange={key => patch({ defaultColor: key as ThemeColorKey })}
                />
                <p className="font-body text-xs text-gray-500 mt-2">
                  Picking this theme switches an event to this colour. The organiser can change it after.
                </p>
              </PanelSection>

              <PanelSection title="Background">
                <div className="flex flex-col gap-4">
                  <TexturePicker
                    label="Texture"
                    currentUrl={draft.texture}
                    hint="A seamless image: it repeats across the page, at 10% and fading out towards the top."
                    onChange={blob => { setPendingTexture(blob); setSaved(false); }}
                    disabled={saving}
                  />
                  <SliderField
                    label="Scale"
                    unit="%"
                    min={SCALE_MIN}
                    max={SCALE_MAX}
                    step={5}
                    value={Math.round(draft.scale * 100)}
                    onChange={n => patch({ scale: clamp(n, SCALE_MIN, SCALE_MAX) / 100 })}
                    help={`One tile is ${Math.round(TEXTURE_TILE_PX * draft.scale)}px wide.`}
                  />
                  <SliderField
                    label="Rotation"
                    unit="°"
                    min={0}
                    max={359}
                    step={1}
                    value={draft.rotation}
                    onChange={n => patch({ rotation: clamp(n, 0, 359) })}
                  />
                </div>
              </PanelSection>

              <PanelSection title="Games">
                <MultiSelectDropdown
                  label="Made for"
                  options={games.map(g => g.name)}
                  selected={draft.games.filter(id => gameName.has(id)).map(id => gameName.get(id)!)}
                  onChange={names => patch({
                    games: [...hiddenGames, ...names.map(n => gameId.get(n)).filter((id): id is string => !!id)],
                  })}
                  placeholder="Any game"
                  helperText="Listed first for these games, and a new event in one of them starts in this theme."
                />
                {hiddenGames.length > 0 && (
                  <p className="font-body text-xs text-gray-500 mt-2">
                    Also linked to {hiddenGames.length} unsupported game{hiddenGames.length === 1 ? '' : 's'}, kept as they are.
                  </p>
                )}
              </PanelSection>

              <PanelSection title="Status">
                <div aria-label="Status" className="flex gap-2">
                  {STATUS_OPTIONS.map(o => (
                    <Button
                      key={o.id}
                      size="sm"
                      aria-pressed={draft.status === o.id}
                      variant={draft.status === o.id ? 'filled' : 'outline'}
                      color={draft.status === o.id ? 'primary' : 'secondary'}
                      className="flex-1"
                      onClick={() => patch({ status: o.id })}
                    >
                      {o.label}
                    </Button>
                  ))}
                </div>
                <p className="font-body text-xs text-gray-500 mt-2">
                  {draft.status === 'draft'
                    ? 'Only platform admins are offered a draft, to try it on a test event. Events already using it keep it.'
                    : 'Offered to every organiser.'}
                </p>
              </PanelSection>

              {error && <Callout flavour="bad">{error}</Callout>}

              <div className="flex flex-col gap-2">
                <Button onClick={save} disabled={!dirty || !!nameProblem || saving}>
                  {saving ? 'Saving…' : saved && !dirty ? 'Saved' : isNew ? 'Create theme' : 'Save changes'}
                </Button>
                {!isNew && (
                  <Button variant="ghost" color="danger" onClick={() => setConfirm({ kind: 'delete' })} disabled={saving}>
                    Delete theme
                  </Button>
                )}
                {isNew && themes.length > 0 && (
                  <Button variant="ghost" color="secondary" onClick={() => open(themes[0])} disabled={saving}>
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          )}
        </EditorPanel>
      }

      modals={
        <Modal open={!!confirm} onClose={() => !saving && setConfirm(null)} className="max-w-md">
          <div className="p-5 flex flex-col gap-4">
            {confirm?.kind === 'delete' ? (
              <>
                <h2 className="font-heading text-white text-[19.8px] leading-7">Delete {draft?.name}?</h2>
                <p className="font-body text-base text-gray-300">
                  {!usedByText
                    ? 'No events use it. This can’t be undone.'
                    : `${usedByText} ${usedBy + pagesUsing === 1 ? 'uses' : 'use'} it, and will show the plain Battlepack theme instead. This can’t be undone.`}
                </p>
                {error && <Callout flavour="bad">{error}</Callout>}
                <div className="flex gap-3">
                  <Button variant="outline" color="secondary" className="flex-1" onClick={() => setConfirm(null)} disabled={saving}>Keep it</Button>
                  <Button color="danger" className="flex-1" onClick={remove} disabled={saving}>{saving ? 'Deleting…' : 'Delete'}</Button>
                </div>
              </>
            ) : confirm?.kind === 'discard' ? (
              <>
                <h2 className="font-heading text-white text-[19.8px] leading-7">Discard your changes?</h2>
                <p className="font-body text-base text-gray-300">This theme has changes that haven’t been saved.</p>
                <div className="flex gap-3">
                  <Button variant="outline" color="secondary" className="flex-1" onClick={() => setConfirm(null)}>Keep editing</Button>
                  <Button color="danger" className="flex-1" onClick={() => { const then = confirm.then; setConfirm(null); then(); }}>Discard</Button>
                </div>
              </>
            ) : null}
          </div>
        </Modal>
      }
    />
  );
}

/** The example event's first tab: About beside Key Info, as on a real page. */
function ExampleFormat() {
  return (
    <div className="flex flex-col gap-10">
      <DocumentRow>
        <DocumentSection categoryKey="about" title="About">
          <p className="font-body text-base text-gray-300 leading-6">
            Five rounds of Swiss over one day, 2000 points. Bring your painted army, your
            dice and a friendly attitude. Prizes for the podium and best painted.
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            <Button size="sm">I’m going</Button>
            <Button size="sm" variant="outline">Add to Calendar</Button>
          </div>
        </DocumentSection>
        <DocumentSection categoryKey="key-info" title="Key Info">
          <KeyInfoCard rows={[
            { icon: <MapPin className="w-4 h-4" />, text: 'Your local store, 14 Example Street' },
            { icon: <Calendar className="w-4 h-4" />, text: 'Saturday, 9:00 AM – 6:00 PM' },
            { icon: <InfoCircle className="w-4 h-4" />, text: 'Swiss' },
          ]} />
        </DocumentSection>
      </DocumentRow>
    </div>
  );
}

/** A slider with a number box beside it, for Scale and Rotation. */
function SliderField({ label, unit, min, max, step, value, onChange, help }: {
  label: string; unit: string; min: number; max: number; step: number;
  value: number; onChange: (n: number) => void; help?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="font-body text-sm font-medium text-gray-300">{label}</label>
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={e => onChange(Number(e.target.value))}
          className="flex-1 accent-primary-600 cursor-pointer"
        />
        <div className="w-24 shrink-0">
          <Input
            size="sm"
            type="number"
            min={min}
            max={max}
            value={value}
            aria-label={`${label} (${unit})`}
            onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n); }}
            rightElement={<span className="font-body text-sm text-gray-500">{unit}</span>}
          />
        </div>
      </div>
      {help && <p className="font-body text-xs text-gray-500">{help}</p>}
    </div>
  );
}
