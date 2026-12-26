import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  AppConfig,
  BubbleNote,
  BubbleCategory,
  SearchMatchMode,
  SyncStatus,
  ViewMode,
} from './types';
import {
  INITIAL_BUBBLE_NOTES,
  DEFAULT_APP_CONFIG,
  getEffectiveCategories,
  CATEGORY_DEFAULT_COLOR,
  normalizeTag,
} from './constants';
import {
  AuthNoticeInfo,
  formatAuthError,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
  reconnectGoogleDrive,
} from './lib/firebase';
import {
  buildNotesSnapshotMap,
  ensureUserProfile,
  fetchUserConfig,
  fetchUserNotes,
  saveUserConfig,
  syncNotesDiff,
  updateUserProfileFields,
  UserProfileDoc,
} from './api/firestoreClient';
import { DriveFileItem, ensureBubbleNoteFolder, uploadDriveBackup } from './api/driveClient';
import { TankCanvas, TankCanvasRef } from './components/TankCanvas';
import { ListView } from './components/ListView';
import { BottomDock } from './components/BottomDock';
import { NoteModal, SplitBubbleDraft } from './components/NoteModal';
import { CreateBubbleModal } from './components/CreateBubbleModal';
import { CompletedListModal } from './components/CompletedListModal';
import { sanitizeImportedNotes, SettingsModal } from './components/SettingsModal';
import { AuthLoadingScreen, SignedOutConnectScreen } from './components/AuthGate';
import { OnboardingModal, OnboardingSeedChoice } from './components/OnboardingModal';
import { DriveModal } from './components/DriveModal';
import { soundFx } from './audio/soundEffects';
import { Undo2, X } from 'lucide-react';

const LEGACY_NOTES_STORAGE_KEY = 'bubblenote_notes_v1';
const LEGACY_CONFIG_STORAGE_KEY = 'bubblenote_config_v1';
const MAX_UNDO_HISTORY = 30;
const TOAST_DURATION_MS = 5000;
const FIRESTORE_SAVE_DEBOUNCE_MS = 1000;

interface UndoSnapshot {
  notes: BubbleNote[];
  label: string;
}

interface ActionToastState {
  id: number;
  message: string;
  detail?: string;
  canUndo: boolean;
}

function cloneNotes(list: BubbleNote[]): BubbleNote[] {
  return list.map((n) => ({
    ...n,
    tags: n.tags ? [...n.tags] : undefined,
    videoAttachment: n.videoAttachment ? { ...n.videoAttachment } : undefined,
  }));
}

function readLegacyLocalNotes(): BubbleNote[] {
  try {
    const saved = localStorage.getItem(LEGACY_NOTES_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as BubbleNote[];
    }
  } catch {
    // ignore invalid cache
  }
  return [];
}

function readLegacyLocalConfig(): Partial<AppConfig> | null {
  try {
    const saved = localStorage.getItem(LEGACY_CONFIG_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') return parsed as Partial<AppConfig>;
    }
  } catch {
    // ignore invalid cache
  }
  return null;
}

export default function App() {
  // Firebase Auth Gate
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<AuthNoticeInfo | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileDoc | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);

  // Workspace Data (never seeded before explicit user choice during onboarding)
  const [notes, setNotes] = useState<BubbleNote[]>([]);
  const [appConfig, setAppConfig] = useState<AppConfig>(() => {
    const cached = readLegacyLocalConfig();
    return cached ? { ...DEFAULT_APP_CONFIG, ...cached } : DEFAULT_APP_CONFIG;
  });

  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('loading');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  const [selectedNote, setSelectedNote] = useState<BubbleNote | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [isCompletedOpen, setIsCompletedOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isDriveOpen, setIsDriveOpen] = useState<boolean>(false);
  const [isZenMode, setIsZenMode] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('tank');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<BubbleCategory | null>(null);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchMode, setSearchMode] = useState<SearchMatchMode>('filter');

  // Zero-friction Undo / Redo safety net
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<UndoSnapshot[]>([]);

  // Unified Action / Undo toast
  const [actionToast, setActionToast] = useState<ActionToastState | null>(null);
  const toastHoverRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  const tankCanvasRef = useRef<TankCanvasRef | null>(null);

  // Sync & snapshot refs for quota-efficient Firestore diff batching
  const notesRef = useRef<BubbleNote[]>(notes);
  const configRef = useRef<AppConfig>(appConfig);
  const notesSnapshotMapRef = useRef<Map<string, { sig: string; note: BubbleNote }>>(new Map());
  const lastSavedConfigJsonRef = useRef<string>('');
  const saveDebounceRef = useRef<number | null>(null);
  const skipNextAutoSaveRef = useRef<boolean>(true);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const legacyLocalNotes = useMemo(() => readLegacyLocalNotes(), [user?.uid]);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    configRef.current = appConfig;
  }, [appConfig]);

  const activeTheme = appConfig.theme || 'obsidian';
  const isMidnight = activeTheme === 'midnight';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', activeTheme);
  }, [activeTheme]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = initAuth((signedInUser) => {
      setUser(signedInUser);
      setIsCheckingAuth(false);
    });
    return unsubscribe;
  }, []);

  const showToast = useCallback(
    (message: string, options?: { detail?: string; canUndo?: boolean }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setActionToast({
        id: Date.now() + Math.random(),
        message,
        detail: options?.detail,
        canUndo: Boolean(options?.canUndo),
      });
    },
    []
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setActionToast(null);
  }, []);

  useEffect(() => {
    if (!actionToast) return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const schedule = () => {
      toastTimerRef.current = window.setTimeout(() => {
        if (toastHoverRef.current) {
          schedule();
          return;
        }
        setActionToast((curr) => (curr?.id === actionToast.id ? null : curr));
      }, TOAST_DURATION_MS);
    };
    schedule();
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [actionToast]);

  // Hydrate private Firestore profile, config, notes, and persisted video clips when signed in
  useEffect(() => {
    if (!user) {
      setIsHydrated(false);
      setUserProfile(null);
      setIsOnboardingOpen(false);
      setNotes([]);
      notesSnapshotMapRef.current = new Map();
      lastSavedConfigJsonRef.current = '';
      setSyncStatus('idle');
      return;
    }

    const activeUser = user;
    let cancelled = false;

    async function hydrateForUser() {
      setSyncStatus('loading');
      setIsHydrated(false);
      try {
        const [{ profile }, remoteConfig, remoteNotes] = await Promise.all([
          ensureUserProfile(activeUser),
          fetchUserConfig(activeUser.uid),
          fetchUserNotes(activeUser.uid),
        ]);

        if (cancelled) return;

        const effectiveConfig = remoteConfig || DEFAULT_APP_CONFIG;
        skipNextAutoSaveRef.current = true;
        setUserProfile(profile);
        setAppConfig(effectiveConfig);
        setNotes(remoteNotes);

        notesSnapshotMapRef.current = buildNotesSnapshotMap(remoteNotes);
        lastSavedConfigJsonRef.current = remoteConfig ? JSON.stringify(remoteConfig) : '';
        setLastSavedAt(Date.now());
        setSyncStatus('saved');

        if (!profile.onboardingCompleted) {
          setIsOnboardingOpen(true);
        }
      } catch (err) {
        console.error('Failed hydrating Firebase workspace:', err);
        if (!cancelled) {
          setSyncStatus('error');
          showToast('Could not sync with Firebase — please check connection or retry');
        }
      } finally {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    }

    void hydrateForUser();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, showToast]);

  // Serialized diff-based Firestore writer (minimizes read/write units)
  const flushToFirestore = useCallback(
    async (uid: string, nextNotes: BubbleNote[], nextConfig: AppConfig) => {
      const task = async () => {
        setSyncStatus('saving');
        try {
          const configJson = JSON.stringify(nextConfig);
          const tasks: Promise<unknown>[] = [];

          if (configJson !== lastSavedConfigJsonRef.current) {
            tasks.push(
              saveUserConfig(uid, nextConfig).then(() => {
                lastSavedConfigJsonRef.current = configJson;
              })
            );
          }

          tasks.push(
            syncNotesDiff(uid, notesSnapshotMapRef.current, nextNotes).then((updatedMap) => {
              notesSnapshotMapRef.current = updatedMap;
            })
          );

          await Promise.all(tasks);
          setLastSavedAt(Date.now());
          setSyncStatus('saved');
        } catch (err) {
          console.error('Firestore save error:', err);
          setSyncStatus('error');
        }
      };

      const nextPromise = saveQueueRef.current.then(task, task);
      saveQueueRef.current = nextPromise.then(
        () => undefined,
        () => undefined
      );
      await nextPromise;
    },
    []
  );

  // Debounced auto-save to Firestore whenever notes or config mutate post-hydration
  useEffect(() => {
    if (!user || !isHydrated || isOnboardingOpen) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    if (saveDebounceRef.current !== null) {
      window.clearTimeout(saveDebounceRef.current);
    }

    saveDebounceRef.current = window.setTimeout(() => {
      saveDebounceRef.current = null;
      void flushToFirestore(user.uid, notes, appConfig);
    }, FIRESTORE_SAVE_DEBOUNCE_MS);

    return () => {
      if (saveDebounceRef.current !== null) {
        window.clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
      }
    };
  }, [notes, appConfig, user, isHydrated, isOnboardingOpen, flushToFirestore]);

  const handleSyncNow = useCallback(() => {
    if (!user) return;
    if (saveDebounceRef.current !== null) {
      window.clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = null;
    }
    void flushToFirestore(user.uid, notesRef.current, configRef.current);
  }, [user, flushToFirestore]);

  const handleGoogleLogin = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      setAuthNotice(formatAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logout();
      setSelectedNote(null);
      setIsSettingsOpen(false);
      setIsDriveOpen(false);
      setUndoStack([]);
      setRedoStack([]);
      setActiveCategoryFilter(null);
      setActiveTagFilter(null);
      setSearchQuery('');
    } catch (err) {
      console.error('Sign out error:', err);
      showToast('Unable to sign out right now');
    }
  };

  const handleOnboardingConnectDrive = async (): Promise<boolean> => {
    if (!user) return false;
    let token = getAccessToken();
    if (!token) {
      token = await reconnectGoogleDrive();
    }
    const folderId = await ensureBubbleNoteFolder(token, userProfile?.driveFolderId);
    const savedFile = await uploadDriveBackup(token, folderId, notesRef.current, configRef.current);
    const now = Date.now();
    await updateUserProfileFields(user.uid, {
      driveFolderId: folderId,
      driveBackupFileId: savedFile.id,
      lastDriveBackupAtMs: now,
    });
    setUserProfile((prev) =>
      prev
        ? {
            ...prev,
            driveFolderId: folderId,
            driveBackupFileId: savedFile.id,
            lastDriveBackupAtMs: now,
          }
        : prev
    );
    return true;
  };

  const handleCompleteOnboarding = async ({
    displayName,
    seedChoice,
  }: {
    displayName: string;
    seedChoice: OnboardingSeedChoice;
    driveLinked: boolean;
  }) => {
    if (!user) return;
    let initialNotes: BubbleNote[] = notesRef.current;

    if (seedChoice === 'samples') {
      initialNotes = INITIAL_BUBBLE_NOTES;
    } else if (seedChoice === 'migrate-local' && legacyLocalNotes.length > 0) {
      initialNotes = legacyLocalNotes;
    } else if (seedChoice === 'empty' && notesRef.current.length === 0) {
      initialNotes = [];
    }

    skipNextAutoSaveRef.current = true;
    setNotes(initialNotes);

    await updateUserProfileFields(user.uid, {
      displayName,
      onboardingCompleted: true,
    });
    setUserProfile((prev) =>
      prev ? { ...prev, displayName, onboardingCompleted: true } : prev
    );
    await flushToFirestore(user.uid, initialNotes, configRef.current);
    setIsOnboardingOpen(false);
    showToast('Welcome to BubbleNote');
  };

  const pushUndoSnapshot = useCallback((label: string, snapshotNotes: BubbleNote[]) => {
    const entry: UndoSnapshot = {
      label,
      notes: cloneNotes(snapshotNotes),
    };
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), entry]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const currentSnapshot: UndoSnapshot = {
        label: last.label,
        notes: cloneNotes(notesRef.current),
      };
      setRedoStack((rPrev) => [...rPrev.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot]);
      setNotes(cloneNotes(last.notes));
      setSelectedNote((curr) => {
        if (!curr) return null;
        return last.notes.find((n) => n.id === curr.id) || null;
      });
      soundFx.playBirth();
      showToast(`Undid: ${last.label}`);
      return prev.slice(0, -1);
    });
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const currentSnapshot: UndoSnapshot = {
        label: next.label,
        notes: cloneNotes(notesRef.current),
      };
      setUndoStack((uPrev) => [...uPrev.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot]);
      setNotes(cloneNotes(next.notes));
      setSelectedNote((curr) => {
        if (!curr) return null;
        return next.notes.find((n) => n.id === curr.id) || null;
      });
      soundFx.playPop(1.05);
      showToast(`Redid: ${next.label}`);
      return prev.slice(0, -1);
    });
  }, [showToast]);

  // Global Undo / Redo keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (isInputFocused) return;

      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey)) {
        if (redoStack.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, undoStack.length, redoStack.length]);

  const categories = useMemo(() => getEffectiveCategories(appConfig), [appConfig]);

  const activeNotes = useMemo(() => notes.filter((n) => !n.completed), [notes]);
  const completedNotes = useMemo(() => notes.filter((n) => n.completed), [notes]);
  const todayNotes = useMemo(() => activeNotes.filter((n) => n.isToday), [activeNotes]);

  const allExistingTags = useMemo(() => {
    const tagSet = new Set<string>();
    notes.forEach((n) => {
      n.tags?.forEach((t) => {
        const clean = normalizeTag(t);
        if (clean) tagSet.add(clean);
      });
    });
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }, [notes]);

  useEffect(() => {
    if (!activeTagFilter) return;
    const stillExistsOnActive = activeNotes.some((n) =>
      (n.tags || []).some((t) => normalizeTag(t) === activeTagFilter)
    );
    if (!stillExistsOnActive) {
      setActiveTagFilter(null);
    }
  }, [activeNotes, activeTagFilter]);

  const handleBubbleClick = (clickedNote: BubbleNote) => {
    const fresh = notes.find((n) => n.id === clickedNote.id) || clickedNote;
    setSelectedNote(fresh);
  };

  const handleBubbleMoveToToday = (noteId: string, isToday: boolean) => {
    setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, isToday } : n)));
  };

  const handleRestoreSaturation = (noteId: string) => {
    const restoredAt = Date.now();
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, saturationRestoredAt: restoredAt } : n))
    );
    setSelectedNote((curr) =>
      curr?.id === noteId ? { ...curr, saturationRestoredAt: restoredAt } : curr
    );
  };

  const handleBubbleMerge = (mergedNote: BubbleNote, sourceNoteId: string) => {
    pushUndoSnapshot(`Merge into "${mergedNote.title}"`, notesRef.current);

    setNotes((prev) =>
      prev
        .filter((n) => n.id !== sourceNoteId)
        .map((n) => (n.id === mergedNote.id ? mergedNote : n))
    );

    setSelectedNote((current) => {
      if (current?.id === sourceNoteId || current?.id === mergedNote.id) {
        return mergedNote;
      }
      return current;
    });

    showToast(`Merged into "${mergedNote.title}"`, {
      detail: `Level ${mergedNote.importance}`,
      canUndo: true,
    });
  };

  const handleCreateBubble = (
    newNoteData: Omit<BubbleNote, 'id' | 'createdAt' | 'completed'>
  ) => {
    const newNote: BubbleNote = {
      ...newNoteData,
      id: `bubble-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      completed: false,
    };
    setNotes((prev) => [newNote, ...prev]);
  };

  const handleUpdateNote = (updated: BubbleNote) => {
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    setSelectedNote(updated);
  };

  const handleCompleteNote = (noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId);
    if (target) {
      pushUndoSnapshot(`Pop "${target.title}"`, notesRef.current);
    }

    tankCanvasRef.current?.triggerPop(noteId);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId ? { ...n, completed: true, completedAt: Date.now() } : n
      )
    );

    if (target) {
      showToast(`Popped "${target.title}"`, { canUndo: true });
    }
  };

  const handleDeleteNote = (noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId);
    if (target) {
      pushUndoSnapshot(`Delete "${target.title}"`, notesRef.current);
    }

    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    setSelectedNote((curr) => (curr?.id === noteId ? null : curr));

    if (target) {
      showToast(`Deleted "${target.title}"`, { canUndo: true });
    }
  };

  const handleSplitNote = (
    sourceNote: BubbleNote,
    first: SplitBubbleDraft,
    second: SplitBubbleDraft
  ) => {
    pushUndoSnapshot(`Split "${sourceNote.title}"`, notesRef.current);

    const secondId = `bubble-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    tankCanvasRef.current?.registerSplitPosition(sourceNote.id, secondId);

    const updatedFirst: BubbleNote = {
      ...sourceNote,
      title: first.title,
      fullNote: first.fullNote,
      importance: first.importance,
      category: first.category,
      color:
        first.category === sourceNote.category
          ? sourceNote.color
          : CATEGORY_DEFAULT_COLOR[first.category],
    };

    const createdSecond: BubbleNote = {
      id: secondId,
      title: second.title,
      fullNote: second.fullNote,
      category: second.category,
      tags: sourceNote.tags,
      color:
        second.category === sourceNote.category
          ? sourceNote.color
          : CATEGORY_DEFAULT_COLOR[second.category],
      importance: second.importance,
      createdAt: Date.now(),
      deadline: sourceNote.deadline,
      isToday: sourceNote.isToday,
      completed: false,
    };

    setNotes((prev) =>
      prev.flatMap((n) => (n.id === sourceNote.id ? [updatedFirst, createdSecond] : [n]))
    );

    showToast('Split into 2 orbs', {
      detail: first.title,
      canUndo: true,
    });
  };

  const handleRestoreNote = (noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId);
    if (target) {
      pushUndoSnapshot(`Restore "${target.title}"`, notesRef.current);
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId ? { ...n, completed: false, completedAt: undefined } : n
      )
    );

    if (target) {
      showToast(`Restored "${target.title}"`, { canUndo: true });
    }
  };

  const handleClearCompleted = () => {
    const poppedCount = notesRef.current.filter((n) => n.completed).length;
    if (poppedCount === 0) return;

    pushUndoSnapshot(`Clear ${poppedCount} popped notes`, notesRef.current);
    setNotes((prev) => prev.filter((n) => !n.completed));
    showToast(`Cleared ${poppedCount} popped ${poppedCount === 1 ? 'note' : 'notes'}`, {
      canUndo: true,
    });
  };

  const handleAttachDriveLinkAsBubble = (file: DriveFileItem) => {
    handleCreateBubble({
      title: file.name.slice(0, 120),
      fullNote: `Google Drive file: ${file.name}${
        file.webViewLink ? `\n${file.webViewLink}` : ''
      }`,
      category: 'work',
      tags: ['drive'],
      color: 'blue',
      importance: 3,
      isToday: false,
    });
  };

  const handleRestoreFromDrive = (rawNotes: unknown[], rawConfig?: Partial<AppConfig>) => {
    const sanitized = sanitizeImportedNotes(rawNotes);
    pushUndoSnapshot('Restore Google Drive backup', notesRef.current);
    setNotes(sanitized);
    if (rawConfig) {
      setAppConfig((prev) => ({ ...prev, ...rawConfig }));
    }
    setSelectedNote(null);
    showToast(`Restored ${sanitized.length} notes from Drive`, { canUndo: true });
  };

  const handleChangeViewMode = useCallback((nextMode: ViewMode) => {
    setViewMode(nextMode);
    if (nextMode === 'list') {
      setIsZenMode(false);
    }
  }, []);

  // Auth Gate Screens
  if (isCheckingAuth) {
    return <AuthLoadingScreen theme={activeTheme} />;
  }

  if (!user) {
    return (
      <SignedOutConnectScreen
        onSignIn={() => void handleGoogleLogin()}
        isSigningIn={isSigningIn}
        notice={authNotice}
        theme={activeTheme}
      />
    );
  }

  const latestUndoLabel = undoStack.length > 0 ? undoStack[undoStack.length - 1].label : null;

  return (
    <main
      id="bubblenote-app-root"
      className={`relative w-screen h-screen overflow-hidden select-none font-sans transition-colors duration-300 ${
        isMidnight ? 'bg-black text-slate-50' : 'bg-[#030508] text-slate-200'
      }`}
    >
      {/* Full-Bleed 3D Lava-Lamp Tank Viewport */}
      <div className="relative w-full h-full">
        <TankCanvas
          ref={tankCanvasRef}
          notes={activeNotes}
          onBubbleClick={handleBubbleClick}
          onBubbleMoveToToday={handleBubbleMoveToToday}
          onBubbleMerge={handleBubbleMerge}
          activeCategoryFilter={activeCategoryFilter}
          activeTagFilter={activeTagFilter}
          searchQuery={searchQuery}
          searchMode={searchMode}
          mergeSameCategoryOnly={appConfig.mergeSameCategoryOnly}
          driftSpeed={appConfig.driftSpeed}
          materialStyle={appConfig.materialStyle || 'iridescent-metal'}
          thermalPulse={Boolean(appConfig.thermalPulse)}
          theme={activeTheme}
          isZenMode={isZenMode}
          solidLabelPill={Boolean(appConfig.solidLabelPill)}
          isActive={viewMode === 'tank'}
        />
      </div>

      {/* Scannable List View Overlay */}
      {viewMode === 'list' && (
        <ListView
          notes={activeNotes}
          categories={categories}
          activeCategoryFilter={activeCategoryFilter}
          activeTagFilter={activeTagFilter}
          searchQuery={searchQuery}
          theme={activeTheme}
          isHydrating={!isHydrated && syncStatus === 'loading'}
          onNoteClick={handleBubbleClick}
          onToggleToday={handleBubbleMoveToToday}
          onCompleteNote={handleCompleteNote}
          onRestoreSaturation={handleRestoreSaturation}
          onSelectTagFilter={setActiveTagFilter}
          onClearFilters={() => {
            setActiveCategoryFilter(null);
            setActiveTagFilter(null);
            setSearchQuery('');
          }}
          onOpenCreate={() => setIsCreateOpen(true)}
        />
      )}

      {/* Ultra-Minimal Collapsible Bottom Zen HUD */}
      <BottomDock
        notes={activeNotes}
        categories={categories}
        todayCount={todayNotes.length}
        completedCount={completedNotes.length}
        activeCategoryFilter={activeCategoryFilter}
        activeTagFilter={activeTagFilter}
        searchQuery={searchQuery}
        searchMode={searchMode}
        mergeSameCategoryOnly={appConfig.mergeSameCategoryOnly}
        showWorkflowHints={appConfig.showWorkflowHints}
        isZenMode={isZenMode}
        viewMode={viewMode}
        canUndo={undoStack.length > 0}
        undoLabel={latestUndoLabel}
        syncStatus={syncStatus}
        theme={activeTheme}
        userDisplayName={userProfile?.displayName || user.displayName || undefined}
        userEmail={user.email || undefined}
        userPhotoURL={userProfile?.photoURL || user.photoURL || undefined}
        onChangeViewMode={handleChangeViewMode}
        onUndo={handleUndo}
        onRetrySync={handleSyncNow}
        onOpenDrive={() => setIsDriveOpen(true)}
        onReplayOnboarding={() => setIsOnboardingOpen(true)}
        onSignOut={() => void handleSignOut()}
        onToggleZenMode={() => setIsZenMode((prev) => !prev)}
        onSelectCategoryFilter={setActiveCategoryFilter}
        onSelectTagFilter={setActiveTagFilter}
        onSearchQueryChange={setSearchQuery}
        onSearchModeChange={setSearchMode}
        onOpenCreate={() => setIsCreateOpen(true)}
        onOpenCompleted={() => setIsCompletedOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onAgitateTank={() => tankCanvasRef.current?.agitate()}
        onResetCamera={() => tankCanvasRef.current?.resetCamera()}
      />

      {/* Quiet Action & Undo Toast */}
      {actionToast && (
        <div
          id="bubble-action-toast"
          role="status"
          aria-live="polite"
          onPointerEnter={() => {
            toastHoverRef.current = true;
          }}
          onPointerLeave={() => {
            toastHoverRef.current = false;
          }}
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-[92vw]"
        >
          <div className="obsidian-surface px-4 py-2 rounded-full flex items-center gap-2.5 text-xs text-white pointer-events-auto">
            <span className="truncate max-w-[200px] sm:max-w-[340px] font-medium text-slate-100">
              {actionToast.message}
            </span>
            {actionToast.detail && (
              <>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span
                  className={`font-mono-tabular whitespace-nowrap ${
                    isMidnight ? 'text-[#5efce8]' : 'text-cyan-200'
                  }`}
                >
                  {actionToast.detail}
                </span>
              </>
            )}
            {actionToast.canUndo && undoStack.length > 0 && (
              <>
                <span className="w-px h-3.5 bg-white/15 shrink-0" aria-hidden="true" />
                <button
                  id="btn-toast-undo"
                  type="button"
                  onClick={handleUndo}
                  title="Undo (Cmd/Ctrl+Z)"
                  aria-label="Undo"
                  className={`p-1 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    isMidnight
                      ? 'text-[#5efce8] hover:text-white hover:bg-[#00f5d4]/15'
                      : 'text-cyan-300 hover:text-white hover:bg-cyan-500/15'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="p-0.5 text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* First-Time User Onboarding */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        initialDisplayName={userProfile?.displayName || user.displayName || ''}
        config={appConfig}
        hasLocalNotesToMigrate={legacyLocalNotes.length > 0}
        localNotesCount={legacyLocalNotes.length}
        hasDriveToken={Boolean(getAccessToken())}
        onUpdateConfig={setAppConfig}
        onConnectDriveAndBackup={handleOnboardingConnectDrive}
        onComplete={handleCompleteOnboarding}
      />

      {/* Google Drive Vault Modal */}
      <DriveModal
        isOpen={isDriveOpen}
        onClose={() => setIsDriveOpen(false)}
        notes={notes}
        config={appConfig}
        driveFolderId={userProfile?.driveFolderId}
        onFolderLinked={(folderId) => {
          setUserProfile((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
          if (user) {
            void updateUserProfileFields(user.uid, { driveFolderId: folderId });
          }
        }}
        onBackupSaved={(fileId, folderId) => {
          const now = Date.now();
          setUserProfile((prev) =>
            prev
              ? {
                  ...prev,
                  driveFolderId: folderId,
                  driveBackupFileId: fileId,
                  lastDriveBackupAtMs: now,
                }
              : prev
          );
          if (user) {
            void updateUserProfileFields(user.uid, {
              driveFolderId: folderId,
              driveBackupFileId: fileId,
              lastDriveBackupAtMs: now,
            });
          }
        }}
        onRestoreBackup={handleRestoreFromDrive}
        onAttachDriveLinkAsBubble={handleAttachDriveLinkAsBubble}
      />

      {/* Expanded Note Modal (with Split Bubble support) */}
      <NoteModal
        note={selectedNote}
        isOpen={Boolean(selectedNote)}
        categories={categories}
        existingTags={allExistingTags}
        onClose={() => setSelectedNote(null)}
        onUpdateNote={handleUpdateNote}
        onCompleteNote={handleCompleteNote}
        onDeleteNote={handleDeleteNote}
        onSplitNote={handleSplitNote}
        onSelectTagFilter={(tag) => {
          setActiveTagFilter(tag);
          setSelectedNote(null);
        }}
      />

      {/* Create Bubble Modal */}
      <CreateBubbleModal
        isOpen={isCreateOpen}
        categories={categories}
        existingTags={allExistingTags}
        onClose={() => setIsCreateOpen(false)}
        onCreate={handleCreateBubble}
      />

      {/* Completed History Modal */}
      <CompletedListModal
        isOpen={isCompletedOpen}
        categories={categories}
        onClose={() => setIsCompletedOpen(false)}
        completedNotes={completedNotes}
        onRestoreNote={handleRestoreNote}
        onClearCompleted={handleClearCompleted}
      />

      {/* Tank Setup & Category Customization Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        config={appConfig}
        categories={categories}
        notes={notes}
        syncStatus={syncStatus}
        lastSavedAt={lastSavedAt}
        onSyncNow={handleSyncNow}
        onOpenDrive={() => setIsDriveOpen(true)}
        onUpdateConfig={setAppConfig}
        onImportNotes={(importedNotes) => {
          pushUndoSnapshot('Import JSON backup', notesRef.current);
          setNotes(importedNotes);
          setSelectedNote(null);
          showToast(`Imported ${importedNotes.length} notes`, { canUndo: true });
        }}
        onResetSampleNotes={() => {
          pushUndoSnapshot('Reset to sample bubbles', notesRef.current);
          setNotes(INITIAL_BUBBLE_NOTES);
          setSelectedNote(null);
          showToast('Reset to starter bubbles', { canUndo: true });
        }}
      />

      {/* Discreet Bottom Attribution Footer */}
      <footer
        id="app-footer"
        className={`fixed bottom-1.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none select-none whitespace-nowrap text-[9.5px] tracking-wide ${
          isMidnight ? 'text-slate-500/70' : 'text-slate-500/75'
        }`}
      >
        <span>© 2026 JB³. All rights reserved. JB³</span>
        <span className="mx-1.5 text-slate-600" aria-hidden="true">|</span>
        <span className="font-mono-tabular">BUILD 5853daf</span>
      </footer>
    </main>
  );
}
