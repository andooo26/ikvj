// What the search bar opens, and how YouTube URLs are classified. Pure so it
// can be shared by the reducer, the player and tests.

const VIDEO_ID_PATTERNS = [
  /[?&]v=([\w-]{11})/,
  /youtu\.be\/([\w-]{11})/,
  /youtube\.com\/embed\/([\w-]{11})/,
  /youtube\.com\/shorts\/([\w-]{11})/,
  /youtube\.com\/live\/([\w-]{11})/,
];

export const YOUTUBE_HOME = 'https://www.youtube.com/';

export function videoId(url: string): string | null {
  for (const re of VIDEO_ID_PATTERNS) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

/**
 * The YouTube search for search-bar input, or null when it is empty. Always a
 * search, URLs included: names can have dots in them ("Mr.Children"), and
 * guessing which are sites ended in blank error pages.
 */
export function searchUrl(raw: string): string | null {
  const input = raw.trim();
  return input ? `https://www.youtube.com/results?search_query=${encodeURIComponent(input)}` : null;
}

export function isYouTubeUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

/**
 * Google's account pages (sign-in, consent, the prompts after it), which the
 * preview reaches through YouTube's own "Sign in" and which show the user's
 * address. Other Google sites (Drive videos, say) are ordinary pages.
 */
function isGoogleAccountUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return /^(accounts|myaccount|consent|gds)\.google\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(host);
  } catch {
    return false;
  }
}

/**
 * What the page is, which decides what is output:
 *  - 'watch'  YouTube playback page -> collapsed to the video, output live
 *  - 'browse' any other YouTube page (home, search, channel) -> output black,
 *             so the YouTube UI never leaks to the projector; Google's
 *             sign-in pages too, for the same reason
 *  - 'other'  any other URL -> output as is
 */
export type PageKind = 'watch' | 'browse' | 'other';

export function pageKind(url: string): PageKind {
  if (isGoogleAccountUrl(url)) return 'browse';
  if (!isYouTubeUrl(url)) return 'other';
  return /youtube\.com\/(watch|shorts\/|live\/)|youtu\.be\//.test(url) ? 'watch' : 'browse';
}

/** YouTube playback-quality targets ('highest' = best available). */
export const QUALITIES = [
  'highest',
  'auto',
  'hd2160',
  'hd1440',
  'hd1080',
  'hd720',
  'large',
  'medium',
] as const;
export type Quality = (typeof QUALITIES)[number];

export const QUALITY_LABEL: Record<Quality, string> = {
  highest: 'Max',
  auto: 'Auto',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
};
