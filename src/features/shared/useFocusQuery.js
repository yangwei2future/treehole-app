import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

export default function useFocusQuery(loader, dependencies = [], { enabled = true, initialData = null } = {}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const generation = useRef(0);
  const dataRef = useRef(initialData);
  const controller = useRef(null);

  const run = useCallback(async ({ refresh = false } = {}) => {
    if (!enabled) return null;
    controller.current?.abort();
    const current = ++generation.current;
    const nextController = new AbortController();
    controller.current = nextController;
    refresh ? setRefreshing(true) : setLoading((value) => dataRef.current == null || value);
    setError(null);
    try {
      const result = await loader(nextController.signal);
      if (current === generation.current && !nextController.signal.aborted) {
        dataRef.current = result;
        setData(result);
      }
      return result;
    } catch (nextError) {
      if (nextError?.name !== 'AbortError' && current === generation.current) setError(nextError);
      return null;
    } finally {
      if (current === generation.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [enabled, loader]);

  useFocusEffect(useCallback(() => {
    run();
    return () => {
      generation.current += 1;
      controller.current?.abort();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...dependencies]));

  return { data, setData, loading, refreshing, error, reload: run, refresh: () => run({ refresh: true }) };
}
