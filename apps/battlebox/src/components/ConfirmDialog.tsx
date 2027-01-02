/**
 * ConfirmDialog.tsx — Small portalled yes/no confirmation, above everything.
 */

import { Button, Modal } from '@battleplans/ui';

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', onConfirm, onCancel }: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  /** For when what's being confirmed is itself a cancel. */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <Modal open onClose={onCancel} className="max-w-sm bg-neutral-900! flex flex-col p-5 gap-3">
      <h2 className="font-heading text-lg text-white">{title}</h2>
      {message && <p className="font-body text-sm text-neutral-400">{message}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" color="secondary" onClick={onCancel}>{cancelLabel}</Button>
        <Button color="danger" onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}
