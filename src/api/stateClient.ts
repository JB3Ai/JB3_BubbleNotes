import { AppConfig, BubbleNote, VideoAttachment } from '../types';

export interface ServerStateResponse {
  exists: boolean;
  version: number;
  updatedAt: number | null;
  notes: BubbleNote[];
  config: Partial<AppConfig> | null;
}

export interface SaveStateResult {
  ok: boolean;
  updatedAt: number;
  count: number;
}

export async function fetchServerState(): Promise<ServerStateResponse> {
  const res = await fetch('/api/state', {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load workspace (${res.status})`);
  }
  return (await res.json()) as ServerStateResponse;
}

export async function saveServerState(
  notes: BubbleNote[],
  config: AppConfig,
  options?: { keepalive?: boolean }
): Promise<SaveStateResult> {
  const res = await fetch('/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes, config }),
    keepalive: options?.keepalive,
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      (errData as { error?: string }).error || `Failed to save workspace (${res.status})`
    );
  }
  return (await res.json()) as SaveStateResult;
}

export async function fetchPersistedVideos(): Promise<VideoAttachment[]> {
  const res = await fetch('/api/videos', {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load saved videos (${res.status})`);
  }
  const data = (await res.json()) as { clips?: VideoAttachment[] };
  return Array.isArray(data.clips) ? data.clips : [];
}

export async function deletePersistedVideo(id: string): Promise<void> {
  const res = await fetch(`/api/videos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      (errData as { error?: string }).error || `Failed to delete video (${res.status})`
    );
  }
}
