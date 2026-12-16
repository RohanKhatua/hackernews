/**
 * Story links for newsletter emails, kept free of react-email so they can be
 * tested on their own.
 *
 * The daily Top 5 is the same email for every subscriber except for the
 * tracking token in its links. Rendering the react-email template once per
 * subscriber made the send's CPU grow with the list, on a plan that allows
 * 10 ms of CPU per request. So the broadcast renders the email once with
 * TRACKING_TOKEN_PLACEHOLDER in place of the token, and `fillTrackingToken`
 * swaps in each subscriber's token as plain text.
 */

/**
 * Only letters and underscores, so encodeURIComponent and React's attribute
 * escaping both leave it exactly as written.
 */
export const TRACKING_TOKEN_PLACEHOLDER = "__HN_TRACKING_TOKEN__";

export interface LinkableStory {
  id: number;
  url?: string;
}

/**
 * Builds the story links for one email. When `trackingToken` is present
 * (subscriber emails), article and comment links are wrapped through
 * /api/track so clicks feed recommendations; test emails to non-subscribers
 * get plain links.
 */
export function buildStoryLinks(
  story: LinkableStory,
  appUrl: string,
  trackingToken: string | null,
) {
  const itemUrl = `${appUrl}/item/${story.id}`;
  const track = (target?: string) => {
    if (!trackingToken) return target ?? itemUrl;
    const to = target
      ? `&to=${encodeURIComponent(Buffer.from(target).toString("base64url"))}`
      : "";
    return `${appUrl}/api/track?token=${encodeURIComponent(
      trackingToken,
    )}&storyId=${story.id}${to}`;
  };

  return {
    href: story.url ? track(story.url) : track(),
    commentsHref: track(itemUrl),
  };
}

/** Puts one subscriber's tracking token into an email rendered with the placeholder. */
export function fillTrackingToken(html: string, trackingToken: string) {
  return html.replaceAll(
    TRACKING_TOKEN_PLACEHOLDER,
    encodeURIComponent(trackingToken),
  );
}
