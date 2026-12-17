import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { DEFAULT_LANGUAGE, translations } from './translations';

const LanguageContext = createContext(null);
export function LanguageProvider({ children }) {
  const language = DEFAULT_LANGUAGE;
  const dir = 'ltr';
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

  const context = useMemo(() => ({ language, dir, t }), [language, dir, t]);
  return <LanguageContext.Provider value={context}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
}
