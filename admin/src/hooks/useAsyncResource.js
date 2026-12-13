import { useCallback, useEffect, useState } from 'react';

/**
 * Shared async query hook handling loading, error, retry, and race cancellation via
 * AbortController without calling `setState` synchronously inside an effect body.
 */
export function useAsyncResource(fetcher, initialData = null) {
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({
    data: initialData,
    loading: true,
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) {
          setState((prev) => ({ ...prev, loading: true, error: '' }));
        }
        return fetcher(controller.signal);
      })
      .then((data) => {
        if (!cancelled) {
          setState({ data, loading: false, error: '' });
        }
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'AbortError') {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err?.message || 'Unable to load data.',
          }));
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [fetcher, reloadCount]);

  const reload = useCallback(() => {
    setReloadCount((n) => n + 1);
  }, []);

  const setData = useCallback((updater) => {
    setState((prev) => ({
      ...prev,
      data: typeof updater === 'function' ? updater(prev.data) : updater,
    }));
  }, []);

  return { ...state, reload, setData };
}
