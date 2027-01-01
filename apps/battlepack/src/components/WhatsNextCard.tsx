/**
 * WhatsNextCard.tsx — the editor's answer to "now what?", above the document.
 *
 * It speaks up twice and is otherwise absent:
 *
 *   ready      — a draft with nothing left to fill in. Says it can be
 *                published, and offers a few extras that suit the event.
 *   published  — the moment after publishing. Copy the link, and whatever else
 *                applies: holding tables, the big screen.
 *
 * Dismissing it lasts as long as the editor is open. It never blocks anything,
 * and Publish in the left list is still where publishing happens.
 */

import { useEffect, useState } from 'react';
import { AddCircle, Button, Copy, CloseCircle, ExternalLink, Rocket } from '@battleplans/ui';
import GuideModal from './GuideModal';
import type { GuideKey } from '../lib/guides';
import { SITE, boardUrl, publicUrl } from '../lib/packs';

export interface WhatsNextSuggestion { key: string; label: string }

export type WhatsNextCardProps = { onDismiss: () => void } & (
  | {
      stage: 'ready';
      suggestions: WhatsNextSuggestion[];
      onAdd: (key: string) => void;
      onPublish: () => void;
    }
  | {
      stage: 'published';
      slug: string;
      onCopied: () => void;
      /** Only where the venue has tables to hold and this event isn't holding any. */
      onHoldTables?: () => void;
      /** Scored events only: open the board, or go and switch it on. */
      board?: { live: true } | { live: false; onSetUp: () => void };
    }
);

/** How long the button says "Copied". */
const COPIED_MS = 1600;

function CopyLink({ slug, onCopied }: { slug: string; onCopied: () => void }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), COPIED_MS);
    return () => clearTimeout(t);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl(slug));
      setState('done');
      onCopied();
    } catch {
      setState('error');
    }
  };
  return (
    <Button size="sm" leftIcon={<Copy className="w-4 h-4" />} onClick={() => void copy()}>
      {state === 'done' ? 'Copied' : state === 'error' ? 'Couldn’t copy' : 'Copy link'}
    </Button>
  );
}

const WhatsNextCard = (props: WhatsNextCardProps) => {
  const [guide, setGuide] = useState<GuideKey | null>(null);
  const ready = props.stage === 'ready';

  return (
    <section
      aria-label="What’s next"
      className="mx-auto mb-2 lg:mb-4 w-full max-w-4xl flex flex-col gap-3 p-4 bg-gray-800 border border-primary-700 rounded-lg shadow-md"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <h2 className="font-heading text-lg leading-6 text-white">
            {ready ? 'Ready to publish' : 'Your event is live'}
          </h2>
          {props.stage === 'ready' ? (
            <p className="font-body text-sm text-gray-300">
              {props.suggestions.length > 0
                ? 'Everything it needs is filled in. Publish it now, or add a little more first.'
                : 'Everything it needs is filled in. You can keep editing after you publish.'}
            </p>
          ) : (
            <p className="font-body text-sm text-gray-300 break-words">
              Anyone can read it at {SITE}/<span className="text-white">{props.slug}</span>. Send people the link.
            </p>
          )}
        </div>
        <Button size="sm" variant="ghost" color="secondary" aria-label="Dismiss" onClick={props.onDismiss}>
          <CloseCircle className="w-4 h-4" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {props.stage === 'ready' ? (
          <>
            <Button size="sm" leftIcon={<Rocket className="w-4 h-4" />} onClick={props.onPublish}>Go to Publish</Button>
            {props.suggestions.map(s => (
              <Button key={s.key} size="sm" variant="outline" leftIcon={<AddCircle className="w-4 h-4" />} onClick={() => props.onAdd(s.key)}>
                {s.label}
              </Button>
            ))}
          </>
        ) : (
          <>
            <CopyLink slug={props.slug} onCopied={props.onCopied} />
            <Button size="sm" variant="outline" href={publicUrl(props.slug)} external leftIcon={<ExternalLink className="w-4 h-4" />}>
              View event page
            </Button>
            {props.onHoldTables && (
              <Button size="sm" variant="outline" onClick={props.onHoldTables}>Hold tables</Button>
            )}
            {props.board?.live && (
              <Button size="sm" variant="outline" href={boardUrl(props.slug)} external>Open big screen</Button>
            )}
            {props.board && !props.board.live && (
              <Button size="sm" variant="outline" onClick={props.board.onSetUp}>Set up big screen</Button>
            )}
          </>
        )}
        <Button size="sm" variant="ghost" color="secondary" onClick={() => setGuide(ready ? 'publish' : 'run')}>
          {ready ? 'About publishing' : 'Running the day'}
        </Button>
      </div>

      <GuideModal guide={guide} onClose={() => setGuide(null)} />
    </section>
  );
};

export default WhatsNextCard;
