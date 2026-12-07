import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LANGUAGE,
  EN_TRANSLATIONS,
  SUPPORTED_LANGUAGES,
  getLoadedLanguageDictionary,
  getLocalizedEntityField,
  loadLanguageDictionary,
  translateCategoryLabel,
  translateOccasionLabel,
  type LanguageCode,
  type LanguageOption,
  type TranslationDictionary,
  type TranslationKey,
} from '../i18n/translations';
import {
  formatLocalizedDate,
  translateOrderStatusLabel,
  translatePaymentMethodLabel,
  translatePaymentStatusLabel,
  translatePlaceText,
  translateVariantText,
} from '../i18n/bengaliAutoTranslate';
import { readStorage, STORAGE_KEYS, writeStorage } from '../storage/localStorageEngine';
import { useAuth } from './AuthContext';
import type { LocalizedEntityText } from '../types';

interface LanguageContextValue {
  language: LanguageCode;
  languages: LanguageOption[];
  setLanguage: (lang: LanguageCode) => void;
  t: (key: TranslationKey) => string;
  translateCategory: (
    name: string,
    translations?: Partial<Record<LanguageCode, LocalizedEntityText>>
  ) => string;
  translateOccasion: (occasion: string) => string;
  localizeEntity: (
    fallback: string,
    field: keyof LocalizedEntityText,
    translations?: Partial<Record<LanguageCode, LocalizedEntityText>>
  ) => string;
  translateOrderStatus: (status: string) => string;
  translatePaymentStatus: (status: string) => string;
  translatePaymentMethod: (method: string) => string;
  translateVariant: (text: string) => string;
  translatePlace: (text: string) => string;
  formatDate: (iso?: string, options?: Intl.DateTimeFormatOptions) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function isValidLanguage(value: unknown): value is LanguageCode {
  return value === 'en' || value === 'bn' || value === 'hi';
}

function readSavedLanguage(): LanguageCode {
  const stored = readStorage<string>(STORAGE_KEYS.LANGUAGE, DEFAULT_LANGUAGE);
  return isValidLanguage(stored) ? stored : DEFAULT_LANGUAGE;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { customerAccount } = useAuth();
  const [language, setLanguageState] = useState<LanguageCode>(() => readSavedLanguage());
  const [activeDict, setActiveDict] = useState<TranslationDictionary>(() =>
    getLoadedLanguageDictionary(readSavedLanguage())
  );

  // Lazy-load non-English dictionary chunk (bn / hi) only when selected or saved
  useEffect(() => {
    let cancelled = false;
    if (language === 'en') {
      setActiveDict(EN_TRANSLATIONS);
      return;
    }
    const alreadyLoaded = getLoadedLanguageDictionary(language);
    if (alreadyLoaded !== EN_TRANSLATIONS) {
      setActiveDict(alreadyLoaded);
      return;
    }
    void loadLanguageDictionary(language).then((dict) => {
      if (!cancelled) {
        setActiveDict(dict);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  // Sync per-user saved language preference when a registered user signs in
  useEffect(() => {
    const email = customerAccount?.email?.trim().toLowerCase();
    if (!email) return;
    const map = readStorage<Record<string, LanguageCode>>(STORAGE_KEYS.USER_LANGUAGES, {});
    const userPref = map[email];
    if (isValidLanguage(userPref) && userPref !== language) {
      setLanguageState(userPref);
      try {
        writeStorage(STORAGE_KEYS.LANGUAGE, userPref);
      } catch {
        // Ignore storage write errors
      }
    }
  }, [customerAccount?.email]);

  // Keep <html lang="..."> and .lang-bn (Tiro Bangla font switch) updated instantly without reload
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.documentElement.classList.toggle('lang-bn', language === 'bn');
    }
  }, [language]);

  const setLanguage = useCallback(
    (nextLang: LanguageCode) => {
      if (!isValidLanguage(nextLang)) return;
      setLanguageState(nextLang);
      if (nextLang !== 'en') {
        void loadLanguageDictionary(nextLang).then((dict) => {
          setActiveDict(dict);
        });
      } else {
        setActiveDict(EN_TRANSLATIONS);
      }
      if (typeof document !== 'undefined') {
        document.documentElement.lang = nextLang;
        document.documentElement.classList.toggle('lang-bn', nextLang === 'bn');
      }
      try {
        writeStorage(STORAGE_KEYS.LANGUAGE, nextLang);
        const email = customerAccount?.email?.trim().toLowerCase();
        if (email) {
          const map = readStorage<Record<string, LanguageCode>>(STORAGE_KEYS.USER_LANGUAGES, {});
          writeStorage(STORAGE_KEYS.USER_LANGUAGES, {
            ...map,
            [email]: nextLang,
          });
        }
      } catch {
        // Ignore storage write errors in restricted browsing modes
      }
    },
    [customerAccount?.email]
  );

  const t = useCallback(
    (key: TranslationKey): string => {
      return activeDict[key] ?? EN_TRANSLATIONS[key];
    },
    [activeDict]
  );

  const translateCategory = useCallback(
    (name: string, translations?: Partial<Record<LanguageCode, LocalizedEntityText>>) =>
      translateCategoryLabel(name, language, translations),
    [language]
  );

  const translateOccasion = useCallback(
    (occasion: string) => translateOccasionLabel(occasion, language),
    [language]
  );

  const localizeEntity = useCallback(
    (
      fallback: string,
      field: keyof LocalizedEntityText,
      translations?: Partial<Record<LanguageCode, LocalizedEntityText>>
    ) => getLocalizedEntityField(fallback, field, language, translations),
    [language]
  );

  const translateOrderStatus = useCallback(
    (status: string) => translateOrderStatusLabel(status, language),
    [language]
  );

  const translatePaymentStatus = useCallback(
    (status: string) => translatePaymentStatusLabel(status, language),
    [language]
  );

  const translatePaymentMethod = useCallback(
    (method: string) => translatePaymentMethodLabel(method, language),
    [language]
  );

  const translateVariant = useCallback(
    (text: string) => translateVariantText(text, language),
    [language]
  );

  const translatePlace = useCallback(
    (text: string) => translatePlaceText(text, language),
    [language]
  );

  const formatDate = useCallback(
    (iso?: string, options?: Intl.DateTimeFormatOptions) =>
      formatLocalizedDate(iso, language, options),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      languages: SUPPORTED_LANGUAGES,
      setLanguage,
      t,
      translateCategory,
      translateOccasion,
      localizeEntity,
      translateOrderStatus,
      translatePaymentStatus,
      translatePaymentMethod,
      translateVariant,
      translatePlace,
      formatDate,
    }),
    [
      language,
      setLanguage,
      t,
      translateCategory,
      translateOccasion,
      localizeEntity,
      translateOrderStatus,
      translatePaymentStatus,
      translatePaymentMethod,
      translateVariant,
      translatePlace,
      formatDate,
    ]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

const FALLBACK_LANGUAGE_CONTEXT: LanguageContextValue = {
  language: DEFAULT_LANGUAGE,
  languages: SUPPORTED_LANGUAGES,
  setLanguage: () => {},
  t: (key: TranslationKey) => EN_TRANSLATIONS[key],
  translateCategory: (name, translations) =>
    translateCategoryLabel(name, DEFAULT_LANGUAGE, translations),
  translateOccasion: (occasion) => translateOccasionLabel(occasion, DEFAULT_LANGUAGE),
  localizeEntity: (fallback, field, translations) =>
    getLocalizedEntityField(fallback, field, DEFAULT_LANGUAGE, translations),
  translateOrderStatus: (status) => translateOrderStatusLabel(status, DEFAULT_LANGUAGE),
  translatePaymentStatus: (status) => translatePaymentStatusLabel(status, DEFAULT_LANGUAGE),
  translatePaymentMethod: (method) => translatePaymentMethodLabel(method, DEFAULT_LANGUAGE),
  translateVariant: (text) => translateVariantText(text, DEFAULT_LANGUAGE),
  translatePlace: (text) => translatePlaceText(text, DEFAULT_LANGUAGE),
  formatDate: (iso, options) => formatLocalizedDate(iso, DEFAULT_LANGUAGE, options),
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  return ctx ?? FALLBACK_LANGUAGE_CONTEXT;
}

