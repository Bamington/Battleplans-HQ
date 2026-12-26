/**
 * EventPreviewModal.tsx — an event (a BattlePack), opened from a list.
 *
 * Moved here from BattlePlan's home page (PR #113) so every app's event tiles
 * open the same thing: BattlePlan's Upcoming Events and Your Events, a store or
 * club's profile, and BattlePack's own home.
 *
 * A PUBLISHED event shows its real public page from battlepack.app in a frame,
 * so what a venue's people read is exactly what their customers read and the
 * two can never drift. The frame keeps its own session on another origin, so
 * from another app it may read as signed out; "Open in BattlePack" carries the
 * session across for anyone who wants to say they're going.
 *
 * Anything else — a draft, or one taken down — has no public page to show, so
 * it gets a preview built from what the list already knows, saying plainly
 * that nobody else can see it yet.
 *
 * "Open in BattlePack" leaves a `?from=` on the full page (eventPageHref), so
 * the page can put a breadcrumb back to wherever the reader opened it from.
 *
 * USAGE:
 *   const [viewing, setViewing] = useState<EventPreview | null>(null);
 *   <EventPreviewModal event={viewing} onClose={() => setViewing(null)} onEdit={e => …} />
 */

import { useNavigate } from 'react-router-dom';
import Modal from './Modal';
import Button from './Button';
import Badge from './Badge';
import Callout from './Callout';
import Pen2 from '../icons/Pen2';
import ExternalLink from '../icons/ExternalLink';
import CloseCircle from '../icons/CloseCircle';
import { GAME_BANNERS } from '../lib/gameArt';
import { packBannerUrl } from '../lib/packBanner';
import { openInApp } from '../lib/openInApp';
import { useCurrentApp } from '../lib/currentApp';
import { usePlatformApps } from '../hooks/usePlatformApps';

/** Where the public pages live when the app list hasn't said (signed-out, or no grant). */
export const BATTLEPACK_URL = 'https://battlepack.app';

/** What the modal needs to know about an event. Every list already has it. */
export interface EventPreview {
  id: string;
  name: string;
  /** Its address on battlepack.app. Null for a draft that has never had one. */
  slug: string | null;
  /** Lists of public events (a profile) may leave this out: they are all published. */
  status?: 'draft' | 'published' | 'unpublished' | string;
  /** Object key in the public `pack-banners` bucket (or a full URL); null falls back to the game's art. */
  banner_path?: string | null;
  game?: { slug?: string | null; name?: string | null } | null;
  /** Where it runs, when that is worth saying ("at Guf Werribee"). */
  heldAt?: string | null;
  starts_on: string | null;
  ends_on: string | null;
  /** Whether this reader may open it in the editor. Edit Event shows only with onEdit too. */
  canEdit?: boolean;
}

export interface EventPreviewModalProps {
  /** The event that is open; null when closed. */
  event: EventPreview | null;
  onClose: () => void;
  /** Into the editor. Omit and there is no Edit Event button. */
  onEdit?: (event: EventPreview) => void;
  /**
   * What the page it was opened from is called, for the full page's
   * breadcrumb back ("Mini Myths"). Omit and the page names it itself.
   */
  fromLabel?: string;
}

/**
 * BattlePack as this user can reach it: the app entry, or null when they have
 * no grant for it. An Edit action is only offered with it, because the editor
 * is behind BattlePack's own access check and a button into a refusal is worse
 * than no button. A New Event action asks useCanCreatePacks as well: everybody
 * can open BattlePack, and not everybody can create.
 */
export function useBattlePackApp() {
  const { apps } = usePlatformApps();
  return apps.find(a => a.slug === 'battlepack' && a.href !== '#') ?? null;
}

/**
 * The full page for an event, with where the reader is now as `from`, so the
 * page can lead back. `from` is a path when the page is in this same app, and
 * a whole address when it is in another. `fromLabel` names it for the
 * breadcrumb ("Mini Myths"); the page only ever uses it as text, and only
 * links back to this app or another of ours.
 */
export function eventPageHref(slug: string, from: string, base?: string, fromLabel?: string): string {
  const back = fromLabel ? `&back=${encodeURIComponent(fromLabel)}` : '';
  const path = `/${slug}?from=${encodeURIComponent(from)}${back}`;
  return base ? new URL(path, base).href : path;
}

/** 'Saturday 22/08/26', or 'Saturday 22/08/26 – 23/08' over several days. */
function formatEventDates(starts: string | null, ends: string | null): string {
  if (!starts) return 'Date not set';
  const long = (iso: string) => {
    const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return `${DAY_NAMES[dt.getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${String(y).slice(2)}`;
  };
  if (!ends || ends === starts) return long(starts);
  const [, m, d] = ends.split('-');
  return `${long(starts)} – ${d}/${m}`;
}

export default function EventPreviewModal({ event, onClose, onEdit, fromLabel }: EventPreviewModalProps) {
  const navigate = useNavigate();
  const battlepack = useBattlePackApp();
  const inBattlePack = useCurrentApp() === 'battlepack';
  const isPublic = (event?.status ?? 'published') === 'published' && !!event?.slug;
  // Inside BattlePack the page is this same site; elsewhere it is BattlePack's.
  const base = inBattlePack ? window.location.origin : (battlepack?.href ?? BATTLEPACK_URL);

  const banner = packBannerUrl(event?.banner_path)
    ?? (event?.game?.slug ? GAME_BANNERS[event.game.slug] : undefined);

  const openFull = () => {
    if (!event?.slug) return;
    if (inBattlePack) {
      // Same app: a path is enough, both for the page and for the way back.
      navigate(eventPageHref(event.slug, window.location.pathname + window.location.search, undefined, fromLabel));
      return;
    }
    const path = eventPageHref(event.slug, window.location.href, undefined, fromLabel);
    // Without a grant there is no session worth carrying: a plain navigation.
    if (battlepack) void openInApp(battlepack, navigate, path);
    else window.location.href = new URL(path, base).href;
  };

  const canEdit = !!(event?.canEdit && onEdit);

  const actions = event && (
    <div className="flex items-center gap-2 shrink-0">
      {canEdit && (
        <Button variant="outline" color="primary" size="sm" leftIcon={<Pen2 className="w-4 h-4" />} onClick={() => onEdit!(event)}>
          Edit Event
        </Button>
      )}
      {isPublic && (
        <Button variant="outline" color="primary" size="sm" leftIcon={<ExternalLink className="w-4 h-4" />} onClick={openFull}>
          <span className="hidden sm:inline">{inBattlePack ? 'Open full page' : 'Open in BattlePack'}</span>
          <span className="sm:hidden">Open</span>
        </Button>
      )}
      <button type="button" aria-label="Close" onClick={onClose} className="text-neutral-400 hover:text-white p-1">
        <CloseCircle className="w-6 h-6" />
      </button>
    </div>
  );

  return (
    <Modal open={event !== null} onClose={onClose} className={isPublic ? 'max-w-[80%]' : 'max-w-lg'}>
      {event && (isPublic ? (
        <div className="flex flex-col h-[85dvh]">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-neutral-700">
            <h2 className="font-heading text-xl text-white leading-7 truncate flex-1 min-w-0">{event.name}</h2>
            {actions}
          </div>
          <iframe
            key={event.id}
            src={new URL(`/${event.slug}`, base).href}
            title={event.name}
            className="flex-1 w-full bg-gray-950 rounded-b-lg"
          />
        </div>
      ) : (
        <div className="flex flex-col">
          {banner && <img src={banner} alt="" className="w-full aspect-[2/1] object-cover rounded-t-lg" />}
          <div className="flex flex-col gap-3 p-5">
            <div className="flex items-start gap-3">
              <div className="flex flex-col flex-1 min-w-0">
                <h2 className="font-heading text-2xl text-white leading-8">{event.name}</h2>
                <span className="font-body text-sm font-bold text-neutral-300 opacity-50">
                  {[event.game?.slug === 'other' ? null : event.game?.name, event.heldAt ? `at ${event.heldAt}` : null].filter(Boolean).join(' · ') || 'No game'}
                </span>
                <span className="font-body text-sm text-neutral-50">{formatEventDates(event.starts_on, event.ends_on)}</span>
              </div>
              <Badge variant="outline" color="gray">{event.status === 'unpublished' ? 'Unpublished' : 'Draft'}</Badge>
            </div>
            <Callout>
              {event.status === 'unpublished'
                ? 'This event has been taken down, so its public page is hidden. Only the people running it can see it here.'
                : 'This event is still a draft. Only the people running it can see it — its public page appears once it is published.'}
            </Callout>
            {actions}
          </div>
        </div>
      ))}
    </Modal>
  );
}
