/**
 * ImportModal.tsx — Bring in a whole collection at once: a modal over Home,
 * at /app/import. A Sheet, so it fills a phone's screen.
 *
 *   1. Your List or Photos — paste it, drop a spreadsheet or text file, or take
 *                   photos of the boxes.
 *   2. Questions  — what that didn't say, asked a group at a time.
 *   3. Check      — every item, editable, with our guesses first. Nothing is
 *                   in the collection until this is confirmed.
 *
 * Once read, the import is saved as it goes (collection_imports) and lives at
 * /app/import/<id>, so a big one can be finished later. An added import can be
 * undone from the first step.
 *
 * Cancel throws the whole thing away from any step. Finish Later, a tap outside
 * or a swipe down closes it and keeps what's saved; before anything is saved,
 * those ask first too.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Button, Callout, Camera, Gallery, ListCheck, Sheet, StepProgress, Tabs, TrashBinMinimalistic, friendlyError, modelImageUrl } from '@battleplans/ui';
import { ConfirmDialog } from './ConfirmDialog';
import { ImportQuestionCard } from './ImportQuestionCard';
import { CloseIcon } from './paintPickerBits';
import { ProgressBar } from './ProgressBar';
import { ImportRow } from './ImportRow';
import { SuggestContentsModal } from './SuggestContentsModal';
import { useRecentGameIds, useUserId } from '../hooks/useCollection';
import {
  MAX_CHARS, MAX_LINES, MAX_PHOTOS, addImport, answerQuestion, buildQuestions, buildRows, countLines, createDraft, deleteDraft, fetchDraft,
  fetchImports, fetchOwned, isGuess, readList, readPhotos, removePhotos, saveDraft, undoImport, unusedLines,
  type ImportDraft, type ImportItem, type ImportQuestion, type ImportResult, type ImportSummary, type Owned, type PhotoProgress, type ReadProgress,
} from '../lib/collectionImport';
import { LIST_FILE_TYPES, ListFileError, fileLines, textLines } from '../lib/readListFile';
import { photoId, preparePhoto, type PreparedPhoto } from '../lib/photoFile';

/** What Home gives it, through the router's Outlet. */
export interface ImportModalContext {
  /** The collection changed: refetch what's on screen. */
  onChanged: () => void;
}

/** As long as Sheet takes to slide away. */
const CLOSE_MS = 300;
const SAVE_DELAY_MS = 800;
/** Rows drawn at a time on the Check step. */
const ROWS = 100;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** How the step on screen is cancelled. Steps register theirs with the modal. */
interface Cancel {
  /** There's something to lose, so ask first. */
  ask: boolean;
  /** It's saved as it goes, so closing isn't losing it. */
  saved: boolean;
  /** Throw it all away; resolves with a message if that failed. */
  discard: () => Promise<string | null>;
}
type SetCancel = (cancel: Cancel | null) => void;

/** Where to see an item's photo, when the import was read from photos. */
const photoUrl = (draft: ImportDraft, line: number) => modelImageUrl(draft.photos?.[line - 1]) ?? undefined;

const Spinner = ({ children }: { children: React.ReactNode }) => (
  <div role="status" className="py-10 flex flex-col items-center gap-3 text-center">
    <span aria-hidden="true" className="w-7 h-7 rounded-full border-2 border-neutral-700 border-t-primary-400 animate-spin" />
    <div className="font-body text-sm text-neutral-300">{children}</div>
  </div>
);

// ── Step 1: the list, or photos ──────────────────────────────────────────────────────────

interface PickedFile { name: string; lines: string[] }

function StartStep({ userId, onRead, setCancel, onChanged }: { userId: string | null; onRead: (id: string, draft: ImportDraft) => void; setCancel: SetCancel; onChanged: () => void }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'list' | 'photos'>('list');
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  /** Photos picked but not ready yet. */
  const [preparing, setPreparing] = useState(0);
  const photosDone = useRef<PhotoProgress>(new Map());
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const made = previews.current;
    return () => made.forEach(url => URL.revokeObjectURL(url));
  }, []);

  /** Lines or photos read so far, while reading. */
  const [read, setRead] = useState<number | null>(null);
  /** What's been read of which list, so trying again doesn't start over. */
  const progress = useRef<{ list: string; done: ReadProgress }>({ list: '', done: new Map() });

  const abort = useRef<AbortController | null>(null);

  const [imports, setImports] = useState<ImportSummary[]>([]);
  const [confirm, setConfirm] = useState<ImportSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loadImports = useCallback(async () => {
    const { imports: list, error: err } = await fetchImports();
    setImports(list);
    if (err) setError(err);
  }, []);
  useEffect(() => { void loadImports(); }, [loadImports]);

  const lines = useMemo(() => {
    const pasted = textLines(text);
    const parts = [...files, ...(pasted.length ? [{ name: 'Pasted list', lines: pasted }] : [])];
    // A file's name can be the only mention of the game ("Orks.csv").
    return parts.flatMap(p => (p.name === 'Pasted list' && parts.length === 1 ? p.lines : [`File: ${p.name}`, ...p.lines]));
  }, [text, files]);
  const dirty = lines.length > 0 || photos.length > 0 || preparing > 0;
  /** Delete the copies kept of photos that won't be used after all. */
  const forgetPhotos = useCallback(async (keep: string[] = []) => {
    const paths = [...photosDone.current.values()].map(d => d.path).filter(path => !keep.includes(path));
    photosDone.current = new Map();
    await removePhotos(paths);
  }, []);
  useEffect(() => {
    setCancel({ ask: dirty, saved: false, discard: async () => {
      // Stopped part way, whoever is reading clears up once it has.
      if (abort.current) abort.current.abort(); else void forgetPhotos();
      return null;
    } });
    return () => setCancel(null);
  }, [dirty, setCancel, forgetPhotos]);
  const tooLong = lines.length > MAX_LINES || lines.reduce((n, l) => n + l.length, 0) > MAX_CHARS;

  const addFiles = async (picked: File[]) => {
    setError(null);
    for (const f of picked) {
      try {
        const got = await fileLines(f);
        if (!got.length) throw new ListFileError(`“${f.name}” is empty.`);
        setFiles(prev => [...prev.filter(p => p.name !== f.name), { name: f.name, lines: got }]);
      } catch (e) {
        setError(friendlyError(e, `We couldn’t read “${f.name}”.`));
      }
    }
  };

  const addPhotos = async (picked: File[]) => {
    setError(null);
    const have = new Set(photos.map(p => p.id));
    const fresh = picked.filter(f => !have.has(photoId(f)));
    const room = MAX_PHOTOS - photos.length - preparing;
    const taking = fresh.slice(0, Math.max(0, room));
    if (taking.length < fresh.length) setError(`You can import ${MAX_PHOTOS} photos at a time, so we left some out. Add those in another import.`);
    setPreparing(n => n + taking.length);
    // One at a time: a phone can't hold dozens of full-size photos at once.
    for (const f of taking) {
      try {
        const ready = await preparePhoto(f);
        previews.current.add(ready.preview);
        setPhotos(prev => (prev.some(p => p.id === ready.id) ? prev : [...prev, ready]));
      } catch (e) {
        setError(friendlyError(e, `We couldn’t open “${f.name}”.`));
      }
      setPreparing(n => n - 1);
    }
  };

  const start = async () => {
    setError(null); setNotice(null);
    setRead(0);
    const { signal } = (abort.current = new AbortController());
    try {
      let draft: ImportDraft;
      if (tab === 'photos') {
        draft = await readPhotos(photos, userId!, photosDone.current, setRead, signal);
      } else {
        const list = lines.join('\n');
        if (progress.current.list !== list) progress.current = { list, done: new Map() };
        draft = await readList(lines, progress.current.done, setRead, signal);
      }
      if (!draft.items.length) {
        setError(tab === 'photos'
          ? 'We couldn’t find any boxes or models in those photos. Try again closer up, with the front of the box facing you.'
          : 'We couldn’t find any models or boxes in that list. Check it’s the right one and try again.');
        return;
      }
      const title = tab === 'photos' ? plural(photos.length, 'photo') : files[0]?.name ?? lines[0];
      const { id, error: err } = await createDraft(title, draft);
      // Cancelled while that was being saved.
      if (signal.aborted) { if (id) await deleteDraft(id); else await forgetPhotos(); return; }
      if (!id) { setError(err); return; }
      // The draft has its photos now. Any others were taken out after a failed try.
      void forgetPhotos(draft.photos);
      onRead(id, draft);
    } catch (e) {
      if (signal.aborted) { void forgetPhotos(); return; }
      setError(friendlyError(e, `We couldn’t read ${tab === 'photos' ? 'those photos' : 'that list'}. Check your connection and try again.`));
    } finally {
      abort.current = null;
      setRead(null);
    }
  };

  const confirmed = async () => {
    const it = confirm!;
    setConfirm(null); setNotice(null);
    const { error: err } = it.status === 'draft' ? await deleteDraft(it.id) : await undoImport(it.id);
    setError(err);
    if (!err && it.status !== 'draft') onChanged();
    if (!err) setNotice(it.status === 'draft' ? 'Import deleted.' : 'Import undone. Everything it added has been removed.');
    void loadImports();
  };

  if (read !== null) {
    return (
      <div className="py-10 flex flex-col gap-3">
        {tab === 'photos'
          ? <ProgressBar value={read} total={photos.length} label="Photos Scanned" busy />
          : <ProgressBar value={read} total={countLines(lines)} label="Items Scanned" busy />}
        <p className="font-body text-xs text-neutral-500 text-center">Keep this open.</p>
      </div>
    );
  }

  const listPanel = (
    <div className="flex flex-col gap-5">
      <p className="font-body text-sm text-neutral-300">
        Give us your list however you keep it. We’ll work out what’s on it, ask about anything we can’t tell, and let you check it all before it’s added.
      </p>
      <p className="font-body text-sm font-bold text-white">
        The more detailed your information, the better our import will be. Adding details like “Fully Painted”, “Purchased May 2026”, etc. help a lot!
      </p>
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); void addFiles([...e.dataTransfer.files]); }}
        className={`flex flex-col gap-3 rounded-xl border border-dashed p-4 transition-colors ${dragging ? 'border-primary-500 bg-primary-950' : 'border-neutral-600'}`}
      >
        <label className="flex flex-col gap-1.5">
          <span className="font-body text-sm font-medium text-white">Paste your list</span>
          <textarea
            rows={9} value={text} onChange={e => setText(e.target.value)}
            placeholder={'Orks\n20 Boyz, painted\nWarboss\n\nLeviathan box set (still on sprues)'}
            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 font-body text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </label>
        {files.map(f => (
          <div key={f.name} className="flex items-center justify-between gap-3 rounded-lg bg-neutral-800 px-3 py-2">
            <span className="min-w-0 font-body text-sm text-white truncate">{f.name} <span className="text-neutral-400">({plural(f.lines.length, 'line')})</span></span>
            <button type="button" onClick={() => setFiles(prev => prev.filter(p => p !== f))} className="shrink-0 font-body text-sm text-primary-500 hover:text-primary-400">Remove</button>
          </div>
        ))}
        <input ref={fileInput} type="file" multiple accept={LIST_FILE_TYPES} className="hidden"
          onChange={e => { void addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <Button variant="outline" color="primary" className="w-full justify-center" onClick={() => fileInput.current?.click()}>Choose a Spreadsheet or Text File</Button>
        <p className="font-body text-xs text-neutral-500 text-center">Or drop one here. Excel (.xlsx), .csv and .txt all work.</p>
      </div>

      {tooLong && (
        <p className="font-body text-sm text-red-400">
          That’s {plural(lines.length, 'line')}, which is too long to read in one go (up to {MAX_LINES.toLocaleString()}). Split it up and import each part.
        </p>
      )}
    </div>
  );

  const photoPanel = (
    <div className="flex flex-col gap-5">
      <p className="font-body text-sm text-neutral-300">
        Take photos of your boxes and we’ll work out what they are, ask about anything we can’t tell, and let you check it all before it’s added.
      </p>
      <p className="font-body text-sm font-bold text-white">
        One box per photo works best. Get the front of the box in frame, with its name easy to read, and we’ll use the photo as its cover.
      </p>
      <ul className="list-disc pl-5 flex flex-col gap-1 font-body text-sm text-neutral-400">
        <li>No box? Photos of your models work too, but they’re less reliable than box art, so expect to correct more.</li>
        <li>You can fit several things in one photo, but we’re more likely to miss some.</li>
      </ul>

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); void addPhotos([...e.dataTransfer.files]); }}
        className={`flex flex-col gap-3 rounded-xl border border-dashed p-4 transition-colors ${dragging ? 'border-primary-500 bg-primary-950' : 'border-neutral-600'}`}
      >
        {(photos.length > 0 || preparing > 0) && (
          <ul className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {photos.map((p, i) => (
              <li key={p.id} className="relative aspect-square rounded-lg overflow-hidden bg-neutral-950 border border-neutral-700">
                <img src={p.preview} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} title="Remove photo"
                  onClick={() => setPhotos(prev => prev.filter(x => x !== p))}
                  className="absolute bottom-1 right-1 p-1.5 rounded-md bg-black/60 text-red-400 hover:bg-black/80">
                  <TrashBinMinimalistic className="w-4 h-4" />
                </button>
              </li>
            ))}
            {preparing > 0 && (
              <li role="status" aria-label="Getting your photos ready" className="aspect-square rounded-lg border border-neutral-800 flex items-center justify-center">
                <span aria-hidden="true" className="w-6 h-6 rounded-full border-2 border-neutral-700 border-t-primary-400 animate-spin" />
              </li>
            )}
          </ul>
        )}
        <input ref={photoInput} type="file" multiple accept="image/*" className="hidden" aria-label="Choose photos"
          onChange={e => { void addPhotos([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Take a photo"
          onChange={e => { void addPhotos([...(e.target.files ?? [])]); e.target.value = ''; }} />
        {/* Only where there's a camera to open: on a computer it's the same as choosing. */}
        <div className="hidden pointer-coarse:block">
          <Button variant="outline" color="primary" className="w-full justify-center" leftIcon={<Camera className="w-4 h-4" />}
            onClick={() => cameraInput.current?.click()}>{photos.length ? 'Take Another Photo' : 'Take a Photo'}</Button>
        </div>
        <Button variant="outline" color="primary" className="w-full justify-center" onClick={() => photoInput.current?.click()}>Choose Photos</Button>
        <p className="font-body text-xs text-neutral-500 text-center">
          {photos.length ? `${photos.length} of ${MAX_PHOTOS} photos` : `Up to ${MAX_PHOTOS} at a time.`}
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {notice && <Callout flavour="good" onDismiss={() => setNotice(null)}>{notice}</Callout>}
      <Tabs
        variant="segmented" panelClassName="border-0! rounded-none! p-0! pt-5! bg-transparent!"
        activeTab={tab} onTabChange={id => { setTab(id as typeof tab); setError(null); }}
        tabs={[
          { id: 'list', label: 'List', icon: <ListCheck className="w-4 h-4" />, content: listPanel },
          { id: 'photos', label: 'Photos', icon: <Gallery className="w-4 h-4" />, content: photoPanel },
        ]}
      />

      {error && <p role="alert" className="font-body text-sm text-red-400">{error}</p>}
      {tab === 'photos' ? (
        <Button color="primary" className="w-full justify-center" disabled={!photos.length || preparing > 0 || !userId} onClick={start}>
          {photos.length ? `Read ${plural(photos.length, 'Photo')}` : 'Read My Photos'}
        </Button>
      ) : (
        <Button color="primary" className="w-full justify-center" disabled={!lines.length || tooLong} onClick={start}>
          {lines.length && !tooLong ? `Read ${plural(lines.length, 'Line')}` : 'Read My List'}
        </Button>
      )}

      {imports.length > 0 && (
        <div className="flex flex-col gap-2 pt-2">
          <h2 className="font-heading text-base text-white">Earlier Imports</h2>
          {imports.map(it => (
            <div key={it.id} className="flex items-center justify-between gap-3 rounded-lg border border-neutral-800 px-3 py-2">
              <div className="min-w-0">
                <p className="font-body text-sm text-white truncate">{it.title}</p>
                <p className="font-body text-xs text-neutral-500">
                  {it.status === 'draft' ? `Not finished · started ${shortDate(it.created_at)}` : `Added ${shortDate(it.added_at ?? it.created_at)}`}
                </p>
              </div>
              <div className="flex gap-1 shrink-0">
                {it.status === 'draft' && <Button size="xs" color="primary" onClick={() => navigate(`/app/import/${it.id}`, { replace: true })}>Continue</Button>}
                <Button size="xs" variant="ghost" color="secondary" onClick={() => setConfirm(it)}>{it.status === 'draft' ? 'Delete' : 'Undo'}</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.status === 'draft' ? 'Delete this import?' : 'Undo this import?'}
        message={confirm?.status === 'draft'
          ? 'You’ll lose the answers you’ve given so far. Nothing in your collection changes.'
          : 'Every model and box it added will be deleted, including any photos, recipes or changes you’ve made to them since. This can’t be reversed.'}
        confirmLabel={confirm?.status === 'draft' ? 'Delete' : 'Undo Import'}
        onConfirm={confirmed}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

// ── Step 3: check ─────────────────────────────────────────────────────────────

function CheckStep({ draft, owned, recentGameIds, questionsLeft, adding, error, onChange, onBack, onAdd }: {
  draft: ImportDraft;
  owned: Owned[];
  recentGameIds: string[];
  questionsLeft: number;
  adding: boolean;
  error: string | null;
  onChange: (next: ImportItem) => void;
  onBack: () => void;
  onAdd: () => void;
}) {
  const [limit, setLimit] = useState(ROWS);
  const [showUnused, setShowUnused] = useState(false);
  // Guesses first, as they were on arriving: a row mustn't jump away as it's fixed.
  const [order] = useState(() => [...draft.items].sort((a, b) => Number(isGuess(b)) - Number(isGuess(a))).map(i => i.id));
  const byId = new Map(draft.items.map(i => [i.id, i]));
  const guesses = draft.items.filter(i => i.include && isGuess(i)).length;
  const unused = useMemo(() => unusedLines(draft), [draft]);
  const { boxes, models } = useMemo(() => buildRows(draft, owned), [draft, owned]);
  /** Miniatures, not rows: a squad of ten is ten models. */
  const modelCount = models.reduce((n, m) => n + m.count, 0);
  const nameless = draft.items.some(i => i.include && !i.name.trim());

  return (
    <div className="flex flex-col gap-4">
      <p className="font-body text-sm text-neutral-300">
        Tap anything to change it, or untick it to leave it out.
        {guesses > 0 && ` We guessed something on ${guesses === 1 ? '1 of these, so it’s' : `${guesses} of these, so they’re`} first.`}
      </p>
      {questionsLeft > 0 && (
        <button type="button" onClick={onBack} className="self-start font-body text-sm text-primary-500 hover:text-primary-400">
          Back to {plural(questionsLeft, 'question')}
        </button>
      )}

      <ul className="flex flex-col gap-2">
        {order.slice(0, limit).map(id => {
          const item = byId.get(id)!;
          return <ImportRow key={id} item={item} source={draft.lines[item.line - 1] ?? ''} photo={photoUrl(draft, item.line)} recentGameIds={recentGameIds} onChange={onChange} />;
        })}
      </ul>
      {order.length > limit && (
        <Button variant="outline" color="primary" className="w-full justify-center" onClick={() => setLimit(l => l + ROWS)}>
          Show More ({(order.length - limit).toLocaleString()} left)
        </Button>
      )}

      {unused.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-neutral-800 p-3">
          <button type="button" onClick={() => setShowUnused(s => !s)} aria-expanded={showUnused} className="text-left font-body text-sm text-neutral-300 hover:text-white">
            {draft.photos ? `We couldn’t find anything in ${plural(unused.length, 'photo')}.` : `${plural(unused.length, 'line')} of your list didn’t become an item.`} {showUnused ? 'Hide' : 'Show'}
          </button>
          {showUnused && (draft.photos ? (
            <>
              <p className="font-body text-xs text-neutral-500">Try a closer photo in another import, or add what’s in {unused.length === 1 ? 'it' : 'them'} yourself afterwards.</p>
              <div className="grid grid-cols-4 gap-2">
                {unused.map(l => <img key={l.line} src={photoUrl(draft, l.line)} alt={l.text} loading="lazy" className="w-full aspect-square rounded-lg object-cover bg-neutral-950" />)}
              </div>
            </>
          ) : (
            <>
              <p className="font-body text-xs text-neutral-500">These are usually headings. If we missed a model, add it from the Models column afterwards.</p>
              <ul className="max-h-60 overflow-y-auto flex flex-col gap-1">
                {unused.map(l => <li key={l.line} className="font-body text-xs text-neutral-400">{l.text}</li>)}
              </ul>
            </>
          ))}
        </div>
      )}

      <div className="sticky bottom-0 bg-neutral-900 py-3 lg:-bottom-5 lg:-mb-5 lg:pb-5 flex flex-col gap-2">
        {nameless && <p className="font-body text-sm text-amber-400">Anything without a name won’t be added.</p>}
        {error && <p role="alert" className="font-body text-sm text-red-400">{error}</p>}
        <Button color="primary" className="w-full justify-center" disabled={adding || !(models.length + boxes.length)} loading={adding} onClick={onAdd}>
          Add {[modelCount && plural(modelCount, 'Model'), boxes.length && plural(boxes.length, 'Collection')].filter(Boolean).join(' and ') || 'to Collection'}
        </Button>
      </div>
    </div>
  );
}

// ── Done ──────────────────────────────────────────────────────────────────────

function DoneStep({ result, userId, onAnother, onClose, onChanged }: {
  result: ImportResult; userId: string | null; onAnother: () => void; onClose: () => void; onChanged: () => void;
}) {
  const [suggesting, setSuggesting] = useState<string | string[] | null>(null);
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const empty = result.boxes.filter(b => b.type === 'Box' && b.empty);
  const left = empty.filter(b => !filled.has(b.id)).map(b => b.id);

  return (
    <div className="flex flex-col gap-5">
      <Callout flavour="good">
        Added {plural(result.models, 'model')}{result.boxes.length > 0 && ` and ${plural(result.boxes.length, 'collection')}`}.
      </Callout>

      {empty.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="font-heading text-base text-white">What’s in These Boxes?</h2>
          <p className="font-body text-sm text-neutral-400">
            {empty.length === 1 ? 'This box has' : 'These boxes have'} no models yet. We can look up what comes in {empty.length === 1 ? 'it' : 'them'}, up to 10 boxes a day.
          </p>
          {empty.map(b => (
            <div key={b.id} className="flex items-center justify-between gap-3 rounded-lg border border-neutral-800 px-3 py-2">
              <span className="min-w-0 font-body text-sm text-white truncate">{b.name}</span>
              {filled.has(b.id)
                ? <span className="shrink-0 font-body text-sm text-neutral-400">Models added</span>
                : <Button size="xs" variant="outline" color="primary" onClick={() => setSuggesting(b.id)}>Suggest Contents</Button>}
            </div>
          ))}
          {left.length > 1 && (
            <Button variant="outline" color="primary" className="w-full justify-center" onClick={() => setSuggesting(left)}>Suggest Contents for All</Button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Button color="primary" className="w-full justify-center" onClick={onClose}>See My Collection</Button>
        <Button variant="outline" color="primary" className="w-full justify-center" onClick={onAnother}>Import More</Button>
      </div>
      <p className="font-body text-xs text-neutral-500 text-center">Not right? You can undo this under Earlier Imports in Bulk Import.</p>

      <SuggestContentsModal boxId={suggesting} userId={userId} onClose={() => setSuggesting(null)}
        onAdded={ids => { onChanged(); setFilled(prev => new Set([...prev, ...ids])); }} />
    </div>
  );
}

/** Start each screen at its top, whatever the last one was scrolled to. */
const ScrollToTop = () => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView(); }, []);
  // The margin clears the heading, which is stuck to the top on a phone.
  return <div ref={ref} className="absolute scroll-mt-20" />;
};

// ── An open import: questions, check, done ────────────────────────────────────

function OpenImport({ id, initial, userId, setCancel, setBusy, onClose, onChanged }: {
  id: string; initial: ImportDraft | null; userId: string | null; setCancel: SetCancel;
  /** It's being added, so the modal can't be closed. */
  setBusy: (busy: boolean) => void;
  onClose: () => void; onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ImportDraft | null>(initial);
  const [owned, setOwned] = useState<Owned[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const recentGameIds = useRecentGameIds(userId, true);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const [mine, saved] = await Promise.all([fetchOwned(userId), initial ? null : fetchDraft(id)]);
      if (cancelled) return;
      if (saved && !saved.draft) { setLoadError(saved.error ?? 'That import has already been added, or was deleted.'); return; }
      if (mine.error) { setLoadError(mine.error); return; }
      if (saved?.draft) setDraft(saved.draft);
      setOwned(mine.owned);
    })();
    return () => { cancelled = true; };
  }, [id, initial, userId]);

  // Save a moment after each change, and straight away on leaving the page.
  const unsaved = useRef<ImportDraft | null>(null);
  const flush = useCallback(async () => {
    const next = unsaved.current;
    if (!next) return;
    unsaved.current = null;
    const { error: err } = await saveDraft(id, next);
    if (err) setError(err);
  }, [id]);
  useEffect(() => {
    if (!unsaved.current) return;
    const timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, flush]);
  useEffect(() => () => { void flush(); }, [flush]);

  // Not once it's being added: from then on it's an undo.
  const cancellable = !!draft && !adding && !result && !loadError;
  useEffect(() => {
    if (!cancellable) return;
    setCancel({
      ask: true, saved: true,
      discard: async () => {
        const { error: err } = await deleteDraft(id);
        if (!err) unsaved.current = null;
        return err;
      },
    });
    return () => setCancel(null);
  }, [cancellable, id, setCancel]);

  const change = (fn: (d: ImportDraft) => ImportDraft) => setDraft(d => {
    const next = fn(d!);
    unsaved.current = next;
    return next;
  });

  const questions = useMemo<ImportQuestion[]>(() => (draft && owned ? buildQuestions(draft, owned) : []), [draft, owned]);

  const add = async () => {
    if (!draft || !owned || adding) return;
    setAdding(true); setBusy(true); setError(null);
    await flush();
    const { result: made, error: err } = await addImport(id, draft, owned);
    setAdding(false); setBusy(false);
    if (err) { setError(err); return; }
    setResult(made);
    onChanged();
  };

  if (loadError) {
    return (
      <div className="flex flex-col gap-4">
        <Callout flavour="bad">{loadError}</Callout>
        <Button color="primary" className="w-full justify-center" onClick={() => navigate('/app/import', { replace: true })}>Start a New Import</Button>
      </div>
    );
  }
  if (result) return <DoneStep result={result} userId={userId} onAnother={() => navigate('/app/import', { replace: true })} onClose={onClose} onChanged={onChanged} />;
  if (!draft || !owned) return <Spinner>Opening your import…</Spinner>;

  const question = checking ? undefined : questions[0];
  const top = <ScrollToTop key={`top:${question?.key ?? 'check'}`} />;
  if (question) {
    return (
      <div className="flex flex-col gap-5">
        {top}
        <StepProgress step={2} total={3} label="Questions" />
        <div className="flex items-center justify-between gap-3">
          <p className="font-body text-sm text-neutral-400">We found {plural(draft.items.length, 'item')}. {plural(questions.length, 'question')} to go.</p>
          <button type="button" onClick={() => setChecking(true)} className="shrink-0 font-body text-sm text-primary-500 hover:text-primary-400">Skip to the end</button>
        </div>
        {error && <p role="alert" className="font-body text-sm text-red-400">{error}</p>}
        <ImportQuestionCard key={question.key} question={question} lines={draft.lines}
          photoOf={draft.photos ? i => photoUrl(draft, i.line) : undefined} recentGameIds={recentGameIds}
          onAnswer={a => change(d => answerQuestion(d, question, a))} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {top}
      <StepProgress step={3} total={3} label="Check" />
      <CheckStep
        draft={draft} owned={owned} recentGameIds={recentGameIds}
        questionsLeft={questions.length} adding={adding} error={error}
        onChange={next => change(d => ({ ...d, items: d.items.map(i => (i.id === next.id ? next : i)) }))}
        onBack={() => setChecking(false)}
        onAdd={add}
      />
    </div>
  );
}

// ── The modal ─────────────────────────────────────────────────────────────────

export function ImportModal() {
  const { importId } = useParams();
  const { onChanged } = useOutletContext<ImportModalContext>();
  const navigate = useNavigate();
  const userId = useUserId();
  /** The import just read, handed straight on so it isn't fetched back. */
  const [fresh, setFresh] = useState<{ id: string; draft: ImportDraft } | null>(null);

  // Which visit was closed, not just "closed": Bulk Import pressed again while
  // this slides away is a new visit, and opens afresh.
  const { key: visit } = useLocation();
  const [closed, setClosed] = useState<string | null>(null);
  const open = closed !== visit;
  const [busy, setBusy] = useState(false);
  // Let it slide away before its address, and so the whole modal, goes.
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => {
      // Bulk Import may have been pressed a moment ago, before this could be
      // cancelled. The router keeps each visit's key in the history entry.
      if ((window.history.state?.key ?? 'default') === visit) navigate('/app', { replace: true });
    }, CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open, visit, navigate]);
  const close = () => setClosed(visit);

  const [cancel, setCancel] = useState<Cancel | null>(null);
  /** Kept here, not in a step, so it stays up if the list finishes reading behind it. */
  const [asking, setAsking] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const throwAway = async () => {
    setAsking(false);
    const err = await cancel?.discard();
    setCancelError(err ?? null);
    if (!err) close();
  };
  const cancelOrAsk = () => { if (cancel?.ask) setAsking(true); else void throwAway(); };
  /** A tap outside, or a swipe down. */
  const dismiss = () => {
    if (busy) return;
    if (!cancel || cancel.saved) close(); else cancelOrAsk();
  };

  return (
    <>
      <Sheet open={open} onClose={dismiss} className="max-w-xl">
        <div className="shrink-0 sticky top-0 z-10 bg-neutral-900 flex items-center justify-between gap-3 px-5 pt-2 lg:pt-4 pb-2">
          <h2 className="min-w-0 font-heading text-xl text-white">Import Your Collection</h2>
          <div className="shrink-0 flex items-center gap-1">
            {cancel?.saved && <Button size="xs" variant="ghost" color="secondary" onClick={close}>Finish Later</Button>}
            {cancel && <Button size="xs" variant="ghost" color="secondary" onClick={cancelOrAsk}>Cancel</Button>}
            {!cancel && !busy && <button type="button" onClick={close} aria-label="Close" className="text-neutral-400 hover:text-white"><CloseIcon /></button>}
          </div>
        </div>
        <div className="px-5 pt-2 pb-5 flex flex-col gap-5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
          {cancelError && <Callout flavour="bad" onDismiss={() => setCancelError(null)}>{cancelError}</Callout>}
          {importId
            ? <OpenImport key={importId} id={importId} userId={userId} initial={fresh?.id === importId ? fresh.draft : null}
                setCancel={setCancel} setBusy={setBusy} onClose={close} onChanged={onChanged} />
            : (
              <>
                <StepProgress step={1} total={3} label="Your List or Photos" />
                <StartStep key={visit} userId={userId} setCancel={setCancel} onChanged={onChanged}
                  onRead={(id, draft) => { setFresh({ id, draft }); navigate(`/app/import/${id}`, { replace: true }); }} />
              </>
            )}
        </div>
      </Sheet>
      <ConfirmDialog
        open={asking && !!cancel}
        title="Throw this import away?"
        message="Your list or photos, and any answers you’ve given, will be deleted. Nothing in your collection changes."
        confirmLabel="Throw Away" cancelLabel="Keep Going"
        onConfirm={() => void throwAway()} onCancel={() => setAsking(false)}
      />
    </>
  );
}
