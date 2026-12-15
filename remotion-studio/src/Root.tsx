import React from 'react';
import { Composition } from 'remotion';
import { SceneRouter } from './SceneRouter';
import type { SceneRenderProps } from './types';

const defaultProps: SceneRenderProps = {
  episode_id: 'smoke_test',
  episode_title: 'Smoke Test 10 Detik',
  scene_id: 's01',
  type: 'studio_podcast',
  camera: 'wide',
  durationSec: 10,
  visual_props: {},
  segments: [],
};

export const RemotionRoot: React.FC = () => {
  const defaultFps = 24;
  return (
    <Composition
      id="EpisodeScene"
      component={SceneRouter}
      durationInFrames={Math.max(defaultFps, Math.round(defaultProps.durationSec * defaultFps))}
      fps={defaultFps}
      width={1920}
      height={1080}
      defaultProps={defaultProps}
      calculateMetadata={({ props }) => {
        const sceneFps = Number(props.fps) > 0 ? Number(props.fps) : defaultFps;
        const dur = Math.max(1, Number(props.durationSec) || 10);
        const res = Array.isArray(props.resolution) && props.resolution.length === 2
          ? props.resolution
          : [1920, 1080];
        return {
          durationInFrames: Math.max(sceneFps, Math.round(dur * sceneFps)),
          fps: sceneFps,
          width: Number(res[0]) || 1920,
          height: Number(res[1]) || 1080,
        };
      }}
    />
  );
};
