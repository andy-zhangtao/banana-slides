/** Product brand — keep UI copy on these constants. */
export const BRAND = {
  zh: {
    name: '梦幻 PPT',
    short: '梦幻',
  },
  en: {
    name: 'DreamPPT',
    short: 'DreamPPT',
  },
} as const;

export function brandName(localeZh: boolean): string {
  return localeZh ? BRAND.zh.name : BRAND.en.name;
}

export function brandShort(localeZh: boolean): string {
  return localeZh ? BRAND.zh.short : BRAND.en.short;
}
