'use client';
import { useCallback, useEffect, useState } from 'react';

/** Loads data and tells the page which of the four states it is in: loading, denied (403), error, or ready. */
export default function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, denied: false, error: '' });
  const run = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      setState({ data: await fn(), loading: false, denied: false, error: '' });
    } catch (e) {
      setstate({ data: null, loading: false, denied: e.status === 403, error: e.status === 403 ? '' : e.message || 'Something went wrong' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run };
}
