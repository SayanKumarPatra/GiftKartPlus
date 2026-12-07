import type { LocalizedEntityText, SupportedLanguage } from '../types';
import { autoTranslateToBengali } from './bengaliAutoTranslate';
import { EN_TRANSLATIONS, type TranslationKey } from './translations.en';

export type LanguageCode = SupportedLanguage;
export type { TranslationKey };
export { EN_TRANSLATIONS };

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  shortLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', shortLabel: 'EN' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', shortLabel: 'বাংলা' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', shortLabel: 'हिन्दी' },
];

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export const LANGUAGE_UPDATED_LABELS: Record<LanguageCode, string> = {
  en: 'Language updated',
  bn: 'ভাষা পরিবর্তন হয়েছে',
  hi: 'भाषा अपडेट हो गई',
};

export type TranslationDictionary = Record<TranslationKey, string>;

const loadedDictionaries: Partial<Record<LanguageCode, TranslationDictionary>> = {
  en: EN_TRANSLATIONS,
};

const pendingLoads: Partial<Record<LanguageCode, Promise<TranslationDictionary>>> = {};

export function getLoadedLanguageDictionary(
  lang: LanguageCode
): TranslationDictionary {
  return loadedDictionaries[lang] ?? EN_TRANSLATIONS;
}

/**
 * Dynamically code-splits Bengali (~35 KB) and Hindi (~33 KB) dictionaries so
 * English visitors, Admin Panel, and Delivery Portal download 0 KB of unused translations.
 */
export async function loadLanguageDictionary(
  lang: LanguageCode
): Promise<TranslationDictionary> {
  if (loadedDictionaries[lang]) {
    return loadedDictionaries[lang]!;
  }
  if (!pendingLoads[lang]) {
    pendingLoads[lang] = (async () => {
      if (lang === 'bn') {
        const mod = await import('./translations.bn');
        loadedDictionaries.bn = mod.BN_TRANSLATIONS;
        return mod.BN_TRANSLATIONS;
      }
      if (lang === 'hi') {
        const mod = await import('./translations.hi');
        loadedDictionaries.hi = mod.HI_TRANSLATIONS;
        return mod.HI_TRANSLATIONS;
      }
      return EN_TRANSLATIONS;
    })();
  }
  return pendingLoads[lang]!;
}

/**
 * Built-in localized labels for known default & live categories & occasions.
 * For Bengali ('bn'), falls back to smart Bengali auto-translation if explicit Admin Bengali isn't entered.
 */
const BUILTIN_CATEGORY_LABELS: Record<string, Record<LanguageCode, string>> = {
  'all gifts': { en: 'All Gifts', bn: 'সব উপহার', hi: 'सभी गिफ्ट्स' },
  'coffee mugs': { en: 'Coffee Mugs', bn: 'কফি মগ', hi: 'कॉफी मग' },
  'coffee mug': { en: 'Coffee Mug', bn: 'কফি মগ', hi: 'कॉफी मग' },
  'home decor': { en: 'Home Decor', bn: 'হোম ডেকর', hi: 'होम डेकोर' },
  keychain: { en: 'KeyChain', bn: 'কী-চেইন', hi: 'की-चेन' },
  'key chains': { en: 'Key Chains', bn: 'কী-চেইন', hi: 'की-चेन' },
  'photo frame': { en: 'Photo Frame', bn: 'ফটো ফ্রেম', hi: 'फोटो फ्रेम' },
  'photo frames': { en: 'Photo Frames', bn: 'ফটো ফ্রেম', hi: 'फोटो फ्रेम' },
  't-shirt prints': { en: 'T-Shirt Prints', bn: 'টি-শার্ট প্রিন্ট', hi: 'टी-शर्ट प्रिंट' },
  't-shirt print': { en: 'T-Shirt Print', bn: 'টি-শার্ট প্রিন্ট', hi: 'टी-शर्ट प्रिंट' },
  'hand made': { en: 'Hand Made', bn: 'হ্যান্ড মেইড', hi: 'हैंडमेड' },
  handmade: { en: 'Hand Made', bn: 'হ্যান্ড মেইড', hi: 'हैंडमेड' },
  'gifts bag + box': { en: 'Gifts Bag + Box', bn: 'গিফট ব্যাগ ও বক্স', hi: 'गिफ्ट बैग व बॉक्स' },
  'gift hamper box': { en: 'Gift Hamper Box', bn: 'গিফট হ্যাম্পার বক্স', hi: 'गिफ्ट हैम्पर बॉक्स' },
  'led lighting': { en: 'LED Lighting', bn: 'এলইডি লাইটিং', hi: 'एलईडी लाइटिंग' },
  'led lamps': { en: 'LED Lamps', bn: 'এলইডি ল্যাম্প', hi: 'एलईडी लैंप' },
  'pvc card': { en: 'PVC Card', bn: 'পিভিসি কার্ড', hi: 'पीवीसी कार्ड' },
  'custom bottles': { en: 'Custom Bottles', bn: 'কাস্টম বোতল', hi: 'कस्टम बोतल' },
  'customized gifts': { en: 'Customized Gifts', bn: 'কাস্টমাইজড উপহার', hi: 'कस्टमाइज़्ड गिफ्ट्स' },
  'personalized gifts': { en: 'Personalized Gifts', bn: 'পার্সোনালাইজড উপহার', hi: 'पर्सनलाइज़्ड गिफ्ट्स' },
  'corporate gifts': { en: 'Corporate Gifts', bn: 'কর্পোরেট উপহার', hi: 'कॉर्पोरेट गिफ्ट्स' },
  'couple gifts': { en: 'Couple Gifts', bn: 'কাপল উপহার', hi: 'कपल गिफ्ट्स' },
};

const BUILTIN_OCCASION_LABELS: Record<string, Record<LanguageCode, string>> = {
  birthday: { en: 'Birthday', bn: 'জন্মদিন', hi: 'जन्मदिन' },
  anniversary: { en: 'Anniversary', bn: 'বার্ষিকী', hi: 'सालगिरह' },
  friendship: { en: 'Friendship', bn: 'বন্ধুত্ব', hi: 'दोस्ती' },
  couple: { en: 'Couple', bn: 'কাপল', hi: 'कपल' },
  corporate: { en: 'Corporate', bn: 'কর্পোরেট', hi: 'कॉर्पोरेट' },
  'return gifts': { en: 'Return Gifts', bn: 'রিটার্ন গিফট', hi: 'रिटर्न गिफ्ट' },
  festival: { en: 'Festival', bn: 'উৎসব', hi: 'त्योहार' },
  'special occasion': { en: 'Special Occasion', bn: 'বিশেষ উপলক্ষ', hi: 'खास अवसर' },
  wedding: { en: 'Wedding', bn: 'বিবাহ', hi: 'शादी' },
  'thank you': { en: 'Thank You', bn: 'ধন্যবাদ', hi: 'धन्यवाद' },
};

export function translateCategoryLabel(
  name: string,
  lang: LanguageCode,
  translations?: Partial<Record<LanguageCode, LocalizedEntityText>>
): string {
  const explicit = translations?.[lang]?.name?.trim();
  if (explicit) return explicit;
  const key = name.trim().toLowerCase();
  const builtin = BUILTIN_CATEGORY_LABELS[key]?.[lang];
  if (builtin) return builtin;
  if (lang === 'bn') {
    return autoTranslateToBengali(name, 'name');
  }
  return name;
}

export function translateOccasionLabel(occasion: string, lang: LanguageCode): string {
  const key = occasion.trim().toLowerCase();
  const builtin = BUILTIN_OCCASION_LABELS[key]?.[lang];
  if (builtin) return builtin;
  if (lang === 'bn') {
    return autoTranslateToBengali(occasion, 'name');
  }
  return occasion;
}

export function getLocalizedEntityField(
  fallback: string,
  field: keyof LocalizedEntityText,
  lang: LanguageCode,
  translations?: Partial<Record<LanguageCode, LocalizedEntityText>>
): string {
  const translated = translations?.[lang]?.[field]?.trim();
  if (translated) return translated;
  if (lang === 'bn' && fallback) {
    return autoTranslateToBengali(
      fallback,
      field === 'description' || field === 'shortDescription' ? 'description' : 'name'
    );
  }
  return fallback;
}
