import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { AppConfig, BubbleCategory, BubbleNote, VideoAttachment } from '../types';
import { DEFAULT_APP_CONFIG, normalizeTags } from '../constants';

const VALID_CATEGORIES = new Set<BubbleCategory>([
  'bills',
  'income',
  'family',
  'work',
  'ideas',
  'personal',
  'general',
]);

const VALID_COLORS = new Set([
  'cyan',
  'violet',
  'rose',
  'emerald',
  'blue',
  'amber',
  'magenta',
  'pearl',
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_\-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface UserProfileDoc {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  onboardingCompleted: boolean;
  driveFolderId?: string;
  driveBackupFileId?: string;
  lastDriveBackupAtMs?: number;
}

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned && SAFE_ID_RE.test(cleaned) ? cleaned : `bubble-${Date.now()}`;
}

function sanitizeVideoAttachment(video?: VideoAttachment): Record<string, unknown> | undefined {
  if (!video || typeof video.url !== 'string' || !video.url.trim()) return undefined;
  const result: Record<string, unknown> = {
    url: video.url.trim().slice(0, 1024),
    aspectRatio: video.aspectRatio === '9:16' ? '9:16' : '16:9',
    prompt: (video.prompt || '').slice(0, 2000),
    createdAt: Number.isFinite(video.createdAt) ? video.createdAt : Date.now(),
  };
  if (typeof video.interactionId === 'string' && video.interactionId.trim()) {
    result.interactionId = video.interactionId.trim().slice(0, 200);
  }
  return result;
}

function serializeNoteForFirestore(
  uid: string,
  note: BubbleNote,
  isCreate: boolean
): { id: string; data: Record<string, unknown> } {
  const id = sanitizeDocId(note.id);
  const importance = Math.min(5, Math.max(1, Math.round(Number(note.importance) || 3)));
  const category = VALID_CATEGORIES.has(note.category) ? note.category : 'general';
  const title = (note.title || 'Untitled note').trim().slice(0, 200) || 'Untitled note';

  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    title,
    category,
    importance,
    createdAtMs: Number.isFinite(note.createdAt) ? note.createdAt : Date.now(),
    isToday: Boolean(note.isToday),
    completed: Boolean(note.completed),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }

  if (typeof note.fullNote === 'string' && note.fullNote.trim().length > 0) {
    payload.fullNote = note.fullNote.slice(0, 10000);
  }

  const tags = normalizeTags(note.tags);
  if (tags.length > 0) {
    payload.tags = tags;
  }

  if (note.color && VALID_COLORS.has(note.color)) {
    payload.color = note.color;
  }

  if (typeof note.saturationRestoredAt === 'number' && Number.isFinite(note.saturationRestoredAt)) {
    payload.saturationRestoredAtMs = note.saturationRestoredAt;
  }

  if (typeof note.deadline === 'string' && DATE_RE.test(note.deadline)) {
    payload.deadline = note.deadline;
  }

  if (typeof note.completedAt === 'number' && Number.isFinite(note.completedAt)) {
    payload.completedAtMs = note.completedAt;
  }

  const sanitizedVideo = sanitizeVideoAttachment(note.videoAttachment);
  if (sanitizedVideo) {
    payload.videoAttachment = sanitizedVideo;
  }

  return { id, data: payload };
}

function deserializeNote(raw: Record<string, unknown>): BubbleNote {
  const category =
    typeof raw.category === 'string' && VALID_CATEGORIES.has(raw.category as BubbleCategory)
      ? (raw.category as BubbleCategory)
      : 'general';
  const importance = Math.min(5, Math.max(1, Math.round(Number(raw.importance) || 3))) as 1 | 2 | 3 | 4 | 5;
  const color =
    typeof raw.color === 'string' && VALID_COLORS.has(raw.color)
      ? (raw.color as BubbleNote['color'])
      : undefined;

  let videoAttachment: VideoAttachment | undefined;
  if (raw.videoAttachment && typeof raw.videoAttachment === 'object') {
    const va = raw.videoAttachment as Record<string, unknown>;
    if (typeof va.url === 'string' && va.url.trim()) {
      videoAttachment = {
        url: va.url,
        aspectRatio: va.aspectRatio === '9:16' ? '9:16' : '16:9',
        prompt: typeof va.prompt === 'string' ? va.prompt : '',
        createdAt: typeof va.createdAt === 'number' ? va.createdAt : Date.now(),
        interactionId: typeof va.interactionId === 'string' ? va.interactionId : undefined,
      };
    }
  }

  return {
    id: String(raw.id || ''),
    title: String(raw.title || ''),
    fullNote: typeof raw.fullNote === 'string' ? raw.fullNote : undefined,
    category,
    tags: normalizeTags(raw.tags),
    color,
    importance,
    createdAt: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
    saturationRestoredAt:
      typeof raw.saturationRestoredAtMs === 'number' ? raw.saturationRestoredAtMs : undefined,
    deadline: typeof raw.deadline === 'string' ? raw.deadline : undefined,
    isToday: Boolean(raw.isToday),
    completed: Boolean(raw.completed),
    completedAt: typeof raw.completedAtMs === 'number' ? raw.completedAtMs : undefined,
    videoAttachment,
  };
}

function sanitizeCategoryOverrides(
  raw: AppConfig['categoryOverrides']
): Record<string, Record<string, string>> {
  const result: Record<string, Record<string, string>> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const key of Object.keys(raw) as BubbleCategory[]) {
    if (!VALID_CATEGORIES.has(key)) continue;
    const entry = raw[key];
    if (!entry || typeof entry !== 'object') continue;
    const clean: Record<string, string> = {};
    if (typeof entry.name === 'string') clean.name = entry.name.slice(0, 60);
    if (typeof entry.description === 'string') clean.description = entry.description.slice(0, 120);
    if (typeof entry.color === 'string') clean.color = entry.color.slice(0, 20);
    result[key] = clean;
  }
  return result;
}

export async function ensureUserProfile(
  user: User
): Promise<{ profile: UserProfileDoc; isNew: boolean }> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      return {
        isNew: false,
        profile: {
          uid: String(data.uid || user.uid),
          email: String(data.email || user.email || ''),
          displayName: String(data.displayName || user.displayName || ''),
          photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
          onboardingCompleted: Boolean(data.onboardingCompleted),
          driveFolderId: typeof data.driveFolderId === 'string' ? data.driveFolderId : undefined,
          driveBackupFileId:
            typeof data.driveBackupFileId === 'string' ? data.driveBackupFileId : undefined,
          lastDriveBackupAtMs:
            typeof data.lastDriveBackupAtMs === 'number' ? data.lastDriveBackupAtMs : undefined,
        },
      };
    }

    const newDoc: Record<string, unknown> = {
      uid: user.uid,
      email: (user.email || '').slice(0, 254),
      displayName: (user.displayName || user.email?.split('@')[0] || 'BubbleNote User').slice(0, 120),
      onboardingCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      newDoc.photoURL = user.photoURL.slice(0, 1024);
    }

    await setDoc(ref, newDoc);

    return {
      isNew: true,
      profile: {
        uid: user.uid,
        email: String(newDoc.email),
        displayName: String(newDoc.displayName),
        photoURL: typeof newDoc.photoURL === 'string' ? newDoc.photoURL : undefined,
        onboardingCompleted: false,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileFields(
  uid: string,
  patch: Partial<
    Pick<
      UserProfileDoc,
      'displayName' | 'photoURL' | 'onboardingCompleted' | 'driveFolderId' | 'driveBackupFileId' | 'lastDriveBackupAtMs'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const cleanPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.displayName !== undefined) cleanPatch.displayName = patch.displayName.slice(0, 120);
    if (patch.photoURL !== undefined) cleanPatch.photoURL = patch.photoURL.slice(0, 1024);
    if (patch.onboardingCompleted !== undefined) {
      cleanPatch.onboardingCompleted = Boolean(patch.onboardingCompleted);
    }
    if (patch.driveFolderId !== undefined) {
      cleanPatch.driveFolderId = patch.driveFolderId.slice(0, 128);
    }
    if (patch.driveBackupFileId !== undefined) {
      cleanPatch.driveBackupFileId = patch.driveBackupFileId.slice(0, 128);
    }
    if (patch.lastDriveBackupAtMs !== undefined) {
      cleanPatch.lastDriveBackupAtMs = patch.lastDriveBackupAtMs;
    }

    await updateDoc(ref, cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserConfig(uid: string): Promise<AppConfig | null> {
  const path = `users/${uid}/config/app`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'config', 'app'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<AppConfig>;
    return {
      ...DEFAULT_APP_CONFIG,
      ...data,
      solidLabelPill: Boolean(data.solidLabelPill),
      thermalPulse: Boolean(data.thermalPulse),
      mergeSameCategoryOnly:
        typeof data.mergeSameCategoryOnly === 'boolean'
          ? data.mergeSameCategoryOnly
          : DEFAULT_APP_CONFIG.mergeSameCategoryOnly,
      showWorkflowHints:
        typeof data.showWorkflowHints === 'boolean'
          ? data.showWorkflowHints
          : DEFAULT_APP_CONFIG.showWorkflowHints,
      categoryOverrides: data.categoryOverrides || {},
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserConfig(uid: string, config: AppConfig): Promise<void> {
  const path = `users/${uid}/config/app`;
  const ref = doc(db, 'users', uid, 'config', 'app');
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      mergeSameCategoryOnly: Boolean(config.mergeSameCategoryOnly),
      driftSpeed: ['ultra-slow', 'calm', 'gentle'].includes(config.driftSpeed)
        ? config.driftSpeed
        : 'calm',
      thermalPulse: Boolean(config.thermalPulse),
      materialStyle: [
        'iridescent-metal',
        'molten-wax',
        'frosted-glass',
        'bioluminescent',
      ].includes(config.materialStyle)
        ? config.materialStyle
        : 'iridescent-metal',
      theme: config.theme === 'midnight' ? 'midnight' : 'obsidian',
      showWorkflowHints: Boolean(config.showWorkflowHints),
      solidLabelPill: Boolean(config.solidLabelPill),
      categoryOverrides: sanitizeCategoryOverrides(config.categoryOverrides),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserNotes(uid: string): Promise<BubbleNote[]> {
  const path = `users/${uid}/notes`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => deserializeNote(d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function noteSignature(note: BubbleNote): string {
  return JSON.stringify({
    title: note.title,
    fullNote: note.fullNote || '',
    category: note.category,
    tags: normalizeTags(note.tags),
    color: note.color || '',
    importance: note.importance,
    createdAt: note.createdAt,
    saturationRestoredAt: note.saturationRestoredAt || 0,
    deadline: note.deadline || '',
    isToday: note.isToday,
    completed: note.completed,
    completedAt: note.completedAt || 0,
    videoAttachment: note.videoAttachment || null,
  });
}

// Quota-efficient diff sync: writes only added, modified, or deleted notes in batches
export async function syncNotesDiff(
  uid: string,
  prevMap: Map<string, { sig: string; note: BubbleNote }>,
  nextNotes: BubbleNote[]
): Promise<Map<string, { sig: string; note: BubbleNote }>> {
  const path = `users/${uid}/notes`;
  const nextMap = new Map<string, { sig: string; note: BubbleNote }>();
  const ops: Array<{ type: 'create' | 'update' | 'delete'; id: string; data?: Record<string, unknown> }> = [];

  for (const note of nextNotes) {
    const safeId = sanitizeDocId(note.id);
    const sig = noteSignature(note);
    nextMap.set(safeId, { sig, note: { ...note, id: safeId } });

    const prev = prevMap.get(safeId);
    if (!prev) {
      const { data } = serializeNoteForFirestore(uid, { ...note, id: safeId }, true);
      ops.push({ type: 'create', id: safeId, data });
    } else if (prev.sig !== sig) {
      const { data } = serializeNoteForFirestore(uid, { ...note, id: safeId }, false);
      // Use setDoc merge:false? NO! Firestore rule requires immutable createdAt on update,
      // so preserve existing createdAt by issuing updateDoc-style write via batch.update?
      // Wait: deleting optional fields needs deleteField() or omitting in setDoc.
      // Let's pass only mutable fields and use setDoc with explicit createdAt preserved via batch.set?
      // Actually rules require `incoming().createdAt == existing().createdAt`, so batch.update won't touch createdAt!
      ops.push({ type: 'update', id: safeId, data });
    }
  }

  for (const prevId of prevMap.keys()) {
    if (!nextMap.has(prevId)) {
      ops.push({ type: 'delete', id: prevId });
    }
  }

  if (ops.length === 0) return nextMap;

  try {
    const { deleteField } = await import('firebase/firestore');
    const optionalKeys = [
      'fullNote',
      'tags',
      'color',
      'saturationRestoredAtMs',
      'deadline',
      'completedAtMs',
      'videoAttachment',
    ];

    // Chunk operations into batches of max 400 (Firestore hard limit is 500)
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'users', uid, 'notes', op.id);
        if (op.type === 'create' && op.data) {
          batch.set(ref, op.data);
        } else if (op.type === 'update' && op.data) {
          // Strip immutable fields so update satisfies strict affectedKeys allowlist
          const updateData: Record<string, unknown> = { ...op.data };
          delete updateData.id;
          delete updateData.ownerId;
          delete updateData.createdAt;
          delete updateData.createdAtMs;

          // Explicitly delete optional fields that were cleared since previous snapshot
          for (const key of optionalKeys) {
            if (!(key in updateData)) {
              updateData[key] = deleteField();
            }
          }
          batch.update(ref, updateData);
        } else if (op.type === 'delete') {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return nextMap;
}

export function buildNotesSnapshotMap(
  notes: BubbleNote[]
): Map<string, { sig: string; note: BubbleNote }> {
  const map = new Map<string, { sig: string; note: BubbleNote }>();
  for (const note of notes) {
    const safeId = sanitizeDocId(note.id);
    map.set(safeId, { sig: noteSignature(note), note: { ...note, id: safeId } });
  }
  return map;
}
