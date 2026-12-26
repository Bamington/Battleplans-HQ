/**
 * Hero.tsx — Opening section
 *
 * One of only two accent moments on the page (the other is the closing CTA).
 * The radial glow sits behind the headline and fades out well before the
 * screenshot, so the frame's own underglow stays the brightest thing below
 * the fold.
 */

import React from 'react';
import { CTAButton, ArrowLink } from './Button';
import { ScreenshotFrame, type MockVariant } from './ScreenshotFrame';
import { Reveal } from './Section';
import { useSignInSwap } from '../brand';

interface HeroProps {
  title: React.ReactNode;
  lead: string;
  /** Optional: the venue page leads with the secondary link alone. */
  primaryCta?: { to: string; label: string };
  secondaryCta: { to: string; label: string };
  /**
   * Set when the headline carries its own <br> breaks and one of those lines
   * is long. Keeps the desktop size and scales down harder on phones, so the
   * lines the copy asked for survive instead of wrapping in half.
   */
  longTitle?: boolean;
  /** Small reassurance under the buttons — never a promise about future pricing. */
  note: string;
  /**
   * A proof strip directly under the note — BattlePlan puts its venue logos
   * here. A slot rather than a component, because what counts as proof differs
   * per app and the logos are one app's assets, not the system's.
   */
  proof?: React.ReactNode;
  /** Usage figures. Placeholder until there are real ones worth showing. */
  trustLine?: string;
  mock?: MockVariant;
  /** Real screenshot. Falls back to the placeholder mock when absent. */
  src?: string;
  /** Phone-width capture, swapped in below md. */
  srcMobile?: string;
  alt?: string;
  /** Match the asset's shape so the hero isn't cropped by the frame. */
  aspect?: string;
  /**
   * An interactive replica in place of the product shot — see the apps'
   * demos. It brings its OWN frame, hero glow included, because a demo sizes
   * itself to its content rather than to an aspect ratio the frame imposes.
   * When present, `mock`, `src`, `alt` and `aspect` are unused.
   */
  demo?: React.ReactNode;
}

export function Hero({
  title,
  lead,
  primaryCta: primary,
  secondaryCta: secondary,
  longTitle = false,
  note,
  proof,
  trustLine,
  mock = 'columns',
  src,
  srcMobile,
  alt,
  aspect = 'aspect-[16/10]',
  demo,
}: HeroProps) {
  const swap = useSignInSwap();
  const primaryCta = primary && swap(primary);
  const secondaryCta = swap(secondary);
  return (
    <section className="mk-surface-base mk-glow relative overflow-hidden pt-[124px] pb-20 md:pt-[152px] md:pb-28 lg:pb-32">
      <div className="relative z-[1] mx-auto w-full max-w-[1200px] px-6 md:px-8 lg:px-12">
        {/*
          Wider than a comfortable measure would suggest, because the headline
          sets its own line breaks with <br>. At the top of the display clamp
          the longest line needs ~870px, and the old 880px block with a 16ch cap
          on the h1 re-wrapped every line it was given. The lead paragraph keeps
          its own 52ch measure, so widening this doesn't stretch the body copy.
        */}
        <div className="mx-auto max-w-[1000px] text-center">
          <Reveal>
            <h1 className={`mk-display-1 mx-auto ${longTitle ? 'mk-display-1-long' : ''}`}>
              {title}
            </h1>
          </Reveal>

          <Reveal delay={60}>
            <p className="mk-lead mx-auto mt-7 max-w-[52ch]">{lead}</p>
          </Reveal>

          <Reveal delay={120}>
            <div className="mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row">
              {primaryCta && <CTAButton to={primaryCta.to}>{primaryCta.label}</CTAButton>}
              <ArrowLink to={secondaryCta.to}>{secondaryCta.label}</ArrowLink>
            </div>
            <p className="mk-caption mt-5">{note}</p>
          </Reveal>

          {proof && <Reveal delay={180}>{proof}</Reveal>}
        </div>

        <Reveal delay={240} className="mt-16 md:mt-20">
          {demo ?? (
            <ScreenshotFrame hero mock={mock} src={src} srcMobile={srcMobile} alt={alt} aspect={aspect} />
          )}
        </Reveal>

        {trustLine && (
          <Reveal delay={300}>
            <p className="mk-caption mt-10 text-center">{trustLine}</p>
          </Reveal>
        )}
      </div>
    </section>
  );
}
