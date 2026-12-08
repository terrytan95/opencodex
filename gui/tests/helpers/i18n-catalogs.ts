import { loadLocaleCatalog, LOCALE_NATIVE_NAMES, type Catalog, type Locale } from "../../src/i18n/loader";

export const DICTS = Object.fromEntries(await Promise.all(
  (Object.keys(LOCALE_NATIVE_NAMES) as Locale[]).map(async locale => [locale, await loadLocaleCatalog(locale)]),
)) as Record<Locale, Catalog>;
export type { Locale };
