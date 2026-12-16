export interface TopicTheme {
  slug: string;
  surface: string;
  border: string;
  borderStrong: string;
  badgeBg: string;
  badgeText: string;
  mutedText: string;
  dot: string;
}

export const CANONICAL_TOPIC_THEMES: Record<string, TopicTheme> = {
  nasional: {
    slug: "nasional",
    surface: "#FDEFB8",
    border: "#EBD584",
    borderStrong: "#D6B754",
    badgeBg: "#F5DC86",
    badgeText: "#4B3502",
    mutedText: "#634808",
    dot: "#B47D06",
  },
  ekonomi: {
    slug: "ekonomi",
    surface: "#D8F1E5",
    border: "#B0DEC9",
    borderStrong: "#7EC4A6",
    badgeBg: "#BDE7D3",
    badgeText: "#0E3F2D",
    mutedText: "#1E5943",
    dot: "#157A54",
  },
  teknologi: {
    slug: "teknologi",
    surface: "#D7EAFF",
    border: "#ADCEFA",
    borderStrong: "#7BB0F4",
    badgeBg: "#BCD9FD",
    badgeText: "#103866",
    mutedText: "#1E4E82",
    dot: "#1E66CC",
  },
  internasional: {
    slug: "internasional",
    surface: "#E5DDFF",
    border: "#C4B4F8",
    borderStrong: "#9E87F0",
    badgeBg: "#D2C4FE",
    badgeText: "#2F1E6B",
    mutedText: "#453287",
    dot: "#5B3CC4",
  },
  olahraga: {
    slug: "olahraga",
    surface: "#FCE1CE",
    border: "#F0BF9C",
    borderStrong: "#E09C6E",
    badgeBg: "#F7CBAE",
    badgeText: "#5B270B",
    mutedText: "#733716",
    dot: "#C2551C",
  },
  hiburan: {
    slug: "hiburan",
    surface: "#FDDCE4",
    border: "#F2B4C2",
    borderStrong: "#E48B9F",
    badgeBg: "#F9C4D0",
    badgeText: "#611429",
    mutedText: "#7A233A",
    dot: "#C43258",
  },
  "gaya-hidup": {
    slug: "gaya-hidup",
    surface: "#E6F2CE",
    border: "#C5DB9B",
    borderStrong: "#9EC263",
    badgeBg: "#D4E8AF",
    badgeText: "#2A410B",
    mutedText: "#3E5917",
    dot: "#548219",
  },
  otomotif: {
    slug: "otomotif",
    surface: "#DCE7F5",
    border: "#B6CBE6",
    borderStrong: "#8AAAD4",
    badgeBg: "#C6D8EE",
    badgeText: "#1B314F",
    mutedText: "#2B466B",
    dot: "#365E94",
  },
};

export const FALLBACK_TOPIC_THEME: TopicTheme = {
  slug: "default",
  surface: "#FFFFFF",
  border: "#E6E4DD",
  borderStrong: "#D3D0C7",
  badgeBg: "#F1F0EC",
  badgeText: "#151619",
  mutedText: "#5C616B",
  dot: "#5C616B",
};

/**
 * Returns the tactile pastel theme tokens for a canonical NewsBit topic slug,
 * falling back to warm pearl when the slug is missing or unrecognized.
 */
export function getTopicTheme(slug?: string | null): TopicTheme {
  const normalized = slug?.trim().toLowerCase();
  if (!normalized) {
    return FALLBACK_TOPIC_THEME;
  }
  return CANONICAL_TOPIC_THEMES[normalized] ?? FALLBACK_TOPIC_THEME;
}
