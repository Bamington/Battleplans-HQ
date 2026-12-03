import { AdminRoute, ReviewGamesPage } from '@battleplans/ui';

const BattleBenchLogo = () => (
  <span className="font-heading text-white text-base tracking-wide">BattleBench</span>
);

export default function ReviewGames() {
  return (
    <AdminRoute>
      <ReviewGamesPage logo={<BattleBenchLogo />} />
    </AdminRoute>
  );
}
