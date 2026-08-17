import type { ProviderSnapshot } from "./fantasy-provider";

export interface SnapshotResolution {
  snapshot: ProviderSnapshot;
  warning?: string;
}

export async function resolveSnapshot(
  loadLive: () => Promise<ProviderSnapshot>,
  lastKnown?: ProviderSnapshot,
): Promise<SnapshotResolution> {
  try {
    return { snapshot: await loadLive() };
  } catch (error) {
    if (!lastKnown) throw error;
    return {
      snapshot: { ...lastKnown, stale: true },
      warning: `Live data is unavailable. Showing the last successful sync from ${lastKnown.syncedAt}.`,
    };
  }
}
