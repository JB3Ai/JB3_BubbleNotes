import { AppConfig, BubbleNote } from '../types';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FOLDER_NAME = 'BubbleNote';

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let message = `Google Drive request failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // ignore non-json error text
    }
    throw new Error(message);
  }
  return res;
}

export async function ensureBubbleNoteFolder(
  token: string,
  preferredFolderId?: string
): Promise<string> {
  if (preferredFolderId) {
    try {
      const checkRes = await driveFetch(
        `${DRIVE_API}/files/${encodeURIComponent(preferredFolderId)}?fields=id,name,mimeType,trashed`,
        token
      );
      const meta = (await checkRes.json()) as { id: string; mimeType: string; trashed?: boolean };
      if (meta.id && meta.mimeType === FOLDER_MIME && !meta.trashed) {
        return meta.id;
      }
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
      // Folder missing/deleted — create or locate another below
    }
  }

  const query = encodeURIComponent(
    `name = '${FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and trashed = false`
  );
  const searchRes = await driveFetch(
    `${DRIVE_API}/files?q=${query}&fields=files(id,name)&pageSize=5`,
    token
  );
  const searchData = (await searchRes.json()) as { files?: { id: string; name: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id,name`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: FOLDER_MIME,
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function listDriveFiles(
  token: string,
  options?: { folderId?: string; searchQuery?: string; pageSize?: number }
): Promise<DriveFileItem[]> {
  const parts: string[] = ['trashed = false'];
  if (options?.folderId) {
    parts.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }
  if (options?.searchQuery && options.searchQuery.trim()) {
    const safeQuery = options.searchQuery.trim().replace(/'/g, "\\'");
    parts.push(`name contains '${safeQuery}'`);
  }

  const q = encodeURIComponent(parts.join(' and '));
  const pageSize = options?.pageSize || 40;
  const res = await driveFetch(
    `${DRIVE_API}/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=${pageSize}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`,
    token
  );
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function uploadDriveBackup(
  token: string,
  folderId: string,
  notes: BubbleNote[],
  config: AppConfig,
  options?: { existingFileId?: string; fileName?: string }
): Promise<DriveFileItem> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = options?.fileName || `bubblenote-backup-${dateStr}.json`;

  const payload = JSON.stringify(
    {
      app: 'BubbleNote',
      version: 2,
      exportedAt: new Date().toISOString(),
      activeCount: notes.filter((n) => !n.completed).length,
      completedCount: notes.filter((n) => n.completed).length,
      notes,
      config,
    },
    null,
    2
  );

  const boundary = `bubblenote_${Date.now()}`;
  const metadata: Record<string, unknown> = options?.existingFileId
    ? { name: fileName, mimeType: 'application/json' }
    : { name: fileName, mimeType: 'application/json', parents: [folderId] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${payload}\r\n` +
    `--${boundary}--`;

  const url = options?.existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(
        options.existingFileId
      )}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`;

  const res = await driveFetch(url, token, {
    method: options?.existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveBackup(
  token: string,
  fileId: string
): Promise<{ notes: unknown[]; config?: Partial<AppConfig> }> {
  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`,
    token
  );
  const parsed: unknown = await res.json();
  if (Array.isArray(parsed)) {
    return { notes: parsed };
  }
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { notes?: unknown[] }).notes)) {
    const obj = parsed as { notes: unknown[]; config?: Partial<AppConfig> };
    return { notes: obj.notes, config: obj.config };
  }
  throw new Error('Selected Drive file is not a valid BubbleNote JSON backup.');
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, token, {
    method: 'DELETE',
  });
}
