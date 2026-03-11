/**
 * Referrer Classification — Pure function for classifying traffic sources.
 * Priority: UTM medium → referrer domain → direct.
 */

export type ReferrerType = 'direct' | 'organic' | 'paid' | 'social' | 'email' | 'referral';

export interface ReferrerClassification {
  referrerType: ReferrerType;
  referrerSource: string | null;
}

const PAID_MEDIUMS = new Set(['cpc', 'ppc', 'paid-social', 'display', 'retargeting', 'paid', 'cpv', 'cpm']);
const EMAIL_MEDIUMS = new Set(['email', 'e-mail', 'newsletter']);
const SOCIAL_MEDIUMS = new Set(['social', 'organic-social', 'social-media']);

const SEARCH_ENGINES: Record<string, string> = {
  'google': 'google',
  'bing': 'bing',
  'duckduckgo': 'duckduckgo',
  'yahoo': 'yahoo',
  'baidu': 'baidu',
  'yandex': 'yandex',
  'ecosia': 'ecosia',
};

const SOCIAL_DOMAINS: Record<string, string> = {
  'facebook': 'facebook',
  'linkedin': 'linkedin',
  'twitter': 'twitter',
  'x': 'twitter',
  'instagram': 'instagram',
  'youtube': 'youtube',
  'tiktok': 'tiktok',
  'reddit': 'reddit',
  'pinterest': 'pinterest',
  'threads': 'threads',
};

function extractDomainBase(hostname: string): string | null {
  // Strip www. prefix, then take the domain name without TLD
  const clean = hostname.replace(/^www\./, '');
  const parts = clean.split('.');
  if (parts.length < 2) return null;
  // Return the second-level domain (e.g., "google" from "google.com")
  return parts[parts.length - 2];
}

export function classifyReferrer(
  referrerUrl: string | null | undefined,
  utmMedium: string | null | undefined,
): ReferrerClassification {
  // 1. UTM medium takes priority
  if (utmMedium) {
    const medium = utmMedium.toLowerCase().trim();
    if (PAID_MEDIUMS.has(medium)) return { referrerType: 'paid', referrerSource: null };
    if (EMAIL_MEDIUMS.has(medium)) return { referrerType: 'email', referrerSource: null };
    if (SOCIAL_MEDIUMS.has(medium)) return { referrerType: 'social', referrerSource: null };
    if (medium === 'organic') return { referrerType: 'organic', referrerSource: null };
    if (medium === 'referral') return { referrerType: 'referral', referrerSource: null };
  }

  // 2. Classify by referrer domain
  if (!referrerUrl) return { referrerType: 'direct', referrerSource: null };

  let hostname: string;
  try {
    hostname = new URL(referrerUrl).hostname;
  } catch {
    return { referrerType: 'direct', referrerSource: null };
  }

  const domainBase = extractDomainBase(hostname);
  if (!domainBase) return { referrerType: 'referral', referrerSource: hostname };

  // Check search engines
  if (SEARCH_ENGINES[domainBase]) {
    return { referrerType: 'organic', referrerSource: SEARCH_ENGINES[domainBase] };
  }

  // Check social platforms
  if (SOCIAL_DOMAINS[domainBase]) {
    return { referrerType: 'social', referrerSource: SOCIAL_DOMAINS[domainBase] };
  }

  // Everything else is a referral
  return { referrerType: 'referral', referrerSource: hostname };
}
