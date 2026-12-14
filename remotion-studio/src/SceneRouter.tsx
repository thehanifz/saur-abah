import React from 'react';
import { KineticDiagramScene } from './scenes/KineticDiagramScene';
import { ScaleComparisonScene } from './scenes/ScaleComparisonScene';
import { StudioPodcastScene } from './scenes/StudioPodcastScene';
import type { SceneRenderProps } from './types';

export const SceneRouter: React.FC<SceneRenderProps> = (props) => {
  if (props.type === 'studio_podcast') {
    return <StudioPodcastScene {...props} />;
  }

  if (props.template === 'kinetic_diagram') {
    return <KineticDiagramScene {...props} />;
  }

  return <ScaleComparisonScene {...props} />;
};
