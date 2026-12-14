'use client';

import { useEffect } from 'react';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import useAuthStore from '../store/authStore';
import useThemeStore from '../store/themeStore';

/** Client-side setup for the dashboard routes: session, theme and toasts. */
export default function AdminProviders({ children }) {
  const initAuth = useAuthStore((s) => s.initAuth);
  const { accent, customColor, mode, applyThemeToDocument } = useThemeStore();

  useEffect(() => {
    initAuth();
    // A scroll wheel must not change a focused number input.
    const blurNumberInput = () => {
      if (document.activeElement.type === 'number') document.activeElement.blur();
    };
    window.addEventListener('wheel', blurNumberInput, { passive: true });
    return () => window.removeEventListener('wheel', blurNumberInput);
  }, [initAuth]);

  useEffect(() => {
    applyThemeToDocument?.();
  }, [accent, customColor, mode, applyThemeToDocument]);

  return (
    <>
      {children}
      <ToastContainer position="top-right" autoClose={3000} theme="colored" />
    </>
  );
}