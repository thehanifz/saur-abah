import { useEffect } from 'react';
import type { PlayerRef } from '@remotion/player';

/**
 * Menahan layar tetap menyala selama pratinjau diputar. Player Remotion bukan elemen <video>,
 * jadi browser tidak menahannya sendiri. Butuh HTTPS/localhost; tanpa dukungan, tidak berefek.
 */
export function useScreenWakeLock(player: PlayerRef | null): void {
  useEffect(() => {
    if (!player || !('wakeLock' in navigator)) return;

    let playing = false;
    let pending = false;
    let lock: WakeLockSentinel | null = null;

    const shouldHold = () => playing && document.visibilityState === 'visible';

    const sync = async () => {
      if (!shouldHold()) {
        const held = lock;
        lock = null;
        await held?.release().catch(() => undefined);
        return;
      }
      if (pending || (lock && !lock.released)) return;
      pending = true;
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        // Ditolak browser (mis. mode hemat baterai): pratinjau tetap jalan seperti biasa.
      } finally {
        pending = false;
      }
      // Pemutaran bisa berhenti selagi permintaan masih diproses.
      if (!shouldHold()) void sync();
    };

    const onPlay = () => {
      playing = true;
      void sync();
    };
    const onStop = () => {
      playing = false;
      void sync();
    };
    // Browser melepas penahan saat tab disembunyikan; minta lagi ketika kembali.
    const onVisibilityChange = () => void sync();

    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onStop);
    player.addEventListener('ended', onStop);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onStop);
      player.removeEventListener('ended', onStop);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      onStop();
    };
  }, [player]);
}
