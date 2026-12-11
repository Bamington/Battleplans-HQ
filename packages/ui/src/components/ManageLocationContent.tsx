/**
 * ManageLocationContent.tsx — a store or club admin's list of what they've written.
 *
 * A modal listing every news post the location has, drafts included, newest
 * first, with a button to write another. Each row opens the editor, links to
 * the post where readers see it, or deletes it (asked twice — a post's address
 * may already be out in the world).
 *
 * Pass kind="page" (with title and noun to match) and it manages pages
 * instead: the same list, in the order the admin chose rather than by date,
 * with Up and Down on each row to change it.
 *
 * Pass `embedded` and the same list renders in place, with no modal, heading
 * or Done of its own: the profile editor's Pages tab is that. The page editor
 * still opens as a modal, over whatever holds the list.
 *
 * The reads and writes can be replaced through `source`, which is how the
 * gallery shows it without a database.
 *
 * USAGE:
 *   <ManageLocationContent
 *     open={managingNews}
 *     onClose={() => setManagingNews(false)}
 *     location={{ id, name, slug }}
 *     hrefFor={slug => locationPostPath(location.slug, slug)}
 *   />
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Button from './Button';
import Badge from './Badge';
import LocationContentEditor, { type LocationContentEditorProps } from './LocationContentEditor';
import AddCircle from '../icons/AddCircle';
import Pen2 from '../icons/Pen2';
import ExternalLink from '../icons/ExternalLink';
import TrashBinMinimalistic from '../icons/TrashBinMinimalistic';
import AltArrowUp from '../icons/AltArrowUp';
import AltArrowDown from '../icons/AltArrowDown';
import { friendlyError } from '../lib/errors';
import {
  contentStatus, deleteLocationContent, excerptOf, formatContentDate, listLocationContentForAdmin, moveLocationContent,
  type LocationContentItem, type LocationContentKind,
} from '../lib/locationContent';

export interface ManageLocationContentProps {
  open: boolean;
  onClose: () => void;
  location: { id: string; name: string; slug: string | null };
  kind?: LocationContentKind;
  /** The modal's heading: "News" (the default) or "Pages". */
  title?: string;
  /** What to call one of them: "post" (the default) or "page". */
  noun?: string;
  /** Where readers see a published item. Omit and rows have no View link. */
  hrefFor?: (slug: string) => string;
  /**
   * Render the list in place rather than in its own modal: no heading, no
   * Done. `open` still says when to load, and `onClose` is unused.
   */
  embedded?: boolean;
  /** Replace the database — for the gallery. */
  source?: {
    list: () => Promise<LocationContentItem[]>;
    remove: (id: string) => Promise<void>;
    /** Pages only. Left out, the demo's rows can't be reordered. */
    move?: (id: string, up: boolean) => Promise<void>;
    save: NonNullable<LocationContentEditorProps['save']>;
  };
}

export default function ManageLocationContent({
  open, onClose, location, kind = 'post', title = 'News', noun = 'post', hrefFor, embedded = false, source,
}: ManageLocationContentProps) {
  // undefined = loading
  const [items,    setItems]    = useState<LocationContentItem[] | undefined>(undefined);
  const [error,    setError]    = useState<string | null>(null);
  // undefined = editor closed, null = a new one, an item = editing it.
  const [editing,  setEditing]  = useState<LocationContentItem | null | undefined>(undefined);
  // The row whose Delete has been pressed once.
  const [confirm,  setConfirm]  = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  // The row being moved, so its buttons can't be pressed twice.
  const [moving,   setMoving]   = useState<string | null>(null);
  const isPage = kind === 'page';

  // Callers rebuild `source` on every render. Reading it through a ref means
  // a reload always asks the CURRENT one, without its identity being a reason
  // to reload.
  const sourceRef = useRef(source);
  sourceRef.current = source;

  const load = useCallback(async () => {
    setError(null);
    try {
      const src = sourceRef.current;
      setItems(await (src ? src.list() : listLocationContentForAdmin(location.id, kind)));
    } catch (e) {
      setItems([]);
      setError(friendlyError(e, `Couldn’t load your ${noun}s. Close this and try again.`));
    }
  }, [location.id, kind, noun]);

  useEffect(() => {
    if (!open) return;
    setItems(undefined); setConfirm(null); setEditing(undefined);
    void load();
  }, [open, load]);

  async function remove(id: string) {
    setDeleting(true); setError(null);
    try {
      const src = sourceRef.current;
      await (src ? src.remove(id) : deleteLocationContent(id));
      setConfirm(null);
      await load();
    } catch (e) {
      setError(friendlyError(e, `Couldn’t delete that ${noun}. Please try again.`));
    } finally {
      setDeleting(false);
    }
  }

  async function move(id: string, up: boolean) {
    setMoving(id); setError(null);
    try {
      const src = sourceRef.current;
      await (src ? src.move?.(id, up) : moveLocationContent(id, up));
      if (src) await new Promise(r => setTimeout(r, 0));  // let a caller's own state settle
      await load();
    } catch (e) {
      setError(friendlyError(e, `Couldn’t move that ${noun}. Please try again.`));
    } finally {
      setMoving(null);
    }
  }

  const newButton = (
    <Button size="sm" leftIcon={<AddCircle className="w-4 h-4" />} onClick={() => setEditing(null)} className="shrink-0">
      New {noun}
    </Button>
  );

  const list = (
    <>
          {error && <p className="font-body text-sm text-red-400">{error}</p>}

          {items === undefined ? (
            <p className="py-8 text-center font-body text-sm text-gray-400">Loading…</p>
          ) : items.length === 0 ? (
            <p className="font-body text-sm text-gray-400 bg-gray-900 border border-gray-700 rounded-lg px-4 py-6 text-center">
              {isPage
                ? 'Nothing yet. Write your first page and it will be linked from your profile once it’s public.'
                : `Nothing yet. Write your first ${noun} and it will appear on your page once it’s published.`}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {items.map((item, i) => (
                <li key={item.id} className="flex flex-col gap-2 p-3 bg-gray-800/60 border border-gray-700 rounded-lg">
                  <div className="flex items-start gap-3">
                    <div className="flex flex-col flex-1 min-w-0 gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base text-white leading-6 break-words">{item.title}</span>
                        {contentStatus(item) === 'draft'
                          ? <Badge variant="outline" color="gray">Draft</Badge>
                          : contentStatus(item) === 'hidden'
                            ? <Badge variant="outline" color="warning">Hidden</Badge>
                            : <Badge color="success">{isPage ? 'Public' : 'Published'}</Badge>}
                      </div>
                      {!isPage && item.published_at && (
                        <span className="font-body text-xs text-gray-400">{formatContentDate(item.published_at)}</span>
                      )}
                      <span className="font-body text-sm text-gray-300 line-clamp-2">
                        {excerptOf(item.body ?? item.excerpt, 140) || 'Nothing written yet.'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="xs" variant="outline" color="secondary" leftIcon={<Pen2 className="w-3.5 h-3.5" />} onClick={() => setEditing(item)}>
                      Edit
                    </Button>
                    {hrefFor && (
                      <Button size="xs" variant="outline" color="secondary" href={hrefFor(item.slug)} external rightIcon={<ExternalLink className="w-3.5 h-3.5" />}>
                        {item.published ? 'View' : 'Preview'}
                      </Button>
                    )}
                    {isPage && items.length > 1 && (
                      <>
                        <Button size="xs" variant="outline" color="secondary" aria-label={`Move ${item.title} up`} leftIcon={<AltArrowUp className="w-3.5 h-3.5" />} disabled={i === 0 || moving !== null} onClick={() => move(item.id, true)}>
                          Up
                        </Button>
                        <Button size="xs" variant="outline" color="secondary" aria-label={`Move ${item.title} down`} leftIcon={<AltArrowDown className="w-3.5 h-3.5" />} disabled={i === items.length - 1 || moving !== null} onClick={() => move(item.id, false)}>
                          Down
                        </Button>
                      </>
                    )}
                    <span className="flex-1" />
                    {confirm === item.id ? (
                      <>
                        <span className="font-body text-xs text-gray-300">Delete it for good?</span>
                        <Button size="xs" variant="outline" color="secondary" onClick={() => setConfirm(null)} disabled={deleting}>Keep</Button>
                        <Button size="xs" color="danger" onClick={() => remove(item.id)} loading={deleting}>Delete</Button>
                      </>
                    ) : (
                      <Button size="xs" variant="ghost" color="danger" leftIcon={<TrashBinMinimalistic className="w-3.5 h-3.5" />} onClick={() => setConfirm(item.id)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

    </>
  );

  return (
    <>
      {embedded ? (
        <div className="flex flex-col gap-3">
          <div className="flex justify-end">{newButton}</div>
          {list}
        </div>
      ) : (
        <Modal open={open && editing === undefined} onClose={onClose} className="max-w-2xl">
          <div className="p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <h1 className="font-heading text-white text-[19.8px] leading-7 tracking-[-0.5px]">{title}</h1>
              <p className="font-body text-base text-gray-300 leading-6">
                {isPage
                  ? `${location.name}’s pages. Public ones are linked from its profile, in this order. Hidden ones can be read by anyone with the link. Drafts are only visible here.`
                  : `What ${location.name} has written for its page. Drafts are only visible here.`}
              </p>
            </div>
              {newButton}
            </div>
            {list}
            <Button variant="outline" color="secondary" onClick={onClose}>Done</Button>
          </div>
        </Modal>
      )}

      <LocationContentEditor
        open={open && editing !== undefined}
        onClose={() => setEditing(undefined)}
        locationId={location.id}
        item={editing ?? null}
        kind={kind}
        noun={noun}
        hrefFor={hrefFor}
        save={source?.save}
        // Next tick, so a caller's own state (the gallery's list) has settled.
        onSaved={() => { setTimeout(() => { void load(); }, 0); }}
      />
    </>
  );
}
