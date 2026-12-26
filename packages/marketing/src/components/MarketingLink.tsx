/**
 * MarketingLink.tsx — Every in-site link on a marketing page
 *
 * A router Link that says where it came from. "/" sends a signed-in visitor
 * straight to the app, unless they clicked through from another marketing page
 * and so meant to read it; `fromMarketing` is how RootRoute (packages/ui) tells
 * the two apart. A bare <Link to="/"> here would bounce them out of the site.
 */

import { Link, type LinkProps } from 'react-router-dom';

export function MarketingLink(props: LinkProps) {
  return <Link state={{ fromMarketing: true }} {...props} />;
}
