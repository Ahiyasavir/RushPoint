// The upload queue is only needed once a player is in a game, so it loads after the first paint and
// not with the entry chunk (change: player-ux-night-1227, bundle budget). loadChunk fails softly:
// a chunk that cannot load leaves the queue for the next open, and never takes the app down.
import { useEffect, useState, type ComponentType } from 'react';
import { loadChunk } from '../lib/loadChunk';

export default function BackgroundUploadsGate() {
  const [Uploads, setUploads] = useState<ComponentType | null>(null);
  useEffect(() => {
    let alive = true;
    void loadChunk(() => import('./BackgroundUploads'))
      .then((m) => { if (alive && m) setUploads(() => m.default); });
    return () => { alive = false; };
  }, []);
  return Uploads ? <Uploads /> : null;
}
