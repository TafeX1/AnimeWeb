'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { t as translate } from '@/lib/i18n';

const AppContext = createContext(null);

export function AppProviders({ children }) {
  const [lang, setLang] = useState('en');
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const isMountedRef = useRef(true);

  const applyDirection = useCallback((nextLang) => {
    const dir = nextLang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', nextLang);
  }, []);

  useEffect(() => {
    const savedLang = typeof window !== 'undefined' ? window.localStorage.getItem('animeweb_lang') : null;
    const initial = savedLang === 'ar' ? 'ar' : 'en';
    setLang(initial);
    applyDirection(initial);
  }, [applyDirection]);

  const fetchProfile = useCallback(async (userId) => {
    if (!userId) {
      if (isMountedRef.current) setProfile(null);
      return null;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, banner_url, role, strikes_count, is_banned, preferred_lang, created_at')
      .eq('id', userId)
      .maybeSingle();

    if (!error && isMountedRef.current) {
      setProfile(data ?? null);
    }
    return data ?? null;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMountedRef.current) return;
      const currentSession = data?.session ?? null;
      setSession(currentSession);
      if (currentSession?.user?.id) {
        fetchProfile(currentSession.user.id).finally(() => {
          if (isMountedRef.current) setAuthLoading(false);
        });
      } else {
        setAuthLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMountedRef.current) return;
      setSession(nextSession ?? null);
      if (nextSession?.user?.id) {
        fetchProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      isMountedRef.current = false;
      listener?.subscription?.unsubscribe();
    };
  }, [fetchProfile]);

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next = prev === 'en' ? 'ar' : 'en';
      applyDirection(next);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('animeweb_lang', next);
      }
      return next;
    });
  }, [applyDirection]);

  const setAppLang = useCallback((nextLang) => {
    const valid = nextLang === 'ar' ? 'ar' : 'en';
    setLang(valid);
    applyDirection(valid);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('animeweb_lang', valid);
    }
  }, [applyDirection]);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return null;
    return fetchProfile(session.user.id);
  }, [fetchProfile, session?.user?.id]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    if (isMountedRef.current) {
      setSession(null);
      setProfile(null);
    }
  }, []);

  const value = {
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    t: (key) => translate(lang, key),
    toggleLang,
    setAppLang,
    session,
    user: session?.user ?? null,
    profile,
    setProfile,
    authLoading,
    refreshProfile,
    signOut,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProviders');
  }
  return ctx;
}
