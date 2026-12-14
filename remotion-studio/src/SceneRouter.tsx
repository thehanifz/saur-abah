import React from 'react';
import { KineticDiagramScene } from './scenes/KineticDiagramScene';
import { ScaleComparisonScene } from './scenes/ScaleComparisonScene';
import { StudioPodcastScene } from './scenes/StudioPodcastScene';
import { VisualBeatsScene } from './scenes/VisualBeatsScene';
import type { SceneRenderProps } from './types';

export const SceneRouter: React.FC<SceneRenderProps> = (props) => {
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
};
