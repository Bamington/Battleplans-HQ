import { AdminRoute, GameScoringPage } from '@battleplans/ui';
import { BattlePackLogo } from '../../components/AppNavbar.tsx';

export default function GameScoring() {
  return (
    <AdminRoute>
      <GameScoringPage logo={<BattlePackLogo />} />
    </AdminRoute>
  );
}
