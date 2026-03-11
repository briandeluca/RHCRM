/**
 * UTM Normalization — Pure functions for cleaning and standardizing UTM parameters.
 * Applied server-side (authoritative) when processing pageview beacons and attribution records.
 */

export interface NormalizedUtm {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
}

const SOURCE_ALIASES: Record<string, string> = {
  ggl: 'google',
  fb: 'facebook',
  li: 'linkedin',
  ig: 'instagram',
  tw: 'twitter',
  yt: 'youtube',
  tiktok: 'tiktok',
};

const MEDIUM_ALIASES: Record<string, string> = {
  ppc: 'cpc',
  'paid-search': 'cpc',
  'social-paid': 'paid-social',
};

const MAX_LENGTH = 255;

function normalizeValue(val: string | undefined | null, aliases?: Record<string, string>): string | null {
  if (val === undefined || val === null) return null;
  let cleaned = val.trim().toLowerCase();
  if (!cleaned) return null;
  if (aliases && aliases[cleaned]) {
    cleaned = aliases[cleaned];
  }
  if (cleaned.length > MAX_LENGTH) {
    cleaned = cleaned.slice(0, MAX_LENGTH);
  }
  return cleaned;
}

export function normalizeUtm(raw: {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  content?: string | null;
  term?: string | null;
}): NormalizedUtm {
  return {
    source: normalizeValue(raw.source, SOURCE_ALIASES),
    medium: normalizeValue(raw.medium, MEDIUM_ALIASES),
    campaign: normalizeValue(raw.campaign),
    content: normalizeValue(raw.content),
    term: normalizeValue(raw.term),
  };
}
