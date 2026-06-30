import en from './locales/en.json';
import de from './locales/de.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import it from './locales/it.json';
import hi from './locales/hi.json';
import {
  DEFAULT_LANGUAGE,
  I18nBundle,
  SUPPORTED_LANGUAGES,
  SupportedLanguage,
} from './i18n.model';

/**
 * Per-language UI string bundles for the console frontend. The bundles are
 * committed JSON, imported statically at module load (bundled into the function
 * build), never read from a database. en is the complete source of truth; other
 * languages may lag and any unsupported language falls back to en.
 */
const BUNDLES: Record<SupportedLanguage, Record<string, string>> = {
  en,
  de,
  fr,
  es,
  it,
  hi,
};

function isSupported(lang: string): lang is SupportedLanguage {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(lang);
}

export function getSupportedLanguages(): readonly string[] {
  return SUPPORTED_LANGUAGES;
}

export function getBundle(lang: string): I18nBundle {
  const resolved = isSupported(lang) ? lang : DEFAULT_LANGUAGE;
  return { lang: resolved, strings: BUNDLES[resolved] };
}
