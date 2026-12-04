import { AdminRoute, AdminToolsPage } from '@battleplans/ui';
import { BattlePackLogo } from '../../components/AppNavbar.tsx';

const LINKS = [
  { title: 'Manage Users', description: 'View all users and manage their roles.', href: '/app/admin/users' },
  { title: 'Review Games', description: 'Promote games people have added, or merge duplicates away.', href: '/app/admin/review-games' },
  { title: 'Game Factions', description: 'The armies and factions players pick from when they sign up, per game.', href: '/app/admin/game-factions' },
  { title: 'Game Scoring', description: 'Which scoring ruleset each game uses by default when an event scores matches.', href: '/app/admin/game-scoring' },
  { title: 'Manage Updates', description: 'Write and publish News & Updates release notes.', href: '/app/admin/updates' },
];

export default function AdminPage() {
  return (
    <AdminRoute>
      <AdminToolsPage
        logo={<BattlePackLogo />}
        description="Manage users, release notes and other app-wide settings."
        links={LINKS}
      />
    </AdminRoute>
  );
}
