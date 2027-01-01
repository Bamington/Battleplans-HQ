/**
 * ComponentGallery.tsx — BattleBench Component Gallery (apps/battlebox)
 *
 * A living reference for every UI component in the app.
 * This page is a development tool only — not a screen users will see.
 *
 * HOW IT IS PUT TOGETHER:
 * The chrome (<GalleryShell>) and every demo for a shared @battleplans/ui
 * component (<SharedGallerySections>) live in packages/ui, so all three apps
 * show the same thing. This file only holds the sections for components that
 * live in apps/battlebox/src/components.
 *
 * ADDING A COMPONENT: when you create a component in this app, add a
 * <GallerySection> for it below showing every meaningful variant and state, and
 * add it to a page in LOCAL_PAGES — a section on no page is not shown at all. If the component belongs in packages/ui
 * instead, add its demo to packages/ui/src/gallery/SharedSections.tsx.
 *
 * A NOTE ON STUBBED DATA: BattleBox splits cleanly in two. The list rows and
 * filter controls are presentational — they take a row and render it, so the
 * demos below drive them with literal data and are fully truthful. The modals
 * that take an id (CollectionDetailModal, EditModelModal, ImageEditor, …) fetch
 * that record themselves, so without a session they show their loading and
 * error states. Each section says which it is.
 *
 * Navigate to this page at: http://localhost:5173/gallery
 */

import { useState } from 'react';
import {
  GalleryShell,
  GallerySection,
  GalleryNote,
  SharedGallerySections,
  SHARED_GALLERY_PAGES,
  Button,
  type GalleryPage,
} from '@battleplans/ui';
import { Widget2, Gallery, ListCheck, Shield, Bookmark, Filter, Pen2, AddCircle, MenuDots, Clipboard } from '@battleplans/ui';

import AppNavbar from '../components/AppNavbar';
import { BoxItem, BoxGridItem, BoxCardBody } from '../components/BoxItem';
import { ModelItem, ModelGridItem, ModelCardBody, CollectionThumb } from '../components/ModelItem';
import { PaintItem } from '../components/PaintItem';
import { PaintPackItem } from '../components/PaintPackItem';
import { PaintPackDetailModal } from '../components/PaintPackDetailModal';
import { PaintPackFilterSheet } from '../components/PaintPackFilterSheet';
import { ModelFilterSheet } from '../components/ModelFilterSheet';
import { CollectionFilterSheet } from '../components/CollectionFilterSheet';
import { KebabMenu } from '../components/KebabMenu';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ImageCarousel } from '../components/ImageCarousel';
import { ImageEditor } from '../components/ImageEditor';
import { GamePicker } from '../components/GamePicker';
import { CollectionPicker } from '../components/CollectionPicker';
import { AddCollectionModal } from '../components/AddCollectionModal';
import { ImportQuestionCard } from '../components/ImportQuestionCard';
import { ImportRow } from '../components/ImportRow';
import { ProgressBar } from '../components/ProgressBar';
import type { ImportItem, ImportQuestion } from '../lib/collectionImport';
import { SuggestionRow, SuggestContentsModal } from '../components/SuggestContentsModal';
import type { Suggestion } from '../components/SuggestContentsModal';
import { AddModelModal } from '../components/AddModelModal';
import { AddModelsToCollectionModal } from '../components/AddModelsToCollectionModal';
import { AddPaintRecipeModal } from '../components/AddPaintRecipeModal';
import { AddPaintsToRecipeModal } from '../components/AddPaintsToRecipeModal';
import { CollectionDetailModal } from '../components/CollectionDetailModal';
import { ModelDetailModal } from '../components/ModelDetailModal';
import { EditCollectionModal } from '../components/EditCollectionModal';
import { EditModelModal } from '../components/EditModelModal';
import { EditPaintModal } from '../components/EditPaintModal';
import { EditRecipeModal } from '../components/EditRecipeModal';
import { Section, Accordion, Chip, DateRange, GameMultiSelect } from '../components/filterControls';
import { PickRow, ExistingPaintPicker, CloseIcon, CheckIcon, ChevronIcon } from '../components/paintPickerBits';
import { EMPTY_MODEL_FILTERS, EMPTY_COLLECTION_FILTERS, EMPTY_RECIPE_FILTERS } from '../hooks/useCollection';
import type {
  CollectionBox, CollectionModel, ModelFilters, CollectionFilters, PaintRef, ModelRecipeGroup, RecipeSummary, RecipeFilters,
} from '../hooks/useCollection';
import { RecipeFilterSheet } from '../components/RecipeFilterSheet';
import { RecipeItem, RecipeGridItem, RecipeCardBody } from '../components/RecipeItem';
import { PhotoFinder } from '../components/PhotoFinder';
import { ShoppingListItem } from '../components/ShoppingListItem';
import { DeskItem } from '../components/DeskItem';
import { AddToDeskModal } from '../components/AddToDeskModal';
import { MarkPaintedModal } from '../components/MarkPaintedModal';
import { ShareModal } from '../components/ShareModal';
import { PainterField } from '../components/PainterField';
import { Switch } from '../components/Switch';
import { FriendModelModal } from '../components/FriendModelModal';
import { PAINTED_BY_ME, painterLine, type PainterValue } from '../lib/painters';
import type { FriendModelPayload } from '../lib/sharing';
import type { Opponent } from '@battleplans/ui';
import { ShoppingItemModal } from '../components/ShoppingItemModal';
import type { ShoppingItem } from '../hooks/useShoppingList';
import type { PendingPhoto, WebImage } from '../lib/imageSearch';
import type { PaintPack, LibraryPaint } from '../hooks/usePaintPacks';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — path contains spaces, TS path resolver struggles but Vite handles fine
import GAME_ICON from '../../../../packages/ui/src/assets/games/icons/blood-bowl.png';

// ── Demo data ────────────────────────────────────────────────────────────────

const PHOTO_A = 'https://images.unsplash.com/photo-1608889175123-8ee362201f81?w=600';
const PHOTO_B = 'https://images.unsplash.com/photo-1611996575749-79a3a250f79e?w=600';

const DEMO_BOX: CollectionBox = {
  id: 'box-1',
  name: 'Leviathan Box Set',
  type: 'Box',
  includesString: 'Termagants ×20, Space Marine Captain ×1',
  game: { name: 'Warhammer 40,000', slug: 'warhammer-40k' },
  modelCount: 12,
  allPainted: false,
  allUnpainted: false,
  anyProgress: true,
  images: [PHOTO_A, PHOTO_B],
};

const DEMO_BOX_DONE: CollectionBox = {
  ...DEMO_BOX,
  id: 'box-2',
  name: 'Kill Team: Octarius',
  type: 'Collection',
  includesString: null,
  modelCount: 8,
  allPainted: true,
  allUnpainted: false,
  anyProgress: true,
  images: [PHOTO_B],
};

const DEMO_BOX_EMPTY: CollectionBox = {
  ...DEMO_BOX,
  id: 'box-3',
  name: 'Untouched Sprues',
  includesString: null,
  game: null,
  modelCount: 0,
  allPainted: false,
  allUnpainted: true,
  anyProgress: false,
  images: [],
};

const DEMO_MODEL: CollectionModel = {
  id: 'm-1',
  name: 'Space Marine Captain',
  status: 'Painted',
  count: 1,
  images: [PHOTO_A, PHOTO_B],
  game: { name: 'Warhammer 40,000', slug: 'warhammer-40k' },
  boxName: 'Leviathan Box Set',
  onDesk: false,
  startedPaintingDate: '2026-09-01',
};

const DEMO_MODEL_SHARED_FOR: CollectionModel = {
  id: 'm-s1', name: 'Ork Warboss', status: 'Painted', count: 1, images: [PHOTO_B],
  game: { name: 'Warhammer 40,000', slug: 'warhammer-40k' }, boxName: null, onDesk: false, startedPaintingDate: null,
  shared: { ownerId: 'u-2', direction: 'painted_by_viewer', ownerName: 'Priya' },
};

const DEMO_MODEL_SHARED_BY: CollectionModel = {
  ...DEMO_MODEL_SHARED_FOR, id: 'm-s2', name: 'Blood Bowl Lineman', status: 'Partially Painted', images: [],
  game: { name: 'Blood Bowl', slug: 'blood-bowl' },
  shared: { ownerId: 'u-3', direction: 'painted_for_viewer', ownerName: '@sam' },
};

const DEMO_PEOPLE: Opponent[] = [
  { id: 'op-1', name: 'Marcus' },
  { id: 'op-2', name: 'Priya', linkedUserId: 'u-2', isFriend: true },
  { id: null,   name: 'Jordan', linkedUserId: 'u-4', isFriend: true },
];

const DEMO_FRIEND_MODEL: FriendModelPayload = {
  direction: 'painted_by_viewer',
  owner: { id: 'u-2', handle: 'priya', avatar_path: null },
  item: {
    id: 'm-s1', name: 'Ork Warboss', status: 'Painted', count: 1, painted_date: '2026-10-30',
    started_painting_date: '2026-10-02', on_desk: false, painting_notes: 'Glazed the skin twice.',
    lore_name: null, lore_description: null, image_path: null, game: { name: 'Warhammer 40,000', slug: 'warhammer-40k' },
    images: [], recipes: [], direct_paints: [], included_in: [],
    painted_by_me: false, painter_name: 'Bam', painted_for_name: null,
  },
};

const DEMO_MODEL_WIP: CollectionModel = {
  id: 'm-2',
  name: 'Termagants',
  status: 'Partially Painted',
  count: 20,
  images: [PHOTO_B],
  game: { name: 'Warhammer 40,000', slug: 'warhammer-40k' },
  boxName: 'Leviathan Box Set',
  onDesk: true,
  startedPaintingDate: '2026-10-02',
};

const DEMO_MODEL_BARE: CollectionModel = {
  id: 'm-3',
  name: 'Ork Boyz',
  status: 'None',
  count: 10,
  images: [],
  game: null,
  boxName: null,
  onDesk: false,
  startedPaintingDate: null,
};

/** Desk models at different stages: a fresh one, one primed, one at the last
 *  step (Partially Painted — only Mark Painted left). */
const DEMO_DESK: CollectionModel[] = [
  { ...DEMO_MODEL_WIP, id: 'd-3' },
  { ...DEMO_MODEL_BARE, id: 'd-2', name: 'Kill Team Kommandos', status: 'Primed', images: [PHOTO_A],
    game: { name: 'Kill Team', slug: 'kill-team' }, onDesk: true, startedPaintingDate: '2026-10-08' },
  { ...DEMO_MODEL_BARE, id: 'd-1', onDesk: true, startedPaintingDate: '2026-10-12' },
];

const DEMO_PAINTS: LibraryPaint[] = [
  { id: 1, name: 'Macragge Blue',    brand: 'Citadel', sub_brand: 'Base',  type: 'Base',   swatch: '#0d407f' },
  { id: 2, name: 'Mephiston Red',    brand: 'Citadel', sub_brand: 'Base',  type: 'Base',   swatch: '#960c0c' },
  { id: 3, name: 'Nuln Oil',         brand: 'Citadel', sub_brand: 'Shade', type: 'Shade',  swatch: '#14100e' },
  { id: 4, name: 'Speedpaint Grim Black', brand: 'Army Painter', sub_brand: null, type: 'Speedpaint', swatch: '#1c1c1c' },
];

/** A paint as it hangs off a model — note it carries the usage note and the
 *  owner id, which is what decides whether you may edit it. */
const DEMO_PAINT_REF: PaintRef = {
  hobbyItemId: 1,
  name: 'Macragge Blue',
  brand: 'Citadel',
  type: 'Paint',
  swatch: '#0d407f',
  note: 'Basecoat, two thin coats',
  ownerId: null,
};

const DEMO_RECIPE: ModelRecipeGroup = {
  id: 'stub-recipe-id',
  name: 'Ultramarines Blue',
  description: 'Base, wash, edge highlight.',
  paints: [
    DEMO_PAINT_REF,
    { hobbyItemId: 3, name: 'Nuln Oil', brand: 'Citadel', type: 'Paint', swatch: '#14100e', note: 'Recess shade', ownerId: null },
  ],
  images: [PHOTO_A],
};

/** Recipes as listed in the Recipes column: with photos and in use, a long
 *  paint list that overflows the swatch row, and a bare new recipe. */
const DEMO_RECIPE_SUMMARY: RecipeSummary = { ...DEMO_RECIPE, images: [PHOTO_A, PHOTO_B], modelCount: 3, createdAt: '2026-10-01T00:00:00Z' };
const DEMO_RECIPE_LONG: RecipeSummary = {
  id: 'rc-2',
  name: 'Blood Angels Red',
  description: 'Mephiston base, Carroburg wash, Evil Sunz layer, Wild Rider edge.',
  paints: ['#960c0c', '#4a1010', '#b81d1d', '#e0402a', '#f07a4a', '#ffd0a0', '#14100e', '#2b2b2b', '#c9c9c9', '#ffffff']
    .map((swatch, i) => ({ hobbyItemId: 100 + i, name: `Paint ${i + 1}`, brand: 'Citadel', type: 'Paint', swatch, note: null, ownerId: null })),
  images: [],
  modelCount: 1,
  createdAt: '2026-09-20T00:00:00Z',
};
const DEMO_RECIPE_EMPTY: RecipeSummary = {
  id: 'rc-3', name: 'Weathered Bone', description: null, paints: [], images: [], modelCount: 0,
  createdAt: '2026-10-10T00:00:00Z',
};

/** Shopping list items: plain, with notes + photo, and bought. */
const DEMO_SHOPPING: ShoppingItem[] = [
  { id: 'sh-1', title: 'Nuln Oil', category: 'paint', notes: null, imageUrl: null, bought: false, boughtAt: null, createdAt: '2026-10-08T00:00:00Z' },
  { id: 'sh-2', title: 'Leviathan Box Set', category: 'model', notes: 'Check the local store first — they had it for $20 less last month.', imageUrl: PHOTO_A, bought: false, boughtAt: null, createdAt: '2026-10-07T00:00:00Z' },
  { id: 'sh-3', title: 'Super glue', category: 'other', notes: 'The thin one', imageUrl: null, bought: true, boughtAt: '2026-10-08T01:00:00Z', createdAt: '2026-10-01T00:00:00Z' },
];

/** Web results as the image-search function returns them. */
const DEMO_WEB_RESULTS: WebImage[] = [PHOTO_A, PHOTO_B, PHOTO_A, PHOTO_B, PHOTO_A, PHOTO_B].map((url, i) => ({
  thumbnail: url, image: `${url}&r=${i}`, title: `Result ${i + 1}`, source: i % 2 ? 'warhammer.com' : 'ebay.co.uk', width: 600, height: 600,
}));

const DEMO_PACK: PaintPack = {
  id: 'pk-1',
  owner: null,
  name: 'Citadel Base Paints',
  description: 'The full Citadel Base range — the starting point for most schemes.',
  brand: 'Citadel',
  is_public: true,
  is_official: true,
  image_path: null,
  item_count: 34,
  added: false,
};

const DEMO_PACK_ADDED: PaintPack = {
  ...DEMO_PACK,
  id: 'pk-2',
  name: 'Speedpaint 2.0 Starter',
  description: 'Army Painter\'s contrast-style range.',
  brand: 'Army Painter',
  is_official: false,
  item_count: 12,
  added: true,
};

// ── Local nav ────────────────────────────────────────────────────────────────

/** This app's own gallery pages, listed before the shared ones. */
const DEMO_SUGGESTIONS: Suggestion[] = [
  { key: 'a', name: 'RX-78-2 Gundam', count: 1, selected: true, existing: null, useExisting: false },
  { key: 'b', name: 'Zaku II', count: 2, selected: false, existing: null, useExisting: false },
  { key: 'c', name: 'Char’s Zaku II', count: 1, selected: true, existing: { id: 'm1', name: 'Char’s Zaku II' }, useExisting: true },
  { key: 'd', name: 'Guncannon', count: 1, selected: true, existing: { id: 'm2', name: 'Guncannon' }, useExisting: false },
  { key: 'manual', name: '', count: 1, selected: true, existing: null, useExisting: false },
];

/** One item of each sort the importer meets. Lines are 1-based. */
const IMPORT_LINES = ['Boyz x20', 'SM Capt', 'SM Intercessors x10 - painted', 'Leviathan box set'];
const IMPORT_ITEM: ImportItem = {
  id: 'i1', line: 1, kind: 'model', name: 'Boyz', count: 20, gameId: 'g40k', gameName: 'Warhammer 40,000', gameBasis: 'guessed',
  collection: null, collectionBasis: 'unknown', collectionIsProduct: false, status: null, purchaseDate: null, paintedDate: null, include: true,
};
const DEMO_IMPORT_ITEMS: ImportItem[] = [
  IMPORT_ITEM,
  { ...IMPORT_ITEM, id: 'i2', line: 2, name: 'Space Marine Captain', count: 1, collection: 'Leviathan', collectionBasis: 'guessed' },
  { ...IMPORT_ITEM, id: 'i3', line: 3, name: 'Space Marine Intercessors', count: 10, gameBasis: 'stated', status: 'Painted' },
  { ...IMPORT_ITEM, id: 'i4', line: 4, kind: 'box', name: 'Leviathan', count: 1, gameId: null, gameName: null, gameBasis: 'unknown', include: false },
];
const DEMO_IMPORT_QUESTIONS: ImportQuestion[] = [
  { key: 'q1', kind: 'shorthand', items: DEMO_IMPORT_ITEMS.slice(1, 3), written: 'SM', guess: 'Space Marine' },
  { key: 'q2', kind: 'owned', items: DEMO_IMPORT_ITEMS.slice(0, 2) },
  { key: 'q3', kind: 'game-guess', items: DEMO_IMPORT_ITEMS.slice(0, 3), guess: 'Warhammer 40,000', guessId: 'g40k' },
  { key: 'q4', kind: 'game', items: DEMO_IMPORT_ITEMS.slice(0, 3) },
  { key: 'q5', kind: 'game', items: DEMO_IMPORT_ITEMS.slice(3), written: 'Warhamer' },
  { key: 'q6', kind: 'collection-guess', items: DEMO_IMPORT_ITEMS.slice(0, 2), guess: 'Leviathan' },
  { key: 'q7', kind: 'status', items: DEMO_IMPORT_ITEMS.slice(0, 2) },
];
/** The same, read from photos. */
const DEMO_PHOTO_ITEMS: ImportItem[] = [
  { ...IMPORT_ITEM, id: 'p1', line: 1, kind: 'box', name: 'Leviathan', count: 1, gameBasis: 'stated', cover: true },
  { ...IMPORT_ITEM, id: 'p2', line: 2, name: 'Green dragon on a rock', nameGuessed: true, count: 1, gameId: null, gameName: null, gameBasis: 'unknown', cover: false },
  { ...IMPORT_ITEM, id: 'p3', line: 3, kind: 'box', name: 'Leviathan', count: 1, gameBasis: 'stated', cover: true },
];
const DEMO_PHOTO_QUESTIONS: ImportQuestion[] = [
  { key: 'p1', kind: 'repeat', items: [DEMO_PHOTO_ITEMS[0], DEMO_PHOTO_ITEMS[2]] },
  { key: 'p2', kind: 'game', items: DEMO_PHOTO_ITEMS.slice(0, 2) },
  { key: 'p3', kind: 'game-guess', items: DEMO_PHOTO_ITEMS.slice(0, 2), guess: 'Warhammer 40,000', guessId: 'g40k' },
];
const demoPhoto = (i: ImportItem) => DEMO_WEB_RESULTS[i.line % DEMO_WEB_RESULTS.length].thumbnail;

const LOCAL_PAGES: GalleryPage[] = [
  {
    slug: 'collection',
    label: 'Collection',
    nav: [
      { href: '#nav-navbar',              label: 'Navbar',                icon: <Widget2 className="w-5 h-5" /> },
      { href: '#nav-box-item',            label: 'Box Item',              icon: <Bookmark className="w-5 h-5" /> },
      { href: '#nav-model-item',          label: 'Model Item',            icon: <Shield className="w-5 h-5" /> },
      { href: '#nav-collection-thumb',    label: 'Collection Thumb',      icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-painter-field',       label: 'Painter Field',         icon: <Pen2 className="w-5 h-5" /> },
      { href: '#nav-friend-model',        label: 'Friend Model',          icon: <Bookmark className="w-5 h-5" /> },
      { href: '#nav-recipe-item',         label: 'Recipe Item',           icon: <Clipboard className="w-5 h-5" /> },
      { href: '#nav-shopping-list',       label: 'Shopping List',         icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-painting-desk',       label: 'Painting Desk',         icon: <Pen2 className="w-5 h-5" /> },
      { href: '#nav-paint-item',          label: 'Paint Item',            icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-paint-pack-item',     label: 'Paint Pack Item',       icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-paint-pack-detail',   label: 'Paint Pack Detail',     icon: <Bookmark className="w-5 h-5" /> },
      { href: '#nav-image-carousel',      label: 'Image Carousel',        icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-kebab-menu',          label: 'Kebab Menu',            icon: <MenuDots className="w-5 h-5" /> },
      { href: '#nav-filter-controls',     label: 'Filter Controls',       icon: <Filter className="w-5 h-5" /> },
      { href: '#nav-paint-picker-bits',   label: 'Paint Picker Bits',     icon: <Clipboard className="w-5 h-5" /> },
      { href: '#nav-import',              label: 'Import Question, Row & Progress', icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-pickers',             label: 'Game & Collection Pickers', icon: <Clipboard className="w-5 h-5" /> },
    ],
  },
  {
    slug: 'modals',
    label: 'Modals & Sheets',
    nav: [
      { href: '#nav-share-modal',         label: 'Share Modal',           icon: <AddCircle className="w-5 h-5" /> },
      { href: '#nav-confirm-dialog',      label: 'Confirm Dialog',        icon: <AddCircle className="w-5 h-5" /> },
      { href: '#nav-filter-sheets',       label: 'Filter Sheets',         icon: <Filter className="w-5 h-5" /> },
      { href: '#nav-image-editor',        label: 'Image Editor',          icon: <Pen2 className="w-5 h-5" /> },
      { href: '#nav-photo-finder',        label: 'Photo Finder',          icon: <Gallery className="w-5 h-5" /> },
      { href: '#nav-suggest-contents',    label: 'Suggest Contents',      icon: <ListCheck className="w-5 h-5" /> },
      { href: '#nav-add-modals',          label: 'Add Modals',            icon: <AddCircle className="w-5 h-5" /> },
      { href: '#nav-detail-modals',       label: 'Detail Modals',         icon: <Bookmark className="w-5 h-5" /> },
      { href: '#nav-edit-modals',         label: 'Edit Modals',           icon: <Pen2 className="w-5 h-5" /> },
    ],
  },
];

// ── Gallery page ─────────────────────────────────────────────────────────────

const ComponentGallery = () => {
  const [painter,        setPainter]        = useState<PainterValue>(PAINTED_BY_ME);
  const [friendModelOpen,setFriendModelOpen]= useState(false);
  const [suggestions,    setSuggestions]    = useState<Suggestion[]>(DEMO_SUGGESTIONS);
  const [suggestOpen,    setSuggestOpen]    = useState(false);
  const [packDetail,     setPackDetail]     = useState<PaintPack | null>(null);
  const [packFilterOpen, setPackFilterOpen] = useState(false);
  const [packBrands,     setPackBrands]     = useState<string[]>([]);
  const [modelFilters,   setModelFilters]   = useState<ModelFilters>(EMPTY_MODEL_FILTERS);
  const [modelFilterOpen,setModelFilterOpen]= useState(false);
  const [collFilters,    setCollFilters]    = useState<CollectionFilters>(EMPTY_COLLECTION_FILTERS);
  const [collFilterOpen, setCollFilterOpen] = useState(false);
  const [recipeFilters,  setRecipeFilters]  = useState<RecipeFilters>(EMPTY_RECIPE_FILTERS);
  const [recipeFilterOpen, setRecipeFilterOpen] = useState(false);
  const [confirmOpen,    setConfirmOpen]    = useState(false);
  const [game,           setGame]           = useState<string | null>(null);
  const [collection,     setCollection]     = useState<string | null>(null);

  // filterControls demo state
  const [chipOn,         setChipOn]         = useState(true);
  const [accordionOpen,  setAccordionOpen]  = useState(true);
  const [dateFrom,       setDateFrom]       = useState<string | null>('2026-01-01');
  const [dateTo,         setDateTo]         = useState<string | null>(null);
  const [pickedGames,    setPickedGames]    = useState<string[]>(['g-1']);
  const [pickRowOn,      setPickRowOn]      = useState(false);
  const [pickedPaints,   setPickedPaints]   = useState<number[]>([]);

  // Modals that self-fetch
  const [addCollectionOpen, setAddCollectionOpen] = useState(false);
  const [addModelOpen,      setAddModelOpen]      = useState(false);
  const [addToCollOpen,     setAddToCollOpen]     = useState(false);
  const [addRecipeOpen,     setAddRecipeOpen]     = useState(false);
  const [addPaintsOpen,     setAddPaintsOpen]     = useState(false);
  const [collDetailOpen,    setCollDetailOpen]    = useState(false);
  const [modelDetailOpen,   setModelDetailOpen]   = useState(false);
  const [editCollOpen,      setEditCollOpen]      = useState(false);
  const [editModelOpen,     setEditModelOpen]     = useState(false);
  const [editPaintOpen,     setEditPaintOpen]     = useState(false);
  const [editRecipeOpen,    setEditRecipeOpen]    = useState(false);
  const [createRecipeOpen,  setCreateRecipeOpen]  = useState(false);
  const [desk,              setDesk]              = useState<CollectionModel[]>(DEMO_DESK);
  const [deskFinishing,     setDeskFinishing]     = useState<CollectionModel | null>(null);
  const [addToDeskOpen,     setAddToDeskOpen]     = useState(false);
  const [shareKind,         setShareKind]         = useState<"model" | "box" | "recipe" | null>(null);
  const [shopping,          setShopping]          = useState<ShoppingItem[]>(DEMO_SHOPPING);
  const [shoppingEditing,   setShoppingEditing]   = useState<ShoppingItem | null>(null);

  // PhotoFinder demo state — one starting empty, one with picks and results.
  const [importItems, setImportItems] = useState(DEMO_IMPORT_ITEMS);
  const [photoItems, setPhotoItems] = useState(DEMO_PHOTO_ITEMS.slice(0, 2));
  const [finderEmpty,  setFinderEmpty]  = useState<PendingPhoto[]>([]);
  const [finderPicked, setFinderPicked] = useState<PendingPhoto[]>(() => DEMO_WEB_RESULTS.slice(0, 2)
    .map((image, i) => ({ id: `demo-${i}`, preview: image.thumbnail, source: { kind: 'web' as const, image } })));

  return (
    <GalleryShell appName="BattleBench" pages={[...LOCAL_PAGES, ...SHARED_GALLERY_PAGES]} backTo="/app">

      {/* Every @battleplans/ui component — see packages/ui/src/gallery/SharedSections.tsx */}
      <SharedGallerySections appName="BattleBench" />

      {/* ════════════════════════════════════════════════════════════════
          Everything below is a BattleBox-only component.
      ════════════════════════════════════════════════════════════════ */}

      <GallerySection id="nav-navbar" title="Navbar / Default">
        <div className="w-full rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700">
          <AppNavbar fixed={false} />
          <div className="h-24 bg-gray-50 dark:bg-gray-950 flex items-center justify-center">
            <p className="font-body text-sm text-gray-400">Page content sits beneath the navbar</p>
          </div>
        </div>
        <GalleryNote>
          Thin wrapper over the shared &lt;Navbar&gt; that supplies BattleBox's
          breadcrumb trail and its amber accent.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          BOX ITEM
          A collection or box in the Collections column. BoxCardBody is the
          shared inner layout; the list row and grid tile both wrap it.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-box-item" title="Box Item / List, Grid & Body">
        <div className="w-full flex flex-col gap-6">
          <div className="max-w-xl flex flex-col gap-2">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500">
              BoxItem — the list row
            </p>
            <BoxItem box={DEMO_BOX}       onClick={() => alert('Open collection')} />
            <BoxItem box={DEMO_BOX_DONE}  onClick={() => alert('Open collection')} />
            <BoxItem box={DEMO_BOX_EMPTY} />
          </div>

          <div className="max-w-2xl">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">
              BoxGridItem — the gallery tile
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <BoxGridItem box={DEMO_BOX}       onClick={() => alert('Open')} />
              <BoxGridItem box={DEMO_BOX_DONE}  onClick={() => alert('Open')} />
              <BoxGridItem box={DEMO_BOX_EMPTY} />
            </div>
          </div>

          <div className="max-w-xl rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">
              BoxCardBody — the shared inner layout
            </p>
            <BoxCardBody box={DEMO_BOX} />
          </div>
        </div>
        <GalleryNote>
          Three states worth seeing: in progress (some models painted), fully
          painted, and an empty box with no game and no photos — which falls back
          to the initials thumbnail. A box's carousel images are its own cover
          photos followed by one photo per member model.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          PAINTING DESK
          The desk card, the add-to-desk chooser, and the finish dialog.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-painting-desk" title="Painting Desk / Item, Add & Mark Painted">
        <div className="w-full flex flex-col gap-4">
          <div className="max-w-xl flex flex-col gap-1.5">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500">DeskItem — Next step advances the demo; Mark Painted opens the dialog</p>
            {desk.map(m => (
              <DeskItem
                key={m.id}
                model={m}
                onClick={() => alert('Open model')}
                onNextStep={next => setDesk(prev => prev.map(x => x.id === m.id ? { ...x, status: next } : x))}
                onMarkPainted={() => setDeskFinishing(m)}
                onRemove={() => setDesk(prev => prev.filter(x => x.id !== m.id))}
              />
            ))}
            <DeskItem model={{ ...DEMO_MODEL_BARE, id: 'd-static', name: 'Read-only (no handlers)', onDesk: true }} />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setAddToDeskOpen(true)}>Add to Desk</Button>
            <Button variant="outline" color="secondary" onClick={() => setDesk(DEMO_DESK)}>Reset demo</Button>
          </div>
        </div>
        <GalleryNote>
          DeskItem shows the four-step progress bar (Unpainted → Assembled →
          Primed → Partially Painted), the started date, and Next step / Mark
          Painted; at Partially Painted only Mark Painted is left. Remove from
          desk is in its ⋯ menu. AddToDeskModal's lists and MarkPaintedModal's
          save need a session, so here they show empty states / fail on save —
          they're shown for the layout. MarkPaintedModal defaults the date to
          today; its optional photo becomes the cover.
        </GalleryNote>
        <AddToDeskModal
          open={addToDeskOpen}
          onClose={() => setAddToDeskOpen(false)}
          userId={null}
          onAdded={() => {}}
          onNewModel={() => alert('Opens Add Model in desk mode')}
        />
        <MarkPaintedModal
          model={deskFinishing ? { id: deskFinishing.id, name: deskFinishing.name } : null}
          userId={null}
          onClose={() => setDeskFinishing(null)}
          onDone={() => {}}
        />
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          SHARE MODAL
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-share-modal" title="Share Modal">
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setShareKind("model")}>Share a model</Button>
          <Button variant="outline" color="secondary" onClick={() => setShareKind("box")}>Share a collection</Button>
          <Button variant="outline" color="secondary" onClick={() => setShareKind("recipe")}>Share a recipe</Button>
        </div>
        <GalleryNote>
          Three settings — Not shared, Anyone with the link, Public — saved the
          moment one is picked; with a link it shows Copy and (where the device
          has one) the native share sheet. It loads and saves by item id, so
          signed out with these stub ids it stays on its loading state; open it
          from a real model, collection or recipe to see it work. The public
          page it links to is /s/:code (SharedItemPage).
        </GalleryNote>
        <ShareModal kind={shareKind ?? "model"} itemId={shareKind ? "stub-item-id" : null} itemName="Leviathan Box Set" onClose={() => setShareKind(null)} />
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          SHOPPING LIST
          A row in the Shopping List column, and the item editor it opens.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-shopping-list" title="Shopping List / Item & Modal">
        <div className="w-full max-w-md flex flex-col gap-1.5">
          <p className="font-body text-xs text-gray-400 dark:text-gray-500">ShoppingListItem — tick the box, or click the row to open ShoppingItemModal</p>
          {shopping.map(i => (
            <ShoppingListItem
              key={i.id}
              item={i}
              onToggle={b => setShopping(prev => prev.map(x => x.id === i.id ? { ...x, bought: b, boughtAt: b ? new Date().toISOString() : null } : x))}
              onClick={() => setShoppingEditing(i)}
            />
          ))}
          <ShoppingListItem item={{ ...DEMO_SHOPPING[0], id: 'sh-static', title: 'Not clickable (no onClick)' }} />
        </div>
        <GalleryNote>
          States: a bare item, one with notes and a photo, and a bought item
          (dimmed, struck through) — one of each category, so all three
          category badges (Paint, Box/Model, Other) show. The tick box toggles without opening the row.
          The modal saves title/notes by id, so with these stub items Save fails
          and its photo editor shows empty — it's here for the layout. Its photo
          is ImageEditor with <code>kind="shopping"</code> and{' '}
          <code>max={'{1}'}</code>: one photo, “Replace” instead of “Add”, no
          cover star, and “Find a photo online” searching for the title.
        </GalleryNote>
        <ShoppingItemModal
          item={shoppingEditing}
          onClose={() => setShoppingEditing(null)}
          onChanged={() => {}}
          onDelete={item => { setShopping(prev => prev.filter(x => x.id !== item.id)); setShoppingEditing(null); }}
        />
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          RECIPE ITEM
          A paint recipe in the Recipes column. Same frame as Box/Model Item.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-recipe-item" title="Recipe Item / List, Grid & Body">
        <div className="w-full flex flex-col gap-6">
          <div className="max-w-xl flex flex-col gap-2">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500">RecipeItem — the list row</p>
            <RecipeItem recipe={DEMO_RECIPE_SUMMARY} onClick={() => alert('Open recipe')} />
            <RecipeItem recipe={DEMO_RECIPE_LONG}    onClick={() => alert('Open recipe')} />
            <RecipeItem recipe={DEMO_RECIPE_EMPTY} />
          </div>

          <div className="max-w-2xl">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">RecipeGridItem — the gallery tile</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <RecipeGridItem recipe={DEMO_RECIPE_SUMMARY} onClick={() => alert('Open')} />
              <RecipeGridItem recipe={DEMO_RECIPE_LONG}    onClick={() => alert('Open')} />
              <RecipeGridItem recipe={DEMO_RECIPE_EMPTY} />
            </div>
          </div>

          <div className="max-w-xl rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">RecipeCardBody — the shared inner layout</p>
            <RecipeCardBody recipe={DEMO_RECIPE_SUMMARY} />
          </div>
        </div>
        <GalleryNote>
          Three states: photographed and used on several models; a ten-paint
          recipe whose swatches overflow into “+2” with no photo (falls back to
          the name tile); and a brand-new recipe with no paints, photos or models
          — the swatch row and model badge drop out.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          MODEL ITEM
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-model-item" title="Model Item / List, Grid & Body">
        <div className="w-full flex flex-col gap-6">
          <div className="max-w-xl flex flex-col gap-2">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500">
              ModelItem — the list row
            </p>
            <ModelItem model={DEMO_MODEL}      onClick={() => alert('Open model')} />
            <ModelItem model={DEMO_MODEL_WIP}  onClick={() => alert('Open model')} />
            <ModelItem model={DEMO_MODEL_BARE} />
            <ModelItem model={DEMO_MODEL_SHARED_FOR} onClick={() => setFriendModelOpen(true)} />
            <ModelItem model={DEMO_MODEL_SHARED_BY}  onClick={() => setFriendModelOpen(true)} />
          </div>

          <div className="max-w-2xl">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">
              ModelGridItem — the gallery tile
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <ModelGridItem model={DEMO_MODEL}      onClick={() => alert('Open')} />
              <ModelGridItem model={DEMO_MODEL_WIP}  onClick={() => alert('Open')} />
              <ModelGridItem model={DEMO_MODEL_BARE} />
            </div>
          </div>

          <div className="max-w-xl rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">
              ModelCardBody — the shared inner layout
            </p>
            <ModelCardBody model={DEMO_MODEL} />
          </div>
        </div>
        <GalleryNote>
          Status drives the badge: Painted, Partially Painted, and None
          (unpainted) are shown here — Assembled and Primed are the other two. A
          model with several photos auto-rotates them in its thumbnail. The last
          two are friends' models credited to you (<code>shared</code>): "Painted
          for" when you painted it for them, "Painted by" when they painted it for
          you. Tapping one opens the read-only Friend Model view.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-painter-field" title="Painter Field / Switch">
        <div className="w-full max-w-md flex flex-col gap-6">
          <PainterField value={painter} onChange={setPainter} options={DEMO_PEOPLE} />
          <div className="flex flex-col gap-3">
            <Switch label="On" checked onChange={() => {}} />
            <Switch label="Off" checked={false} onChange={() => {}} />
            <Switch label="Disabled" checked disabled onChange={() => {}} />
          </div>
        </div>
        <GalleryNote>
          "Painted by me" is on by default; turn it off to pick who painted it, or
          leave it on and turn on "Painted for someone else" to pick who it's for.
          The picker is the shared Opponent Picker in <code>single</code> mode, with
          Friends listed on focus. Now: {painterLine(painter) ?? 'painted by me'}.
          Switch on its own is the toggle used here and in the paint pack editor.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-friend-model" title="Friend Model">
        <Button size="sm" variant="outline" color="primary" onClick={() => setFriendModelOpen(true)}>Open a friend's model</Button>
        <FriendModelModal modelId={friendModelOpen ? 'demo' : null} ownerName="Priya" payload={DEMO_FRIEND_MODEL}
          onClose={() => setFriendModelOpen(false)} />
        <GalleryNote>
          A friend's model credited to you, read-only — the share page's model view
          in a Sheet. Loaded with <code>get_friend_model</code>, which only answers
          while you're friends; otherwise it says the model isn't shared any more.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-collection-thumb" title="Collection Thumb">
        <div className="flex flex-wrap items-start gap-4">
          <CollectionThumb images={[PHOTO_A, PHOTO_B]} iconUrl={null} name="Leviathan Box Set" dots />
          <CollectionThumb images={[PHOTO_B]} iconUrl={null} name="Kill Team: Octarius" />
          <CollectionThumb images={[]} iconUrl={GAME_ICON} name="Falls back to the game icon" />
          <CollectionThumb images={[]} iconUrl={null} name="Untouched Sprues" />
          <CollectionThumb images={[]} iconUrl={null} name="Small" className="w-[64px] h-[64px]" />
          {/* In a row taller than 108px, as in a card with extra lines. */}
          <div className="flex items-stretch h-[170px] w-72 rounded-lg overflow-hidden border border-gray-200 dark:border-neutral-700">
            <CollectionThumb images={[PHOTO_A]} iconUrl={null} name="Stretched" />
            <p className="p-3 font-body text-xs text-gray-500 dark:text-neutral-400">Taller card — the photo fills its full height.</p>
          </div>
        </div>
        <GalleryNote>
          The photo thumbnail used by every list row. At least 108px square by
          default, and it stretches to the card's full height when the card is
          taller (the last example) — never a gap under the photo. With no images
          it falls back to the game icon, then to the name's initials.{' '}
          <code>dots</code> adds the carousel indicator; <code>className</code>{' '}
          sets the size (pass a fixed <code>h-*</code> to stop it stretching).
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          PAINTS
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-paint-item" title="Paint Item">
        <div className="w-full max-w-md flex flex-col gap-2">
          {DEMO_PAINTS.map(p => <PaintItem key={p.id} paint={p} />)}
        </div>
        <GalleryNote>
          One paint in the My Paints list: swatch, name, and the brand / sub-brand
          line. The last row has no sub-brand.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-paint-pack-item" title="Paint Pack Item">
        <div className="w-full max-w-md flex flex-col gap-2">
          <PaintPackItem pack={DEMO_PACK}       onClick={() => setPackDetail(DEMO_PACK)} />
          <PaintPackItem pack={DEMO_PACK_ADDED} onClick={() => setPackDetail(DEMO_PACK_ADDED)} />
        </div>
        <GalleryNote>
          The whole card is a button. A pack already in your collection carries the
          extra "In your collection" badge — the second row. With no{' '}
          <code>image_path</code> the thumbnail falls back to the brand's initial.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-paint-pack-detail" title="Paint Pack Detail Modal">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setPackDetail(DEMO_PACK)}>Open (not added)</Button>
          <Button variant="outline" color="secondary" onClick={() => setPackDetail(DEMO_PACK_ADDED)}>
            Open (already added)
          </Button>
          <GalleryNote>
            The pack header is driven by the row you pass, so it is truthful here;
            the paint list underneath is fetched by pack id, so signed out (or with
            this stub id) it shows the loading then empty state. Which action shows
            — Add or Remove — comes from <code>pack.added</code>.
          </GalleryNote>
          <PaintPackDetailModal
            pack={packDetail}
            busy={false}
            onClose={() => setPackDetail(null)}
            onAdd={() => setPackDetail(null)}
            onRemove={() => setPackDetail(null)}
          />
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          IMAGE CAROUSEL
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-image-carousel" title="Image Carousel">
        <div className="w-full flex flex-wrap gap-6 items-start">
          <div className="w-64">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">With dots</p>
            <ImageCarousel images={[PHOTO_A, PHOTO_B]} alt="Model photos" dots />
          </div>
          <div className="w-64">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">
              Swipeable + clickable (opens a Lightbox in the app)
            </p>
            <ImageCarousel
              images={[PHOTO_A, PHOTO_B]}
              alt="Model photos"
              dots
              swipe
              onImageClick={() => alert('Open lightbox')}
            />
          </div>
          <div className="w-64">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">Single image, no dots</p>
            <ImageCarousel images={[PHOTO_B]} alt="Model photo" />
          </div>
        </div>
        <GalleryNote>
          Auto-rotates through the images it is given. <code>autoHeight</code> lets
          it size to the image instead of filling its box; in the detail modals it
          is paired with the shared &lt;Lightbox&gt; via{' '}
          <code>onImageClick</code>. <code>swipe</code> lets the user drag between
          photos (heroes only — card thumbnails sit in rows that scroll sideways).
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          KEBAB MENU & CONFIRM DIALOG
          Two small primitives used across every list and detail screen.
          Both are good candidates to promote into packages/ui.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-kebab-menu" title="Kebab Menu">
        <div className="flex flex-wrap items-center gap-8">
          <KebabMenu
            items={[
              { label: 'Edit',      onClick: () => alert('Edit') },
              { label: 'Duplicate', onClick: () => alert('Duplicate') },
              { label: 'Delete',    onClick: () => alert('Delete'), danger: true },
            ]}
          />
          <KebabMenu label="Model actions" items={[{ label: 'Only one action', onClick: () => alert('Go') }]} />
        </div>
        <GalleryNote>
          The overflow menu on list rows and modal headers. <code>danger</code>{' '}
          marks a destructive item red; <code>label</code> sets the trigger's
          accessible name.
        </GalleryNote>
      </GallerySection>

      <GallerySection id="nav-confirm-dialog" title="Confirm Dialog">
        <div className="flex flex-wrap items-center gap-3">
          <Button color="danger" onClick={() => setConfirmOpen(true)}>Delete model…</Button>
          <GalleryNote>
            The "are you sure?" step in front of every destructive action.
            Fully presentational — this demo is live.
          </GalleryNote>
          <ConfirmDialog
            open={confirmOpen}
            title="Delete this model?"
            message="Space Marine Captain and its photos will be permanently removed. This can't be undone."
            confirmLabel="Delete"
            onConfirm={() => setConfirmOpen(false)}
            onCancel={() => setConfirmOpen(false)}
          />
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          FILTER CONTROLS
          The building blocks every filter sheet is assembled from.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-filter-controls" title="Filter Controls">
        <div className="w-full max-w-md flex flex-col gap-6">

          <Section title="Status" active={chipOn} onReset={() => setChipOn(false)}>
            <div className="flex flex-wrap gap-2">
              <Chip label="Unpainted"         selected={!chipOn} onClick={() => setChipOn(false)} />
              <Chip label="Painted"           selected={chipOn}  onClick={() => setChipOn(true)} />
              <Chip label="Partially Painted" selected={false}   onClick={() => {}} />
            </div>
          </Section>

          <Accordion
            title="Purchase date"
            active={!!dateFrom || !!dateTo}
            expanded={accordionOpen}
            onToggle={() => setAccordionOpen(o => !o)}
            onReset={() => { setDateFrom(null); setDateTo(null); }}
          >
            <DateRange
              from={dateFrom}
              to={dateTo}
              onChange={(f, t) => { setDateFrom(f); setDateTo(t); }}
              years={[2024, 2025, 2026]}
            />
          </Accordion>

          <Section title="Games" active={pickedGames.length > 0} onReset={() => setPickedGames([])}>
            <GameMultiSelect
              games={[
                { id: 'g-1', name: 'Warhammer 40,000', slug: 'warhammer-40k', count: 12 },
                { id: 'g-2', name: 'Age of Sigmar',    slug: 'age-of-sigmar',  count: 5 },
                { id: 'g-3', name: 'Kill Team',        slug: 'kill-team',      count: 8 },
              ]}
              selected={pickedGames}
              onToggle={id => setPickedGames(g => g.includes(id) ? g.filter(x => x !== id) : [...g, id])}
            />
          </Section>

          <GalleryNote>
            A Section is always open; an Accordion collapses. Both show a reset
            control only while <code>active</code>, which is how the sheets show you
            what you have filtered on. Picked games: {pickedGames.join(', ') || '(none)'}.
          </GalleryNote>
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          FILTER SHEETS
          Each column's filters, built on the shared <Sheet>.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-filter-sheets" title="Filter Sheets">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setModelFilterOpen(true)}>Model filters</Button>
          <Button variant="outline" color="secondary" onClick={() => setCollFilterOpen(true)}>
            Collection filters
          </Button>
          <Button variant="outline" color="secondary" onClick={() => setPackFilterOpen(true)}>
            Paint pack filters
          </Button>
          <Button variant="outline" color="secondary" onClick={() => setRecipeFilterOpen(true)}>
            Recipe filters
          </Button>

          <GalleryNote>
            All four are bottom sheets on mobile and centred dialogs at lg+. The
            model, collection and recipe sheets open with a single-choice “Sort
            By” section (Newest added is the default and isn't counted as a
            filter), and a single-choice “Your Photos” section (has / needs a photo
            the user uploaded — photo-search finds don’t count). The model and
            collection sheets load their game list and
            available years from Supabase when opened, so signed out those groups
            are empty — the sort, status and type chips still work. The pack and
            recipe sheets take their brands as a prop, so they're fully live here.
            Applied model filters: {JSON.stringify(modelFilters)}. Applied recipe
            filters: {JSON.stringify(recipeFilters)}.
          </GalleryNote>

          <ModelFilterSheet
            open={modelFilterOpen}
            onClose={() => setModelFilterOpen(false)}
            userId={null}
            value={modelFilters}
            onApply={f => { setModelFilters(f); setModelFilterOpen(false); }}
          />
          <CollectionFilterSheet
            open={collFilterOpen}
            onClose={() => setCollFilterOpen(false)}
            userId={null}
            value={collFilters}
            onApply={f => { setCollFilters(f); setCollFilterOpen(false); }}
          />
          <PaintPackFilterSheet
            open={packFilterOpen}
            onClose={() => setPackFilterOpen(false)}
            brands={['Citadel', 'Army Painter', 'Vallejo', 'Scale75']}
            value={packBrands}
            onApply={b => { setPackBrands(b); setPackFilterOpen(false); }}
          />
          <RecipeFilterSheet
            open={recipeFilterOpen}
            onClose={() => setRecipeFilterOpen(false)}
            brands={['Citadel', 'OP Paints', 'Two Thin Coats']}
            value={recipeFilters}
            onApply={f => { setRecipeFilters(f); setRecipeFilterOpen(false); }}
          />
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          PAINT PICKER BITS
          Shared pieces of the "choose paints" flows.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-paint-picker-bits" title="Paint Picker Bits">
        <div className="w-full max-w-md flex flex-col gap-6">
          <div className="flex items-center gap-4 text-gray-900 dark:text-white">
            <span className="font-body text-xs text-gray-400 dark:text-gray-500">Icons:</span>
            <CloseIcon /><CheckIcon /><ChevronIcon />
          </div>

          <div className="flex flex-col gap-2">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500">
              PickRow — one selectable paint
            </p>
            <PickRow
              title="Macragge Blue"
              subtitle="Citadel · Base"
              swatch="#0d407f"
              selected={pickRowOn}
              onSelect={() => setPickRowOn(o => !o)}
            />
            <PickRow
              title="Nuln Oil"
              subtitle="Citadel · Shade"
              swatch="#14100e"
              selected={false}
              onSelect={() => {}}
            />
          </div>

          <div className="flex flex-col gap-2">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500">
              ExistingPaintPicker — searches your paint library
            </p>
            <div className="h-64 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              <ExistingPaintPicker
                selectedIds={pickedPaints}
                onToggle={id => setPickedPaints(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id])}
              />
            </div>
          </div>

          <GalleryNote>
            PickRow is presentational and live here. ExistingPaintPicker queries
            your own paint library, so signed out it shows its empty state — the
            search box and chrome are still worth reviewing.
          </GalleryNote>
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          PICKERS
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-pickers" title="Game & Collection Pickers">
        <div className="w-full flex flex-wrap gap-6 items-start">
          <div className="w-64">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">GamePicker</p>
            <GamePicker value={game} onChange={setGame} />
          </div>
          <div className="w-64">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">
              CollectionPicker (scoped to the picked game)
            </p>
            <CollectionPicker userId={null} gameId={game} value={collection} onChange={setCollection} />
          </div>
          <div className="w-64">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">Disabled</p>
            <CollectionPicker userId={null} gameId={null} value={null} onChange={() => {}} enabled={false} />
          </div>
          <GalleryNote>
            Both load their options from Supabase, so signed out they show their
            empty states. CollectionPicker is scoped by <code>gameId</code> — that
            is why the add-model flow picks a game first — and{' '}
            <code>enabled={'{false}'}</code> is how it stays disabled until one is
            chosen. GamePicker also takes <code>recentIds</code> (from{' '}
            <code>useRecentGameIds</code>): those games list first, above a
            divider, then the rest A–Z — the Add Model / Add Collection forms
            pass the user's recently used games. Searching for a name that isn't
            listed offers to add it as a new game, and <code>suggestion</code>{' '}
            offers one before anything is typed.
          </GalleryNote>
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          IMAGE EDITOR
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-image-editor" title="Image Editor">
        <div className="w-full flex flex-wrap gap-8 items-start">
          <div className="w-80">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">Upload only (recipes)</p>
            <ImageEditor kind="recipe" id="stub-recipe-id" onChanged={() => {}} />
          </div>
          <div className="w-80">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">With searchQuery (Edit Model / Edit Collection)</p>
            <ImageEditor kind="box" id="stub-box-id" onChanged={() => {}} searchQuery="Leviathan Box Set Warhammer 40,000" />
          </div>
        </div>
        <GalleryNote>
          Manages the photo set for one model or box — upload, reorder, set the
          primary, delete. It loads and writes by id, so with this stub id it shows
          the empty state; uploads will fail without a session. Note deletes are
          surgical: only the exact object key it created is removed. Takes{' '}
          <code>kind="model" | "box" | "recipe"</code>. Given a{' '}
          <code>searchQuery</code> it adds “Find a photo online” (PhotoFinder in
          searchOnly mode) — a tapped result is saved straight away.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          PHOTO FINDER
          Photos for a model/collection that doesn't exist yet.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-photo-finder" title="Photo Finder">
        <div className="w-full flex flex-wrap gap-8 items-start">
          <div className="w-80">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">Empty, no name yet</p>
            <PhotoFinder value={finderEmpty} onChange={setFinderEmpty} suggestedQuery=""
              searchHint="Enter a name to search for a photo online." />
          </div>
          <div className="w-80">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">Two picked, search open</p>
            <PhotoFinder value={finderPicked} onChange={setFinderPicked}
              suggestedQuery="Leviathan Box Set Warhammer 40,000" initialResults={DEMO_WEB_RESULTS} />
          </div>
          <div className="w-80">
            <p className="font-body text-xs text-gray-400 dark:text-gray-500 mb-2">searchOnly (inside ImageEditor)</p>
            <PhotoFinder searchOnly value={finderPicked} onChange={setFinderPicked}
              suggestedQuery="Leviathan Box Set Warhammer 40,000" initialResults={DEMO_WEB_RESULTS} />
          </div>
        </div>
        <GalleryNote>
          Used in Add Model and Add Collection. Uploads and web picks are staged
          as PendingPhotos (the first is the cover) and uploaded once the row
          exists. The second demo is seeded with stub results; a live search
          calls the <code>image-search</code> Edge Function and needs a session
          and the BRAVE_SEARCH_API_KEY secret.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          IMPORT — the pieces of the ImportModal. All are presentational; the modal
          itself needs a session, and opens from Bulk Import on the home screen.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-import" title="Import Question, Row & Progress">
        <div className="grid gap-4 md:grid-cols-2 items-start">
          {DEMO_IMPORT_QUESTIONS.map(q => (
            <div key={q.key} className="bg-neutral-900 border border-neutral-700 rounded-xl p-4">
              <ImportQuestionCard question={q} lines={IMPORT_LINES} onAnswer={() => {}} />
            </div>
          ))}
          {DEMO_PHOTO_QUESTIONS.map(q => (
            <div key={q.key} className="bg-neutral-900 border border-neutral-700 rounded-xl p-4">
              <ImportQuestionCard question={q} lines={[]} photoOf={demoPhoto} onAnswer={() => {}} />
            </div>
          ))}
        </div>
        <ul className="flex flex-col gap-2 max-w-xl mt-4">
          {importItems.map(i => (
            <ImportRow key={i.id} item={i} source={IMPORT_LINES[i.line - 1]}
              onChange={next => setImportItems(prev => prev.map(p => (p.id === next.id ? next : p)))} />
          ))}
          {photoItems.map(i => (
            <ImportRow key={i.id} item={i} source="" photo={demoPhoto(i)}
              onChange={next => setPhotoItems(prev => prev.map(p => (p.id === next.id ? next : p)))} />
          ))}
        </ul>
        <div className="flex flex-col gap-4 max-w-xl mt-4">
          <ProgressBar value={0} total={54} label="Items Scanned" />
          <ProgressBar value={12} total={54} label="Items Scanned" busy />
          <ProgressBar value={54} total={54} label="Items Scanned" />
        </div>
        <GalleryNote>
          One card per kind of question: shorthand, already owned, a guessed game,
          no game (a row each, opening to pick one), a game we don’t have, a guessed collection, and status. Rows:
          a guessed game; a guessed game and collection; everything stated; and a
          box that’s been left out; then two from photos, one with a guessed name. The last three questions are for photos: the same
          box twice, no game, and a guessed game. Tap a row to edit it. ProgressBar
          counts a job as it runs, with a spinner while <code>busy</code>; StepProgress is for a flow’s numbered steps.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          SUGGEST CONTENTS
          "What's in the box?" — the suggestion rows are presentational and
          driven with literal data; the modal looks a box up by id, so here it
          shows its loading / error state.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-suggest-contents" title="Suggest Contents / Row & Modal">
        <div className="flex flex-col gap-1.5 max-w-md">
          {suggestions.map(s => (
            <SuggestionRow key={s.key} suggestion={s}
              onChange={next => setSuggestions(prev => prev.map(r => (r.key === next.key ? next : r)))}
              onRemove={s.key === 'manual' ? () => setSuggestions(prev => prev.filter(r => r.key !== 'manual')) : undefined} />
          ))}
        </div>
        <div className="mt-3">
          <Button variant="outline" color="secondary" onClick={() => setSuggestOpen(true)}>Open Suggest Contents</Button>
        </div>
        <SuggestContentsModal
          boxId={suggestOpen ? 'stub-box-id' : null}
          userId={null}
          onClose={() => setSuggestOpen(false)}
          onAdded={() => setSuggestOpen(false)}
          onPickExisting={() => setSuggestOpen(false)}
        />
        <GalleryNote>
          Rows, top to bottom: a plain suggestion; one unticked; one matching a
          model the user already owns (links theirs); the same, switched to
          making a new one; and a row added by hand (removable). Names and counts
          are editable in place. The modal needs a session and a real box id.
        </GalleryNote>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          ADD MODALS
          The creation flows. Each writes on save, so they need a session;
          their chrome and validation are what the gallery is for.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-add-modals" title="Add Modals">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setAddCollectionOpen(true)}>Add Collection</Button>
          <Button onClick={() => setAddModelOpen(true)}>Add Model</Button>
          <Button variant="outline" color="secondary" onClick={() => setAddToCollOpen(true)}>
            Add Models to Collection
          </Button>
          <Button variant="outline" color="secondary" onClick={() => setAddRecipeOpen(true)}>
            Add Paint Recipe
          </Button>
          <Button variant="outline" color="secondary" onClick={() => setAddPaintsOpen(true)}>
            Add Paints to Recipe
          </Button>

          <GalleryNote>
            All five create records, so saving needs a signed-in session and the
            stub ids below will not resolve. Open them to review the forms,
            validation and empty states.
          </GalleryNote>

          <AddCollectionModal
            open={addCollectionOpen}
            onClose={() => setAddCollectionOpen(false)}
            userId={null}
            onCreated={() => setAddCollectionOpen(false)}
          />
          <AddModelModal
            open={addModelOpen}
            onClose={() => setAddModelOpen(false)}
            userId={null}
            onCreated={() => setAddModelOpen(false)}
          />
          {addToCollOpen && (
            <AddModelsToCollectionModal
              boxId="stub-box-id"
              userId={null}
              onClose={() => setAddToCollOpen(false)}
              onAdded={() => setAddToCollOpen(false)}
            />
          )}
          <AddPaintRecipeModal
            open={addRecipeOpen}
            onClose={() => setAddRecipeOpen(false)}
            kind="recipe"
            modelId="stub-model-id"
            onAdded={() => setAddRecipeOpen(false)}
          />
          <AddPaintsToRecipeModal
            open={addPaintsOpen}
            onClose={() => setAddPaintsOpen(false)}
            recipeId="stub-recipe-id"
            startOrder={0}
            excludeIds={[]}
            onAdded={() => setAddPaintsOpen(false)}
          />
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          DETAIL MODALS
          The two big read screens. Both fetch by id.
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-detail-modals" title="Detail Modals">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setCollDetailOpen(true)}>Collection Detail</Button>
          <Button onClick={() => setModelDetailOpen(true)}>Model Detail</Button>

          <GalleryNote>
            ModelDetailModal is the app's largest component — Details, Painting and
            Lore tabs with inline auto-save. Both load their record by id, so with
            these stub ids you see the loading then not-found state rather than a
            populated modal; to review them fully, open the gallery in a signed-in
            session and swap in a real id.
          </GalleryNote>

          {collDetailOpen && (
            <CollectionDetailModal
              boxId="stub-box-id"
              onClose={() => setCollDetailOpen(false)}
              onOpenModel={() => {}}
              onChanged={() => {}}
            />
          )}
          {modelDetailOpen && (
            <ModelDetailModal
              modelId="stub-model-id"
              onClose={() => setModelDetailOpen(false)}
              onChanged={() => {}}
              onOpenBox={() => {}}
            />
          )}
        </div>
      </GallerySection>

      {/* ════════════════════════════════════════════════════════════════
          EDIT MODALS
      ════════════════════════════════════════════════════════════════ */}
      <GallerySection id="nav-edit-modals" title="Edit Modals">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setEditCollOpen(true)}>Edit Collection</Button>
          <Button onClick={() => setEditModelOpen(true)}>Edit Model</Button>
          <Button variant="outline" color="secondary" onClick={() => setEditPaintOpen(true)}>Edit Paint</Button>
          <Button variant="outline" color="secondary" onClick={() => setEditRecipeOpen(true)}>Edit Recipe</Button>
          <Button variant="outline" color="secondary" onClick={() => setCreateRecipeOpen(true)}>Add Recipe (create mode)</Button>

          <GalleryNote>
            Edit Paint and Edit Recipe take the row to edit as a prop, so those two
            are populated and truthful here. Edit Collection and Edit Model fetch by
            id and will show their not-found state against these stub ids. Edit
            Recipe is shown as the Recipes column opens it — with Used On and
            Delete; from a model those two are left off. Its photos load by id, so
            they show empty here. With no recipe and an onCreate it's the Add
            Recipe form (name and description only).
          </GalleryNote>

          <EditCollectionModal
            open={editCollOpen}
            onClose={() => setEditCollOpen(false)}
            boxId="stub-box-id"
            onChanged={() => {}}
          />
          <EditModelModal
            open={editModelOpen}
            onClose={() => setEditModelOpen(false)}
            modelId="stub-model-id"
            onChanged={() => {}}
          />
          <EditPaintModal
            open={editPaintOpen}
            onClose={() => setEditPaintOpen(false)}
            modelId="stub-model-id"
            paint={DEMO_PAINT_REF}
            onChanged={() => {}}
          />
          <EditRecipeModal
            open={editRecipeOpen}
            onClose={() => setEditRecipeOpen(false)}
            recipe={DEMO_RECIPE}
            onChanged={() => {}}
            models={[DEMO_MODEL, DEMO_MODEL_WIP]}
            onOpenModel={() => alert('Open model')}
            onDelete={() => setEditRecipeOpen(false)}
          />
          <EditRecipeModal
            open={createRecipeOpen}
            onClose={() => setCreateRecipeOpen(false)}
            recipe={null}
            onChanged={() => {}}
            onCreate={async () => { setCreateRecipeOpen(false); return true; }}
          />
        </div>
      </GallerySection>

    </GalleryShell>
  );
};

export default ComponentGallery;
