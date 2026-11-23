import { useCallback, useEffect, useRef, useState } from 'react';

/** Each new notice gets a full 20 seconds, even when its text repeats. */
export function useTimedNotice<T extends string | boolean>(empty: T) {
  const [notice, setNotice] = useState<T>(empty);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const showNotice = useCallback(
    (value: T) => {
      clearTimeout(timer.current);
      setNotice(value);
      if (value !== empty) {
        timer.current = setTimeout(() => setNotice(empty), 20_000);
      }
    },
    [empty],
  );

  return [notice, showNotice] as const;
}
