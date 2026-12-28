// photo-instead-of-gps (race 10.12 debrief #8): the console's list of teams that sent a photo
// from a mission's spot because their GPS could not prove it. One row per team still waiting at
// the door (the mission is held and not yet opened), oldest first, so the longest wait is on top.
// Pure and total: scripts/test-photo-arrival.ts.

export interface ArrivalPhotoRequest { teamId: string; teamName: string; taskId: string; url: string; at: string }

export function pendingArrivalPhotos(
  stagesByTeam: Map<string, unknown> | null | undefined,
  names: Map<string, string> | null | undefined,
): ArrivalPhotoRequest[] {
  const out: ArrivalPhotoRequest[] = [];
  if (!(stagesByTeam instanceof Map)) return out;
  for (const [teamId, stages] of stagesByTeam) {
    if (!Array.isArray(stages)) continue;
    for (const s of stages) {
      const tasks = s && typeof s === 'object' && Array.isArray((s as { tasks?: unknown }).tasks) ? (s as { tasks: unknown[] }).tasks : [];
      for (const r of tasks) {
        if (!r || typeof r !== 'object') continue;
        const rec = r as { taskId?: unknown; status?: unknown; arrivedAt?: unknown; arrivalPhoto?: { url?: unknown; at?: unknown } };
        if (rec.status !== 'assigned' || rec.arrivedAt != null || typeof rec.taskId !== 'string') continue;
        const p = rec.arrivalPhoto;
        if (!p || typeof p.url !== 'string' || !p.url) continue;
        out.push({
          teamId, teamName: (names instanceof Map ? names.get(teamId) : undefined) ?? teamId,
          taskId: rec.taskId, url: p.url, at: typeof p.at === 'string' ? p.at : '',
        });
      }
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
