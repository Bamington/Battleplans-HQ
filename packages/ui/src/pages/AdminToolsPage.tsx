/**
 * AdminToolsPage — the hub at /app/admin, the same list in every app.
 *
 * ADMIN_TOOLS is that list, in the groups it is shown in. A tool with an `app` is built on that app's own
 * code and lives only there, so choosing it from anywhere else moves the admin
 * across, the way the app switcher does. See adminRoutes.tsx for the rest.
 */

import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import type { Breadcrumb } from '../components/Navbar';
import Badge from '../components/Badge';
import Button from '../components/Button';
import { usePlatformApps } from '../hooks/usePlatformApps';
import { useCurrentApp, type AppSlug } from '../lib/currentApp';
import { openInApp } from '../lib/openInApp';
import AltArrowLeft from '../icons/AltArrowLeft';
import AltArrowRight from '../icons/AltArrowRight';
import Shield from '../icons/Shield';

export interface AdminToolLink {
  title: string;
  description: string;
  href: string;
  /** The one app that has this screen. Omit for a tool every app carries. */
  app?: AppSlug;
}

export interface AdminToolGroup {
  title: string;
  links: AdminToolLink[];
}

export const ADMIN_TOOLS: AdminToolGroup[] = [
  {
    title: 'People and Places',
    links: [
      { title: 'Manage Users', description: 'View all users and manage their roles.', href: '/app/admin/users' },
      { title: 'Manage Locations', description: 'Stores, clubs and spaces: their details, admins, apps and payments.', href: '/app/admin/locations' },
    ],
  },
  {
    title: 'Games',
    links: [
      { title: 'Game Systems', description: 'Change a game’s name or icon, add a new game, or delete an old one.', href: '/app/admin/game-systems' },
      { title: 'Review Games', description: 'Promote games people have added, or merge duplicates away.', href: '/app/admin/review-games' },
      { title: 'Game Factions', description: 'The armies and factions players pick from when they sign up, per game.', href: '/app/admin/game-factions' },
      { title: 'Game Scoring', description: 'Which scoring ruleset each game uses by default when an event scores matches.', href: '/app/admin/game-scoring' },
      { title: 'Bookable Games', description: 'Control which games are available for table bookings.', href: '/app/admin/bookable-games' },
      { title: 'Card Games', description: 'Control which games cards can be built for, and by whom.', href: '/app/admin/games', app: 'battlecards' },
    ],
  },
  {
    title: 'Content',
    links: [
      { title: 'Card Packs', description: 'Review and manage published content packs.', href: '/app/admin/packs', app: 'battlecards' },
      { title: 'Paint Packs', description: 'Create and edit the paint packs users can add.', href: '/app/admin/paint-packs', app: 'battlebox' },
      { title: 'Box Contents', description: 'Check and correct what “Suggest contents” finds in each box.', href: '/app/admin/box-contents', app: 'battlebox' },
      { title: 'Theme Editor', description: 'Make and change the themes organisers can give their events.', href: '/app/admin/themes', app: 'battlepack' },
      { title: 'Manage Updates', description: 'Write and publish News & Updates release notes.', href: '/app/admin/updates' },
    ],
  },
];

export interface AdminToolsPageProps {
  logo?: React.ReactNode;
  description?: string;
  /** Defaults to ADMIN_TOOLS. */
  groups?: AdminToolGroup[];
  /** Breadcrumb trail. Defaults to Home / Admin Tools. */
  breadcrumbs?: Breadcrumb[];
}

const DEFAULT_CRUMBS: Breadcrumb[] = [
  { label: 'Home', href: '/app' },
  { label: 'Admin Tools' },
];

function AdminLinkItem({ title, description, elsewhere, onOpen }: {
  title: string;
  description: string;
  /** The name of the app it opens in, when that isn't this one. */
  elsewhere?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full flex items-center justify-between gap-4 px-5 py-4
                 bg-neutral-900 border border-neutral-700 rounded-xl text-left
                 hover:border-primary-700 hover:bg-primary-950/40
                 transition-colors group"
    >
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="font-heading text-base text-white">{title}</span>
          {elsewhere && <Badge variant="outline" color="gray">Opens {elsewhere}</Badge>}
        </span>
        <span className="font-body text-sm text-neutral-400">{description}</span>
      </div>
      <AltArrowRight className="size-5 text-neutral-500 group-hover:text-primary-400 shrink-0 transition-colors" />
    </button>
  );
}

export default function AdminToolsPage({ logo, description = 'Users, locations, games and everything else the apps share.', groups = ADMIN_TOOLS, breadcrumbs = DEFAULT_CRUMBS }: AdminToolsPageProps) {
  const navigate = useNavigate();
  const current = useCurrentApp();
  const { apps } = usePlatformApps();

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950">

      <Navbar fixed={false} logo={logo} breadcrumbs={breadcrumbs} />

      <div className="flex-1 flex flex-col items-center p-8 pt-12">
        <div className="w-full max-w-4xl flex flex-col gap-6">

          <div className="flex flex-col items-center gap-3 text-center">
            <Shield className="size-10 text-primary-400" />
            <h1 className="font-heading text-2xl text-white">Admin Tools</h1>
            {description && (
              <p className="font-body text-sm text-neutral-400">{description}</p>
            )}
          </div>

          {groups.map(group => (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-3 mt-2">
              <h2 className="font-heading text-lg text-white">{group.title}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {group.links.map(link => {
                  if (!link.app || link.app === current) {
                    return <AdminLinkItem key={link.href} title={link.title} description={link.description} onOpen={() => navigate(link.href)} />;
                  }
                  // Until the apps are known, and for one with no address yet, there is nowhere to go.
                  const app = apps.find(a => a.slug === link.app && a.href !== '#');
                  return app && (
                    <AdminLinkItem key={link.href} title={link.title} description={link.description}
                      elsewhere={app.name} onOpen={() => void openInApp(app, navigate, link.href)} />
                  );
                })}
              </div>
            </section>
          ))}

          <div className="flex justify-center mt-2">
            <Button
              variant="outline"
              color="secondary"
              leftIcon={<AltArrowLeft className="size-4" />}
              onClick={() => navigate('/app')}
            >
              Back to home
            </Button>
          </div>

        </div>
      </div>

    </div>
  );
}
