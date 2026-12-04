/**
 * VenueLogos.tsx — The stores we're in
 *
 * Lives in the hero rather than down beside the testimonials. A player's first
 * question is "is my local shop on this?", and a venue's first question is
 * "who else is doing this?" — both are better answered above the fold than
 * eight sections later.
 *
 * Kept deliberately quiet: muted, no accent, no card. It's proof, not a
 * feature, and it sits between the CTA and the hero screenshot where anything
 * loud would compete with both.
 */

import logoGufWerribee from '../assets/logos/gufw.png';
import logoGufBallarat from '../assets/logos/gufb.png';
import logoTopTable from '../assets/logos/ttg.png';
import logoMiniMyths from '../assets/logos/mm.png';
import logoHavoc from '../assets/logos/hg.svg';

/*
 * Real venues, replacing the six dashed placeholders.
 *
 * Sized by HEIGHT rather than width. The artwork is all much wider than it is
 * tall, in varying degrees, so matching widths would leave the wordy ones tiny
 * and the compact ones enormous — a common way for a logo wall to look wrong
 * without anyone being able to say why.
 *
 * The files are white on transparent, so they're used as-is and simply dimmed:
 * a logo wall that shouts competes with the call to action directly above it.
 *
 * Mixed formats, and that's fine — height sizing doesn't care. The PNGs are
 * what those venues supplied; Havoc's came as vector, so it stays vector rather
 * than being flattened to match. Every one of them is full-bleed — ink to all
 * four edges of the artboard, checked rather than assumed — so equal box height
 * really is equal ink height.
 *
 * WHICH IS NOT THE SAME AS EQUAL OPTICAL SIZE, and Havoc is the proof. The
 * other four are two-line lockups, so each line of type is about half the box;
 * Havoc is a single line of caps filling the whole of it, and reads bolder than
 * its neighbours at the same height — most visibly on a tablet, where it wraps
 * onto a row of its own. That is a property of the lockup, not a mistake in the
 * sizing, and it is left alone deliberately: the alternative is a magic number
 * per logo that whoever adds the sixth one will not know to apply, and a venue
 * whose logo is quietly smaller than everybody else's. If this ever does need
 * correcting, correct it here with a note, not silently in the markup.
 */
const VENUES = [
  { name: 'Guf Werribee',         src: logoGufWerribee },
  { name: 'Guf Ballarat',         src: logoGufBallarat },
  { name: 'Top Table Games',      src: logoTopTable },
  { name: 'Mini Myths Clubhouse', src: logoMiniMyths },
  { name: 'Havoc Games',          src: logoHavoc },
];

export function VenueLogos({ label }: { label: string }) {
  return (
    <div className="mt-12">
      <p
        className="text-center text-[0.6875rem] font-semibold uppercase"
        style={{ letterSpacing: '0.14em', color: 'var(--mk-text-muted)' }}
      >
        {label}
      </p>

      <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-10 gap-y-7 md:gap-x-14">
        {VENUES.map(venue => (
          <li key={venue.name} className="flex items-center">
            <img
              src={venue.src}
              /* The venue name is the information here — a decorative alt would
                 make the row meaningless to anyone not looking at it. */
              alt={venue.name}
              className="h-6 w-auto md:h-7"
              style={{ opacity: 0.72 }}
              loading="lazy"
              decoding="async"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
