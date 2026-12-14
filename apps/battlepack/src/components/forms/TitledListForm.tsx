/**
 * TitledListForm.tsx — the right panel for categories that are a list of
 * titled entries.
 *
 * Prizes and Resources are the same shape: a named thing with a few words about
 * it, repeated. Resources adds a link. That difference is one registry flag —
 * `hasUrl` — rather than a second component, exactly as SectionForm serves
 * every prose category from one file.
 *
 * WHY A LIST AND NOT PROSE. Prizes was a single markdown field, which meant
 * "Best General, Best Painted, and a wooden spoon" was one paragraph the
 * document could not lay out, count, or ever do anything with. Three prizes are
 * three things; storing them as three things is what lets the document render
 * them as three.
 *
 * The title is plain text — it is a label, and bold-italic inside one is noise.
 * The description is markdown, because it routinely wants a list or a link and
 * the platform's other prose fields all are.
 *
 * Stored as `{ items: [{ title, description, url? }] }` on the category's jsonb.
 *
 * RESOURCES CAN ALSO POINT AT PAGES. A club writes its hobby standards once,
 * as a page on its profile; an event that plays by them picks that page here
 * rather than pasting a copy that goes stale. The pick is kept as
 * `pages: [id]` beside `items` and read back live — see LinkedPage in
 * packs.ts. Offered only when the host club or the venue has published pages.
 */

import { useRef, useState } from 'react';
import {
  Button, PanelSection, EditableListItem, Input, MultiSelectDropdown, RichTextEditor,
  AddCircle, friendlyError,
} from '@battleplans/ui';
import type { CategoryFormProps } from '../../registry/categories';
import { CATEGORY_BY_KEY } from '../../registry/categories';
import { linkedPages, readLinkedPageIds, saveCategoryContent } from '../../lib/packs';
import type { LinkedPage } from '../../lib/packs';
import { useDebouncedSave } from '../../hooks/useDebouncedSave';
import type { SaveSection } from './SectionForm';

export interface TitledListItem {
  title: string;
  description: string;
  /** Only collected when the category's registry entry sets `hasUrl`. */
  url?: string;
}

/** Read whatever is stored, tolerating the empty and legacy-prose cases. */
export function readTitledList(content: unknown): TitledListItem[] {
  const value = content as { items?: TitledListItem[]; body?: string } | null | undefined;
  if (Array.isArray(value?.items)) return value.items;
  // Prizes was one markdown field before this form existed. Keep the words as a
  // single untitled entry the organiser can split up, rather than dropping work
  // on the floor because the shape changed underneath them.
  if (value?.body?.trim()) return [{ title: '', description: value.body.trim() }];
  return [];
}

/**
 * True when an entry is worth publishing.
 *
 * A title OR a description, not a title specifically. Prizes was a single
 * markdown field before this form existed, and real packs have prose in it —
 * that reads back as one untitled entry, and demanding a title would flip a
 * category those packs had already completed back to incomplete and block
 * publishing on content nobody had touched.
 */
export const titledListFilled = (items: TitledListItem[]) =>
  items.some(i => i.title.trim() || i.description.trim());

/** An entry with nothing in any field is not a prize: never stored. */
const keepFilled = (items: TitledListItem[]) =>
  items.filter(i => i.title.trim() || i.description.trim() || i.url?.trim());

/** The row's whole content, or null when there is nothing left to keep. */
const contentOf = (items: TitledListItem[], pageIds: string[]) => {
  const kept = keepFilled(items);
  if (!kept.length && !pageIds.length) return null;
  return { items: kept, ...(pageIds.length ? { pages: pageIds } : {}) };
};

/**
 * What a page is called in the picker. The location is named only when two
 * pages on offer share a title, which is the one time it is needed to tell
 * a club's "House Rules" from the store's.
 */
const pageLabel = (page: LinkedPage, all: LinkedPage[]) =>
  all.some(p => p.id !== page.id && p.title === page.title)
    ? `${page.title} (${page.location_name})`
    : page.title;

const TitledListForm = ({
  pack, rows, pages, categoryKey, reload, save: saveFn = saveCategoryContent,
}: CategoryFormProps & { save?: SaveSection }) => {
  const definition = CATEGORY_BY_KEY[categoryKey];
  const stored = readTitledList(rows[categoryKey]?.content);

  // Pages are Resources' alone, and only when there are some to offer.
  const pageOptions = categoryKey === 'resources' ? pages ?? [] : [];
  const pageIds = readLinkedPageIds(rows[categoryKey]?.content);
  // The items' debounced save must carry the pages along, and must read the
  // ids as they are when it FIRES, not as they were when typing began.
  const pageIdsRef = useRef(pageIds);
  pageIdsRef.current = pageIds;

  const { value: items, setValue: setItems, state } = useDebouncedSave<TitledListItem[]>(
    stored,
    async next => {
      // Blank entries are dropped rather than published as empty rows.
      await saveFn(pack.id, categoryKey, contentOf(next, pageIdsRef.current));
      await reload();
    },
  );

  const chosenPages = linkedPages(rows[categoryKey]?.content, pageOptions);

  const [pageError, setPageError] = useState('');

  /** Saved the moment it changes, like every picker in the editor. */
  const setPages = async (labels: string[]) => {
    const before = pageIdsRef.current;
    setPageError('');
    const ids = labels
      .map(label => pageOptions.find(p => pageLabel(p, pageOptions) === label)?.id)
      .filter((id): id is string => Boolean(id));
    pageIdsRef.current = ids;
    try {
      await saveFn(pack.id, categoryKey, contentOf(items, ids));
      await reload();
    } catch (e) {
      pageIdsRef.current = before;
      setPageError(friendlyError(e, 'Couldn’t save the pages for this event.'));
    }
  };

  const update = (index: number, patch: Partial<TitledListItem>) =>
    setItems(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
  };

  const noun = definition?.itemNoun ?? 'item';

  return (
    <PanelSection
      title={definition?.label ?? 'List'}
      action={state === 'saving' ? 'Saving…' : state === 'error' ? 'Not saved' : ''}
    >

      {definition?.formHint && (
        <p className="font-body text-xs text-gray-400">{definition.formHint}</p>
      )}

      {pageOptions.length > 0 && (
        <MultiSelectDropdown
          label="Club and store pages"
          placeholder="None"
          helperText="Pages written in Manage Pages, such as hobby standards. The event links to the page, so it always shows the current version."
          options={pageOptions.map(p => pageLabel(p, pageOptions))}
          selected={chosenPages.map(p => pageLabel(p, pageOptions))}
          onChange={labels => { void setPages(labels); }}
        />
      )}
      {pageError && <p role="alert" className="font-body text-xs text-red-400">{pageError}</p>}

      {items.length === 0 && (
        <p className="font-body text-sm text-gray-500">
          Nothing here yet. Add one {noun} at a time.
        </p>
      )}

      {items.map((item, index) => (
        <EditableListItem
          key={index}
          index={index}
          count={items.length}
          removeLabel={`Remove ${noun} ${index + 1}`}
          onMove={delta => move(index, delta)}
          onRemove={() => setItems(items.filter((_, i) => i !== index))}
          header={
            <Input
              size="sm"
              placeholder={definition?.placeholder ?? 'Best General'}
              value={item.title}
              onChange={e => update(index, { title: e.target.value })}
            />
          }
        >
          <RichTextEditor
            value={item.description}
            onChange={description => update(index, { description })}
            placeholder="A few words about it."
          />

          {definition?.hasUrl && (
            <Input
              size="sm"
              type="url"
              inputMode="url"
              placeholder="https://… (optional)"
              value={item.url ?? ''}
              onChange={e => update(index, { url: e.target.value })}
            />
          )}
        </EditableListItem>
      ))}

      <Button
        size="sm"
        variant="outline"
        className="w-full"
        leftIcon={<AddCircle className="w-4 h-4" />}
        onClick={() => setItems([...items, { title: '', description: '' }])}
      >
        Add {noun.charAt(0).toUpperCase()}{noun.slice(1)}
      </Button>
    </PanelSection>
  );
};

export default TitledListForm;
