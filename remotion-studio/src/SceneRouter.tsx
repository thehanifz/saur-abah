import React from 'react';
import { HookTeaserScene } from './components/hook/HookTeaserScene';
import { KineticDiagramScene } from './scenes/KineticDiagramScene';
import { ScaleComparisonScene } from './scenes/ScaleComparisonScene';
import { StudioPodcastScene } from './scenes/StudioPodcastScene';
import { VisualBeatsScene } from './scenes/VisualBeatsScene';
import type { SceneRenderProps } from './types';

function renderRegularScene(props: SceneRenderProps): React.ReactNode {
  if (props.type === 'studio_podcast') {
    return <StudioPodcastScene {...props} />;
  }

  const hasBeats =
    (props.beats && props.beats.length > 0) ||
    (props.visual_props?.beats && props.visual_props.beats.length > 0);

  if (hasBeats) {
    return <VisualBeatsScene {...props} />;
  }

  if (props.template === 'kinetic_diagram') {
    return <KineticDiagramScene {...props} />;
  }

  return <ScaleComparisonScene {...props} />;
}

export const SceneRouter: React.FC<SceneRenderProps> = (props) => {
  if (props.isHookTeaser && props.hookClips && props.hookClips.length > 0) {
    return <HookTeaserScene {...props} renderScene={renderRegularScene} />;
  }

  return <>{renderRegularScene(props)}</>;
};
