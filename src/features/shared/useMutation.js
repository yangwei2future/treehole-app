import { useCallback, useRef, useState } from 'react';

export default function useMutation(action) {
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const pending = useRef(false);

  const mutate = useCallback(async (...args) => {
    if (pending.current) return null;
    pending.current = true;
    setStatus('pending');
    setError(null);
    try {
      const result = await action(...args);
      setStatus('success');
      return result;
    } catch (nextError) {
      setStatus('error');
      setError(nextError);
      return null;
    } finally {
      pending.current = false;
    }
  }, [action]);

  const reset = useCallback(() => { setStatus('idle'); setError(null); }, []);
  return { mutate, status, pending: status === 'pending', error, reset };
}
