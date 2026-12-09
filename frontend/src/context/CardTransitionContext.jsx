import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'motion/react';

const CardTransitionContext = createContext(null);

export function CardTransitionProvider({ children }) {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const [transition, setTransition] = useState(null);
  const timeoutRef = useRef(null);

  const clearTransition = useCallback((expectedKey) => {
    setTransition((curr) => {
      if (!curr) return null;
      if (expectedKey !== undefined && curr.key !== expectedKey) return curr;
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  const startArticleTransition = useCallback(
    (article, rect, to) => {
      const prefersReduced =
        reducedMotion ||
        (typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

      if (prefersReduced || !rect || !article) {
        navigate(to);
        return;
      }

      const key = Date.now();
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);

      setTransition({
        key,
        article,
        fromRect: {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
        targetPath: to,
      });

      navigate(to, { state: { fromCard: true } });

      // Safety fallback so overlay can never linger
      timeoutRef.current = window.setTimeout(() => {
        setTransition((curr) => (curr?.key === key ? null : curr));
      }, 620);
    },
    [navigate, reducedMotion]
  );

  const value = useMemo(
    () => ({
      transition,
      startArticleTransition,
      clearTransition,
    }),
    [transition, startArticleTransition, clearTransition]
  );

  return (
    <CardTransitionContext.Provider value={value}>
      {children}
    </CardTransitionContext.Provider>
  );
}

export function useCardTransition() {
  const ctx = useContext(CardTransitionContext);
  if (!ctx) {
    throw new Error('useCardTransition must be used within CardTransitionProvider');
  }
  return ctx;
}
