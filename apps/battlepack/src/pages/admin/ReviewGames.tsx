import { AdminRoute, ReviewGamesPage } from '@battleplans/ui';
import { BattlePackLogo } from '../../components/AppNavbar.tsx';

export default function ReviewGames() {
  return (
    <AdminRoute>
      <ReviewGamesPage logo={<BattlePackLogo />} />
    </AdminRoute>
  );
}
