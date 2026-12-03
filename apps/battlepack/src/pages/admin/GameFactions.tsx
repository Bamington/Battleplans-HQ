import { AdminRoute, GameFactionsPage } from '@battleplans/ui';
import { BattlePackLogo } from '../../components/AppNavbar.tsx';

export default function GameFactions() {
  return (
    <AdminRoute>
      <GameFactionsPage logo={<BattlePackLogo />} />
    </AdminRoute>
  );
}
