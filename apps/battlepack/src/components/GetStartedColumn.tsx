/**
 * GetStartedColumn.tsx — the home screen's checklist for a store or club that
 * is new to BattlePack.
 *
 * Six steps, each with a line about it, a button to the place it is done and a
 * short guide. Steps tick themselves (lib/getStarted.ts), and the page stops
 * rendering the column once they are all done — there is no "finish" to press.
 *
 * Hiding it early is for everybody at the store, so it asks first.
 */

import { useState } from 'react';
import {
  Button, ButtonPair, Callout, CheckCircleBold, Flag, Modal, ScrollColumn, friendlyError,
} from '@battleplans/ui';
import GuideModal from './GuideModal';
import type { GuideKey } from '../lib/guides';
import type { GetStartedStep, GetStartedTarget } from '../lib/getStarted';

export interface GetStartedColumnProps {
  steps: GetStartedStep[];
  /** "store" or "club", for the copy. */
  noun: string;
  onGo: (target: GetStartedTarget) => void;
  /** Put the list away for good. Rejects if that could not be saved. */
  onHide: () => Promise<void>;
  /** Extra classes on the panel (a fixed height in the gallery). */
  className?: string;
}

function StepRow({ step, number, next, onGo, onGuide }: {
  step: GetStartedStep;
  number: number;
  /** The first one left to do, which gets the filled button. */
  next: boolean;
  onGo: (target: GetStartedTarget) => void;
  onGuide: () => void;
}) {
  const { target } = step;
  const acts = !step.done && target !== null;
  return (
    <div className="w-full flex items-start gap-3 p-[13px] bg-neutral-800 border border-neutral-700 rounded-lg shadow-md">
      {step.done ? (
        <CheckCircleBold className="w-6 h-6 shrink-0 text-primary-500" />
      ) : (
        <span
          aria-hidden="true"
          className={[
            'w-6 h-6 shrink-0 rounded-full border flex items-center justify-center font-body text-xs font-bold',
            next ? 'border-primary-500 text-primary-400' : 'border-neutral-600 text-neutral-400',
          ].join(' ')}
        >
          {number}
        </span>
      )}

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <h3 className={`font-heading text-lg leading-6 ${step.done ? 'text-neutral-400' : 'text-white'}`}>
          {step.title}
          {step.done && <span className="sr-only"> (done)</span>}
        </h3>
        {!step.done && <p className="font-body text-sm leading-5 text-neutral-300">{step.description}</p>}

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {acts && (
            <Button size="sm" variant={next ? 'filled' : 'outline'} onClick={() => onGo(target)}>{step.action}</Button>
          )}
          {/* On its own, its text lines up with the title rather than its padding. */}
          <Button
            size="sm" variant="ghost" color="secondary" className={acts ? '' : '-ml-3'}
            aria-label={`Read guide: ${step.title}`} onClick={onGuide}
          >
            Read guide
          </Button>
        </div>
      </div>
    </div>
  );
}

const GetStartedColumn = ({ steps, noun, onGo, onHide, className }: GetStartedColumnProps) => {
  const [guide, setGuide]   = useState<GuideKey | null>(null);
  const [asking, setAsking] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [error, setError]   = useState<string | null>(null);

  const done = steps.filter(s => s.done).length;
  // The first step that can be acted on now, which is not always the first
  // undone one: sharing waits for something to be published.
  const nextKey = steps.find(s => !s.done && s.target)?.key;

  async function hide() {
    setHiding(true);
    setError(null);
    try {
      await onHide();
      setAsking(false);
    } catch (e) {
      setError(friendlyError(e, 'Couldn’t hide the checklist.'));
    } finally {
      setHiding(false);
    }
  }

  return (
    <>
      <ScrollColumn
        icon={<Flag className="w-12 h-12 text-primary-500" />}
        title="Get Started"
        tabLabel="Start"
        description={`${done} of ${steps.length} done. Everyone who runs your ${noun} sees this list.`}
        items={steps}
        getKey={s => s.key}
        renderItem={(s, i) => (
          <StepRow step={s} number={i + 1} next={s.key === nextKey} onGo={onGo} onGuide={() => setGuide(s.key)} />
        )}
        footer={
          <Button variant="ghost" color="secondary" size="sm" onClick={() => { setError(null); setAsking(true); }}>
            Hide this list
          </Button>
        }
        className={className}
      />

      <GuideModal guide={guide} onClose={() => setGuide(null)} />

      <Modal open={asking} onClose={() => { if (!hiding) setAsking(false); }} className="max-w-sm">
        <div className="flex flex-col gap-4 p-5">
          <h2 className="font-heading text-xl text-white">Hide Get Started?</h2>
          <p className="font-body text-sm text-gray-300">
            This hides the list and its guides for everyone who runs your {noun}. You can’t bring it back.
          </p>
          {error && <Callout flavour="bad">{error}</Callout>}
          <ButtonPair>
            <Button onClick={() => void hide()} disabled={hiding}>{hiding ? 'Hiding…' : 'Hide it'}</Button>
            <Button variant="outline" color="secondary" onClick={() => setAsking(false)} disabled={hiding}>Keep it</Button>
          </ButtonPair>
        </div>
      </Modal>
    </>
  );
};

export default GetStartedColumn;
