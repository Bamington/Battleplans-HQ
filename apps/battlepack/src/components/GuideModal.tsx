/**
 * GuideModal.tsx — one short how-to, opened over whatever it is about.
 *
 * The words are in lib/guides.ts. Used by the Get Started column and the
 * editor's What's Next card, so a guide is still to hand once the checklist
 * has gone.
 */

import { Button, MarkdownBody, Modal } from '@battleplans/ui';
import { GUIDES } from '../lib/guides';
import type { GuideKey } from '../lib/guides';

export interface GuideModalProps {
  /** Which guide. Null is closed. */
  guide: GuideKey | null;
  onClose: () => void;
}

const PROSE = [
  'text-base leading-6 text-gray-300',
  '[&_strong]:text-white [&_h3]:text-white [&_h3]:pt-2',
].join(' ');

const GuideModal = ({ guide, onClose }: GuideModalProps) => {
  if (!guide) return null;
  const { title, body } = GUIDES[guide];
  return (
    <Modal open onClose={onClose} className="max-w-xl">
      <div className="flex flex-col gap-4 p-5">
        <h2 className="font-heading text-2xl text-white">{title}</h2>
        <MarkdownBody className={PROSE}>{body}</MarkdownBody>
        <div className="flex justify-end">
          <Button variant="outline" color="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
};

export default GuideModal;
