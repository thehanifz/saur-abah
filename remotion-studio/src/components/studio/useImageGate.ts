import { useCallback, useEffect, useRef, useState } from 'react';
import { continueRender, delayRender } from 'remotion';

/** Tahan render sampai `total` gambar SVG termuat. Panggil hasilnya dari onLoad tiap <image>. */
export function useImageGate(total: number, label: string): (name: string) => void {
  const loaded = useRef(new Set<string>());
  const released = useRef(false);
  const [handle] = useState(() => delayRender(`Memuat gambar ${label}`));

  const release = useCallback(() => {
    if (released.current) return;
    released.current = true;
    continueRender(handle);
  }, [handle]);
  useEffect(() => release, [release]);

  return useCallback(
    (name: string) => {
      loaded.current.add(name);
      if (loaded.current.size >= total) release();
    },
    [release, total]
  );
}
