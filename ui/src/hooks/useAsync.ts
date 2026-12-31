import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { ApiError } from '../api/client';

export interface AsyncState<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  /** True when the API answered 403: the current role may not read this. */
  forbidden: boolean;
  reload: () => void;
}

/** Runs `loader` whenever `deps` change. Responses from superseded calls are ignored. */
export function useAsync<T>(loader: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const current = ++seq.current;
    setLoading(true);
    loader()
      .then((value) => {
        if (current !== seq.current) return;
        setData(value);
        setError(null);
      })
      .catch((err: unknown) => {
        if (current !== seq.current) return;
        setError(err);
      })
      .finally(() => {
        if (current === seq.current) setLoading(false);
      });
    // The loader is re-created on each render; callers list what really changes in deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const forbidden = error instanceof ApiError && error.status === 403;
  return { data, error, loading, forbidden, reload };
}
