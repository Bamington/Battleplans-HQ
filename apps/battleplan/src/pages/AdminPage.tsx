import { AdminRoute, AdminToolsPage } from '@battleplans/ui';

const BattlePlanLogo = () => (
  <span className="font-heading text-white text-base tracking-wide">BattlePlan</span>
);

const LINKS = [
  { title: 'Manage Users', description: 'View all users and manage their roles.', href: '/app/admin/users' },
  { title: 'Manage Locations', description: 'Add and configure venues for table bookings.', href: '/app/admin/locations' },
  { title: 'Manage Games', description: 'Control which games are available for booking.', href: '/app/admin/games' },
  { title: 'Review Games', description: 'Promote games people have added, or merge duplicates away.', href: '/app/admin/review-games' },
  { title: 'Manage Updates', description: 'Write and publish News & Updates release notes.', href: '/app/admin/updates' },
];

export default function AdminPage() {
  return (
    <AdminRoute>
      <AdminToolsPage
        logo={<BattlePlanLogo />}
        description="Manage locations, games, and other app-wide settings."
        links={LINKS}
      />
    </AdminRoute>
  );
}
