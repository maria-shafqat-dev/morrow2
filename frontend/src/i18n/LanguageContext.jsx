import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LANGUAGE, RTL_LANGUAGES, SUPPORTED_LANGUAGES, translations } from './translations';

const LanguageContext = createContext(null);
const STORAGE_KEY = 'brandora_lang';

function getInitialLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return SUPPORTED_LANGUAGES.some((item) => item.code === saved) ? saved : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(getInitialLanguage);
  const setLanguage = useCallback((next) => {
    if (!SUPPORTED_LANGUAGES.some((item) => item.code === next)) return;
    setLanguageState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage may be disabled */ }
  }, []);

  const dir = RTL_LANGUAGES.includes(language) ? 'rtl' : 'ltr';
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  const t = useCallback((key, vars = {}) => {
    const value = key.split('.').reduce((obj, part) => (obj == null ? undefined : obj[part]), translations[language])
      ?? key.split('.').reduce((obj, part) => (obj == null ? undefined : obj[part]), translations[DEFAULT_LANGUAGE]);
    if (typeof value !== 'string') return key;
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
    );
  }, [language]);

  const context = useMemo(() => ({ language, setLanguage, dir, t }), [language, setLanguage, dir, t]);
  return <LanguageContext.Provider value={context}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
}
