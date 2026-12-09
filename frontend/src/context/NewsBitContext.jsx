import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  DATE_PRESETS,
  DEFAULT_CHAT_PINS,
  DEFAULT_PINS,
  INITIAL_ARTICLES,
} from '../data/articles';

const STORAGE_KEYS = {
  PINS: 'newsbit_pins',
  CHAT_PINS: 'newsbit_chat_pins',
  USER: 'newsbit_user',
  CHAT_QUOTA: 'newsbit_chat_quota',
  TOPIC_QUOTA: 'newsbit_topic_quota',
  DATE_FILTER: 'newsbit_date_filter',
  CUSTOM_ARTICLES: 'newsbit_custom_articles',
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const NewsBitContext = createContext(null);

export function NewsBitProvider({ children }) {
  const [user, setUser] = useState(() => readJSON(STORAGE_KEYS.USER, null));
  const [pins, setPins] = useState(() => readJSON(STORAGE_KEYS.PINS, DEFAULT_PINS));
  const [chatPins, setChatPins] = useState(() =>
    readJSON(STORAGE_KEYS.CHAT_PINS, DEFAULT_CHAT_PINS)
  );
  const [customArticles, setCustomArticles] = useState(() =>
    readJSON(STORAGE_KEYS.CUSTOM_ARTICLES, {})
  );
  const [dateFilter, setDateFilterState] = useState(() =>
    readJSON(STORAGE_KEYS.DATE_FILTER, {
      preset: DATE_PRESETS[0].key,
      label: DATE_PRESETS[0].label,
      date: DATE_PRESETS[0].date,
    })
  );

  const isLoggedIn = Boolean(user && user.email);
  const maxChatQuota = isLoggedIn ? 15 : 5;
  const maxTopicQuota = isLoggedIn ? 5 : 2;

  const [chatRemaining, setChatRemaining] = useState(() => {
    const stored = readJSON(STORAGE_KEYS.CHAT_QUOTA, {
      remaining: isLoggedIn ? 14 : 4,
    });
    return Math.min(Math.max(0, stored?.remaining ?? 4), maxChatQuota);
  });

  const [topicRemaining, setTopicRemaining] = useState(() => {
    const stored = readJSON(STORAGE_KEYS.TOPIC_QUOTA, {
      remaining: maxTopicQuota,
    });
    return Math.min(Math.max(0, stored?.remaining ?? maxTopicQuota), maxTopicQuota);
  });

  const setArticlePin = useCallback((id, value) => {
    setPins((prev) => {
      const next = { ...prev, [id]: Boolean(value) };
      writeJSON(STORAGE_KEYS.PINS, next);
      return next;
    });
  }, []);

  const toggleArticlePin = useCallback((id) => {
    setPins((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      writeJSON(STORAGE_KEYS.PINS, next);
      return next;
    });
  }, []);

  const toggleChatPin = useCallback(({ id, articleId, title, date = '6 DES 2026' }) => {
    setChatPins((prev) => {
      const exists = prev.some((item) => item.id === id);
      const next = exists
        ? prev.filter((item) => item.id !== id)
        : [{ id, articleId, title, date }, ...prev];
      writeJSON(STORAGE_KEYS.CHAT_PINS, next);
      return next;
    });
  }, []);

  const removeChatPin = useCallback((id) => {
    setChatPins((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeJSON(STORAGE_KEYS.CHAT_PINS, next);
      return next;
    });
  }, []);

  const restoreChatPin = useCallback((item) => {
    if (!item) return;
    setChatPins((prev) => {
      if (prev.some((existing) => existing.id === item.id)) return prev;
      const next = [item, ...prev];
      writeJSON(STORAGE_KEYS.CHAT_PINS, next);
      return next;
    });
  }, []);

  const consumeChatQuota = useCallback(() => {
    setChatRemaining((prev) => {
      const next = Math.max(0, prev - 1);
      writeJSON(STORAGE_KEYS.CHAT_QUOTA, { remaining: next });
      return next;
    });
  }, []);

  const consumeTopicQuota = useCallback(() => {
    setTopicRemaining((prev) => {
      const next = Math.max(0, prev - 1);
      writeJSON(STORAGE_KEYS.TOPIC_QUOTA, { remaining: next });
      return next;
    });
  }, []);

  const setDateFilter = useCallback((nextDateState) => {
    setDateFilterState(nextDateState);
    writeJSON(STORAGE_KEYS.DATE_FILTER, nextDateState);
  }, []);

  const addCustomArticle = useCallback((article) => {
    setCustomArticles((prev) => {
      const next = { ...prev, [article.id]: article };
      writeJSON(STORAGE_KEYS.CUSTOM_ARTICLES, next);
      return next;
    });
  }, []);

  const allArticlesMap = useMemo(
    () => ({ ...INITIAL_ARTICLES, ...customArticles }),
    [customArticles]
  );

  const getArticleById = useCallback(
    (id) => allArticlesMap[id] || INITIAL_ARTICLES.sum_001,
    [allArticlesMap]
  );

  const signIn = useCallback((email) => {
    const nextUser = { email };
    setUser(nextUser);
    writeJSON(STORAGE_KEYS.USER, nextUser);
    setChatRemaining(15);
    writeJSON(STORAGE_KEYS.CHAT_QUOTA, { remaining: 15 });
    setTopicRemaining(5);
    writeJSON(STORAGE_KEYS.TOPIC_QUOTA, { remaining: 5 });
  }, []);

  const signOut = useCallback(() => {
    setUser(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.USER);
    } catch {
      // ignore
    }
    setChatRemaining((prev) => {
      const next = Math.min(prev, 4);
      writeJSON(STORAGE_KEYS.CHAT_QUOTA, { remaining: next });
      return next;
    });
    setTopicRemaining((prev) => {
      const next = Math.min(prev, 2);
      writeJSON(STORAGE_KEYS.TOPIC_QUOTA, { remaining: next });
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoggedIn,
      pins,
      chatPins,
      chatRemaining,
      maxChatQuota,
      topicRemaining,
      maxTopicQuota,
      dateFilter,
      allArticlesMap,
      setArticlePin,
      toggleArticlePin,
      toggleChatPin,
      removeChatPin,
      restoreChatPin,
      consumeChatQuota,
      consumeTopicQuota,
      setDateFilter,
      addCustomArticle,
      getArticleById,
      signIn,
      signOut,
    }),
    [
      user,
      isLoggedIn,
      pins,
      chatPins,
      chatRemaining,
      maxChatQuota,
      topicRemaining,
      maxTopicQuota,
      dateFilter,
      allArticlesMap,
      setArticlePin,
      toggleArticlePin,
      toggleChatPin,
      removeChatPin,
      restoreChatPin,
      consumeChatQuota,
      consumeTopicQuota,
      setDateFilter,
      addCustomArticle,
      getArticleById,
      signIn,
      signOut,
    ]
  );

  return <NewsBitContext.Provider value={value}>{children}</NewsBitContext.Provider>;
}

export function useNewsBit() {
  const ctx = useContext(NewsBitContext);
  if (!ctx) {
    throw new Error('useNewsBit must be used within NewsBitProvider');
  }
  return ctx;
}
