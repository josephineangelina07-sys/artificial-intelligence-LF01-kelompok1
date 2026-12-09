import { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { NewsBitProvider } from './context/NewsBitContext';
import { CardTransitionProvider } from './context/CardTransitionContext';
import CardTransitionOverlay from './components/effects/CardTransitionOverlay';
import BottomNav from './components/BottomNav';
import BerandaPage from './pages/BerandaPage';
import DetailBeritaPage from './pages/DetailBeritaPage';
import TopikPage from './pages/TopikPage';
import TersimpanPage from './pages/TersimpanPage';
import AkunPage from './pages/AkunPage';

const TAB_ROUTES = new Set(['/', '/topik', '/tersimpan', '/akun']);

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function AppShellLayout() {
  const location = useLocation();
  const { pathname } = location;
  const reducedMotion = useReducedMotion();
  const hideBottomNav = pathname.startsWith('/berita/');

  const isTabRoute = TAB_ROUTES.has(pathname);
  const blurMetaRef = useRef({ path: pathname, shouldBlur: false });
  if (blurMetaRef.current.path !== pathname) {
    blurMetaRef.current = {
      path: pathname,
      shouldBlur: !reducedMotion && isTabRoute,
    };
  }
  const shouldTabBlur = !reducedMotion && blurMetaRef.current.shouldBlur;

  return (
    <>
      <ScrollToTop />
      <motion.div
        key={isTabRoute ? pathname : 'detail-route'}
        data-tab-transition="true"
        initial={shouldTabBlur ? { opacity: 0.4, filter: 'blur(7px)' } : false}
        animate={
          shouldTabBlur
            ? {
                opacity: 1,
                filter: 'blur(0px)',
                transitionEnd: { filter: 'none' },
              }
            : { opacity: 1, filter: 'none' }
        }
        transition={
          shouldTabBlur
            ? { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
            : { duration: 0 }
        }
      >
        <Routes location={location}>
          <Route path="/" element={<BerandaPage />} />
          <Route path="/berita/:id" element={<DetailBeritaPage />} />
          <Route path="/topik" element={<TopikPage />} />
          <Route path="/tersimpan" element={<TersimpanPage />} />
          <Route path="/akun" element={<AkunPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
      {!hideBottomNav && <BottomNav />}
      <CardTransitionOverlay />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <NewsBitProvider>
        <BrowserRouter>
          <CardTransitionProvider>
            <AppShellLayout />
          </CardTransitionProvider>
        </BrowserRouter>
      </NewsBitProvider>
    </MotionConfig>
  );
}
