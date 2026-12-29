/**
 * WrappedPage.tsx — /app/after-action-report/:year, the signed-in user's own story. There
 * is no way to open anybody else's. With /:locationId on the end it is a
 * store's or club's, for its admins.
 */

import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Button from '../components/Button';
import { useWrapped } from './useWrapped';
import WrappedPlayer from './WrappedPlayer';

const FIRST_YEAR = 2015;

const Message = ({ title, body, children }: { title?: string; body: string; children?: React.ReactNode }) => (
  <div className="h-full flex flex-col items-center justify-center text-center gap-4 px-6">
    {title && <h1 className="font-heading text-4xl text-white">{title}</h1>}
    <p className="font-body text-base text-gray-300 max-w-sm">{body}</p>
    {children && <div className="flex gap-2">{children}</div>}
  </div>
);

const Story = ({ year, locationId }: { year: number; locationId?: string }) => {
  const navigate = useNavigate();
  const { story, loading, error, retry } = useWrapped(year, locationId);
  // Back to wherever it was opened from: the home screen or the stats page.
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/app';
  const home = () => navigate(from);

  if (loading) return <Message body={locationId ? 'Adding up the year…' : 'Adding up your year…'} />;
  if (error) return (
    <Message body={error}>
      <Button onClick={retry}>Try again</Button>
      <Button variant="outline" onClick={home}>Go back</Button>
    </Message>
  );
  if (!story) return (
    <Message title={`${year} is still a blank page`} body={locationId ? 'Once there are ten bookings or two BattlePack events, the year will appear here.' : 'Log three battles, finish painting three minis, or go to two BattlePack events, and your year will appear here.'}>
      <Button onClick={home}>Go back</Button>
    </Message>
  );
  return <WrappedPlayer story={story} onClose={home} />;
};

const WrappedPage = () => {
  const { year: param = '', locationId } = useParams();
  const year = /^\d{4}$/.test(param) ? Number(param) : 0;
  if (year < FIRST_YEAR || year > new Date().getFullYear()) return <Navigate to="/app" replace />;
  return <div className="fixed inset-0 z-40 h-dvh bg-black pt-safe"><Story key={`${year} ${locationId}`} year={year} locationId={locationId} /></div>;
};

export default WrappedPage;
