import { staticFile } from 'remotion';

/**
 * Resolve both CLI relative `scene_media/...` paths (via staticFile)
 * and Web Studio API URLs (`/api/...`, `http://...`, `data:...`) directly.
 */
export function resolveMediaSrc(pathOrUrl: string): string {
  if (/^(https?:)?\/\/|^\/api\/|^data:|^blob:/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  return staticFile(pathOrUrl);
}
