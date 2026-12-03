import { AdminRoute, ReviewGamesPage } from '@battleplans/ui';

const BattlePlanLogo = () => (
  <span className="font-heading text-white text-base tracking-wide">BattlePlan</span>
);

export default function ReviewGames() {
  return (
    <AdminRoute>
      <ReviewGamesPage logo={<BattlePlanLogo />} />
    </AdminRoute>
  );
}
