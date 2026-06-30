export interface I18nBundle {
  lang: string;
  strings: Record<string, string>;
}

// Supported UI languages. 'en' is the default and the complete source of truth;
// other bundles may lag behind, and any unknown language falls back to 'en'.
export const SUPPORTED_LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'hi'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: SupportedLanguage = 'en';
