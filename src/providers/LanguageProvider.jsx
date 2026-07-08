import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import en from '../i18n/en.json';
import ar from '../i18n/ar.json';

const dictionaries = { ar, en };
const LanguageContext = createContext(null);

const getNested = (source, path) =>
  path.split('.').reduce((value, key) => (value == null ? value : value[key]), source);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => localStorage.getItem('elevate-language') || 'ar');

  const dictionary = dictionaries[language] || dictionaries.ar;
  const dir = dictionary.meta.dir;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    localStorage.setItem('elevate-language', language);
  }, [dir, language]);

  const value = useMemo(
    () => ({
      language,
      dir,
      setLanguage: setLanguageState,
      t(path, fallback = path) {
        const translated = getNested(dictionary, path);
        return translated == null ? fallback : translated;
      }
    }),
    [dictionary, dir, language]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
