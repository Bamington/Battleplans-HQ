/**
 * LocationContentEditor.tsx — write or edit one news post, or one page.
 *
 * A modal: title, cover image, markdown body, and who can see it. Opened from
 * ManageLocationContent, which passes `kind` and `noun`. A post is published
 * or not, and has a date. A page has three states instead (Draft, Hidden,
 * Public: see ContentStatus) and no date.
 *
 * Nothing is written until Save. The cover is cropped locally and uploaded
 * only then, so an abandoned draft leaves nothing behind in storage. Attached
 * PDFs work the same way: Attach links the file at a placeholder address, and
 * Save uploads each one still linked in the text and swaps the real address in.
 *
 * The limits the database enforces are enforced here first, with the count on
 * screen: the title's length by the field, the body's words under the editor.
 *
 * A post's address is made from its title when it is first saved and never
 * changes, so the editor says so before that first save and shows the address
 * afterwards.
 *
 * USAGE:
 *   <LocationContentEditor
 *     open={editing !== undefined}
 *     onClose={() => setEditing(undefined)}
 *     locationId={location.id}
 *     item={editing}            // null = a new one
 *     onSaved={refresh}
 *   />
 */

import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Input from './Input';
import Button from './Button';
import Checkbox from './Checkbox';
import Select from './Select';
import BannerPicker, { type PendingBanner } from './BannerPicker';
import RichTextEditor from './RichTextEditor';
import { countWords } from './LocationProfileView';
import { friendlyError } from '../lib/errors';
import {
  CONTENT_MAX_WORDS, CONTENT_TITLE_MAX, CONTENT_FILE_ACCEPT, CONTENT_FILE_MAX_BYTES, PENDING_FILE_PREFIX,
  contentStatus, locationFileProblem, saveLocationContent, uploadLocationContentCover, uploadLocationFile,
  type ContentStatus, type LocationContentItem, type LocationContentKind,
} from '../lib/locationContent';

export interface LocationContentEditorProps {
  open: boolean;
  onClose: () => void;
  locationId: string;
  /** The item to edit, or null for a new one. */
  item: LocationContentItem | null;
  kind?: LocationContentKind;
  /** What to call one of these: "post" (the default) or "page". */
  noun?: string;
  /** The address a saved item lives at, to show under the title. */
  hrefFor?: (slug: string) => string;
  /** Fires after a successful save. */
  onSaved?: (saved: { id: string; slug: string; published: boolean }) => void;
  /**
   * Replace the save. The gallery passes one that touches nothing; left out,
   * it uploads the cover and calls save_location_content.
   */
  save?: (draft: {
    title: string; body: string; published: boolean; listed: boolean; published_on: string;
    cover: PendingBanner | null | undefined;
  }) => Promise<{ id: string; slug: string; published: boolean }>;
}

/** What each state of a page means, said to the person choosing it. */
const STATUS_HELP: Record<ContentStatus, string> = {
  draft:  'Only your admins can see it.',
  hidden: 'Anyone with the link can read it, but it isn’t linked from your profile.',
  public: 'Anyone can read it, and it’s linked from your profile.',
};

/** YYYY-MM-DD in local time, for the date input. */
const toDateInput = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function LocationContentEditor({
  open, onClose, locationId, item, kind = 'post', noun = 'post', hrefFor, onSaved, save,
}: LocationContentEditorProps) {
  const [title,       setTitle]       = useState('');
  const [body,        setBody]        = useState('');
  const [published,   setPublished]   = useState(false);
  const [listed,      setListed]      = useState(true);
  const [publishedOn, setPublishedOn] = useState('');
  // undefined = untouched, PendingBanner = new cover to upload, null = remove it.
  const [cover,       setCover]       = useState<PendingBanner | null | undefined>(undefined);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  // Files attached since the modal opened, by the placeholder address each is
  // linked at; and the real address of any already uploaded by a save that
  // then failed, so trying again doesn't upload them twice.
  const pendingFiles  = useRef<Map<string, File>>(new Map());
  const uploadedFiles = useRef<Map<string, string>>(new Map());

  // Reset to the stored values each time it opens. Keyed on `open` and the
  // item's id: callers may rebuild `item` on every render, and resetting on a
  // new object would wipe what is being typed.
  useEffect(() => {
    if (!open) return;
    setTitle(item?.title ?? '');
    setBody(item?.body ?? '');
    setPublished(item?.published ?? false);
    setListed(item?.listed ?? true);
    setPublishedOn(toDateInput(item?.published_at));
    setCover(undefined);
    setError(null);
    pendingFiles.current  = new Map();
    uploadedFiles.current = new Map();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

  const words = countWords(body);
  const tooLong = words > CONTENT_MAX_WORDS;
  const Noun = noun[0].toUpperCase() + noun.slice(1);
  const isPage = kind === 'page';
  const status = contentStatus({ published, listed });

  function setStatus(next: ContentStatus) {
    setPublished(next !== 'draft');
    // A draft keeps whichever of the other two it would become.
    if (next !== 'draft') setListed(next === 'public');
  }

  function attachFile(file: File) {
    const problem = locationFileProblem(file);
    if (problem) return { error: problem };
    const href = `${PENDING_FILE_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pendingFiles.current.set(href, file);
    return { href };
  }

  /** Upload every attached file still linked in the text; return the text with real addresses. */
  async function withFilesUploaded(text: string): Promise<string> {
    let out = text;
    for (const [href, file] of pendingFiles.current) {
      if (!out.includes(href)) continue;
      let url = uploadedFiles.current.get(href);
      if (!url) {
        url = await uploadLocationFile(locationId, file);
        uploadedFiles.current.set(href, url);
      }
      out = out.split(href).join(url);
    }
    if (out.includes(PENDING_FILE_PREFIX)) {
      throw new Error('One of the attached files is missing. Remove its link and attach the file again.');
    }
    return out;
  }

  async function handleSave() {
    setError(null);
    if (!title.trim()) { setError(`Please give your ${noun} a title.`); return; }
    if (tooLong) {
      setError(`Your ${noun} is ${words.toLocaleString()} words. Please trim it to ${CONTENT_MAX_WORDS.toLocaleString()} or fewer.`);
      return;
    }
    if (published && words === 0) { setError('Write something before publishing.'); return; }

    setSaving(true);
    try {
      const saved = save
        ? await save({ title, body, published, listed, published_on: isPage ? '' : publishedOn, cover })
        : await (async () => {
            let coverUrl    = item?.cover_url ?? null;
            let coverAspect = item?.cover_aspect ?? null;
            if (cover) {
              coverUrl    = await uploadLocationContentCover(locationId, cover.blob);
              coverAspect = cover.aspect;
            } else if (cover === null) {
              coverUrl = null; coverAspect = null;
            }
            const bodyToSave = await withFilesUploaded(body);
            return saveLocationContent(locationId, item?.id ?? null, {
              title, body: bodyToSave, published, listed, published_on: isPage ? '' : publishedOn, cover_url: coverUrl, cover_aspect: coverAspect,
            }, kind);
          })();
      onSaved?.(saved);
      onClose();
    } catch (e) {
      setError(friendlyError(e, `Couldn’t save your ${noun}. Please try again.`));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={saving ? () => {} : onClose} className="max-w-2xl">
      <div className="p-5 flex flex-col gap-4">
        <h1 className="font-heading text-white text-[19.8px] leading-7 tracking-[-0.5px]">
          {item ? `Edit ${noun}` : `New ${noun}`}
        </h1>

        {/* stopPropagation: React carries a submit up through the portal, and this
            editor may sit inside another form (the profile editor's Pages tab). */}
        <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); e.stopPropagation(); handleSave(); }}>
          <Input
            label="Title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            maxLength={CONTENT_TITLE_MAX}
            disabled={saving}
            required
            helperText={item
              ? (hrefFor ? `Lives at ${hrefFor(item.slug)} — the address stays the same if you rename it.` : undefined)
              : `Its web address is made from this title when you first save, and doesn’t change afterwards.`}
          />

          <BannerPicker
            label="Cover image"
            currentUrl={item?.cover_url}
            currentAspect={item?.cover_aspect}
            minAspect={16 / 9}
            hint={`Optional. Shown at the top of the ${noun} and when it’s shared.`}
            onChange={setCover}
            disabled={saving}
          />

          <div className="flex flex-col gap-2">
            <p className="font-body text-sm font-medium text-white">{Noun}</p>
            <RichTextEditor value={body} onChange={setBody} allowLinks attachAccept={CONTENT_FILE_ACCEPT} onAttachFile={attachFile} placeholder={isPage ? 'What should this page say?' : 'What’s the news?'} />
            <div className="flex items-start justify-between gap-3">
              <p className="font-body text-xs text-gray-400">
                Attach a PDF with the paperclip, up to {CONTENT_FILE_MAX_BYTES / 1024 / 1024} MB each. It’s uploaded when you save.
              </p>
              <p className={`font-body text-xs shrink-0 ${tooLong ? 'text-red-400' : 'text-gray-400'}`}>
                {words.toLocaleString()}/{CONTENT_MAX_WORDS.toLocaleString()} words
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1">
              {isPage ? (
                <Select
                  label="Visibility"
                  value={status}
                  disabled={saving}
                  onChange={e => setStatus(e.target.value as ContentStatus)}
                  options={[
                    { value: 'draft',  label: 'Draft' },
                    { value: 'hidden', label: 'Hidden' },
                    { value: 'public', label: 'Public' },
                  ]}
                  helperText={STATUS_HELP[status]}
                />
              ) : (
                <Checkbox
                  label="Published"
                  helperText="Off, it’s a draft only your admins can see. On, it appears on your page."
                  checked={published}
                  disabled={saving}
                  onChange={e => setPublished(e.target.checked)}
                />
              )}
            </div>
            {!isPage && (
              <div className="sm:w-48">
                <Input
                  label="Date"
                  type="date"
                  value={publishedOn}
                  onChange={e => setPublishedOn(e.target.value)}
                  disabled={saving}
                  helperText="Leave blank for today."
                />
              </div>
            )}
          </div>

          {error && <p className="font-body text-sm text-red-400">{error}</p>}

          <div className="flex gap-3">
            <Button type="button" variant="outline" color="secondary" className="flex-1" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={saving || tooLong}>
              {saving ? 'Saving…' : published ? (item?.published ? 'Save' : 'Publish') : 'Save draft'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
