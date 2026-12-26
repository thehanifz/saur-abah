import React, { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, getRemotionEnvironment } from 'remotion';
import type { Object3DCanvasProps } from './Object3DCanvas';

let loadedCanvas: React.FC<Object3DCanvasProps> | null = null;

/**
 * Benda 3D untuk layout `object_3d`. Three.js baru diunduh saat beat 3D pertama tampil,
 * dan render ditahan sampai canvas terpasang.
 */
export const Object3D: React.FC<Object3DCanvasProps> = (props) => {
  const [Canvas, setCanvas] = useState(() => loadedCanvas);
  const [handle] = useState(() => (loadedCanvas ? null : delayRender('Memuat Three.js')));

  useEffect(() => {
    if (loadedCanvas) {
      setCanvas(() => loadedCanvas);
      return undefined;
    }
    let active = true;
    import('./Object3DCanvas')
      .then((mod) => {
        loadedCanvas = mod.default;
        if (active) setCanvas(() => mod.default);
      })
      .catch((err: Error) => {
        if (!active) return;
        if (getRemotionEnvironment().isRendering) cancelRender(err);
        else console.error('Three.js gagal dimuat', err);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (handle === null) return undefined;
    if (Canvas) continueRender(handle);
    return () => continueRender(handle);
  }, [Canvas, handle]);

  return (
    <div
      style={{
        width: props.size,
        height: props.size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {Canvas && <Canvas {...props} />}
    </div>
  );
};
