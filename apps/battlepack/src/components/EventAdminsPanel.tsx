/**
 * EventAdminsPanel.tsx — "Who can edit this", as its own row in the left nav.
 *
 * Every other edit right on a pack comes from an ORGANISATION — the venue's
 * admins, its nominated organisers, the hosting club's. This is the one that
 * is about a person, and the only one that works for an event nobody's
 * organisation owns. It used to sit inside Publish; naming people has nothing
 * to do with publishing, and an organiser-run event needs it before there is
 * anything to publish.
 *
 * Like Publish, NOT a registry category: it has no document section and no
 * storage of its own, so the editor lists it beside Publish under its own key
 * and swaps the right panel for this.
 *
 * Venue and club admins are NOT listed here. Their rights do not live in this
 * table, nothing here can revoke them, and listing them would suggest
 * otherwise.
 */

import { useEffect, useState } from 'react';
import {
  Avatar, Button, Callout, Input, PanelSection, TrashBinMinimalistic, avatarUrl,
} from '@battleplans/ui';
import { listPackAdmins, addPackAdmin, removePackAdmin } from '../lib/packs';
import type { Pack, PackAdmin } from '../lib/packs';
import { friendlyError } from '@battleplans/ui';

/**
 * The event-admin list and its two writes, injectable for the gallery.
 *
 * All three go through SECURITY DEFINER functions against the live database,
 * so a demo without a session gets an empty list and an error on every add —
 * which would show the section as permanently broken rather than as what it
 * does.
 */
export interface AdminOps {
  list:   (packId: string) => Promise<PackAdmin[]>;
  add:    (packId: string, handle: string) => Promise<void>;
  remove: (packId: string, userId: string) => Promise<void>;
}

export const LIVE_ADMIN_OPS: AdminOps = {
  list:   listPackAdmins,
  add:    addPackAdmin,
  remove: removePackAdmin,
};

export interface EventAdminsPanelProps {
  pack: Pack;
  adminOps?: AdminOps;
}

const EventAdminsPanel = ({ pack, adminOps = LIVE_ADMIN_OPS }: EventAdminsPanelProps) => {
  // Loaded rather than passed in: nothing else in the editor needs the list,
  // and the RPC returns nothing to anyone who cannot edit the pack anyway.
  const [admins,      setAdmins]      = useState<PackAdmin[]>([]);
  const [handle,      setHandle]      = useState('');
  const [adminBusy,   setAdminBusy]   = useState(false);
  const [adminError,  setAdminError]  = useState<string | null>(null);
  const [adminState,  setAdminState]  = useState<'idle' | 'saving' | 'error'>('idle');

  useEffect(() => {
    let stale = false;
    adminOps.list(pack.id)
      .then(rows => { if (!stale) setAdmins(rows); })
      .catch(() => {});
    return () => { stale = true; };
  }, [pack.id, adminOps]);

  /**
   * Run a change to the list, then re-read it.
   *
   * Re-read rather than patched locally, because the database decides what the
   * list is: adding someone who is already on it is a no-op, and a username
   * that does not resolve changes nothing at all.
   */
  async function runAdminChange(work: () => Promise<void>) {
    setAdminBusy(true);
    setAdminState('saving');
    setAdminError(null);
    try {
      await work();
      setAdmins(await adminOps.list(pack.id));
      setAdminState('idle');
    } catch (e) {
      // The function's own messages are written to be read — "No user with that
      // username.", "You cannot edit this event." — so they are shown as they
      // come rather than replaced with something vaguer.
      setAdminError(friendlyError(e, 'Could not change who can edit this.'));
      setAdminState('error');
    } finally {
      setAdminBusy(false);
    }
  }

  const inviteAdmin = () => {
    const name = handle.trim();
    if (!name) return;
    return runAdminChange(async () => {
      await adminOps.add(pack.id, name);
      setHandle('');
    });
  };

  const dropAdmin = (who: PackAdmin) =>
    runAdminChange(() => adminOps.remove(pack.id, who.user_id));

  return (
    <div className="flex flex-col gap-4">
      <PanelSection
        title="Who can edit this"
        action={adminState === 'saving' ? 'Saving…' : adminState === 'error' ? 'Not saved' : ''}
      />

      <div className="flex flex-col gap-2">
        {admins.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {admins.map(a => (
              <div
                key={a.user_id}
                className="flex items-center gap-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2"
              >
                <Avatar
                  src={avatarUrl(a.avatar_path) ?? undefined}
                  alt={a.handle}
                  initials={a.handle.slice(0, 2).toUpperCase()}
                  size="sm"
                />
                <span className="flex-1 min-w-0 font-body text-sm text-gray-200 truncate">
                  @{a.handle}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  color="danger"
                  aria-label={`Remove @${a.handle}`}
                  disabled={adminBusy}
                  onClick={() => void dropAdmin(a)}
                >
                  <TrashBinMinimalistic className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-1.5">
          <div className="flex-1 min-w-0">
            <Input
              // Explicit, because Input derives one from the LABEL when it is
              // not given an id, and the roster has a field of its own.
              id="pack-admin-handle"
              label={admins.length > 0 ? 'Add someone else' : 'Add someone'}
              placeholder="@username"
              value={handle}
              disabled={adminBusy}
              onChange={e => { setHandle(e.target.value); setAdminError(null); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void inviteAdmin(); } }}
            />
          </div>
          <Button size="sm" disabled={adminBusy || !handle.trim()} onClick={() => void inviteAdmin()}>
            Add
          </Button>
        </div>

        {adminError && <Callout flavour="bad" onDismiss={() => setAdminError(null)}>{adminError}</Callout>}

        <p className="font-body text-xs text-gray-500">
          They can edit, publish and delete this event, exactly as you can. Admins
          of the venue or the club running it already can, and are not listed here.
        </p>
      </div>
    </div>
  );
};

export default EventAdminsPanel;
