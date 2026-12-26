import React, { useCallback, useEffect, useState } from 'react';
import { AppConfig, BubbleNote } from '../types';
import {
  deleteDriveFile,
  downloadDriveBackup,
  DriveAuthError,
  DriveFileItem,
  ensureBubbleNoteFolder,
  listDriveFiles,
  uploadDriveBackup,
} from '../api/driveClient';
import { formatAuthError, getAccessToken, reconnectGoogleDrive } from '../lib/firebase';
import { GoogleSignInButton } from './AuthGate';
import {
  X,
  HardDrive,
  Search,
  RefreshCw,
  Upload,
  Download,
  Trash2,
  ExternalLink,
  Plus,
  FileJson,
  FileText,
  Folder,
  Loader2,
  AlertCircle,
  Check,
} from 'lucide-react';
import { soundFx } from '../audio/soundEffects';

interface ConfirmActionState {
  type: 'restore' | 'overwrite' | 'delete';
  file: DriveFileItem;
}

interface DriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  notes: BubbleNote[];
  config: AppConfig;
  driveFolderId?: string;
  onFolderLinked: (folderId: string) => void;
  onBackupSaved: (fileId: string, folderId: string) => void;
  onRestoreBackup: (rawNotes: unknown[], rawConfig?: Partial<AppConfig>) => void;
  onAttachDriveLinkAsBubble: (file: DriveFileItem) => void;
}

function formatBytes(raw?: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

export const DriveModal: React.FC<DriveModalProps> = ({
  isOpen,
  onClose,
  notes,
  config,
  driveFolderId,
  onFolderLinked,
  onBackupSaved,
  onRestoreBackup,
  onAttachDriveLinkAsBubble,
}) => {
  const [scope, setScope] = useState<'backups' | 'all'>('backups');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [folderId, setFolderId] = useState<string | undefined>(driveFolderId);
  const [needsReconnect, setNeedsReconnect] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(null);

  useEffect(() => {
    setFolderId(driveFolderId);
  }, [driveFolderId]);

  const loadFiles = useCallback(
    async (overrideToken?: string, overrideScope?: 'backups' | 'all', overrideQuery?: string) => {
      const token = overrideToken || getAccessToken();
      if (!token) {
        setNeedsReconnect(true);
        return;
      }

      const activeScope = overrideScope ?? scope;
      const activeQuery = overrideQuery ?? searchQuery;

      setIsLoading(true);
      setError(null);
      setNeedsReconnect(false);
      try {
        let currentFolderId = folderId;
        if (activeScope === 'backups') {
          currentFolderId = await ensureBubbleNoteFolder(token, folderId);
          if (currentFolderId !== folderId) {
            setFolderId(currentFolderId);
            onFolderLinked(currentFolderId);
          }
        }
        const items = await listDriveFiles(token, {
          folderId: activeScope === 'backups' ? currentFolderId : undefined,
          searchQuery: activeQuery,
          pageSize: 40,
        });
        setFiles(items);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          setNeedsReconnect(true);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load Google Drive files.');
        }
      } finally {
        setIsLoading(false);
      }
    },
    [folderId, scope, searchQuery, onFolderLinked]
  );

  useEffect(() => {
    if (!isOpen) {
      setConfirmAction(null);
      setNotice(null);
      setError(null);
      return;
    }
    void loadFiles();
  }, [isOpen, scope]);

  if (!isOpen) return null;

  const isMidnight = (config.theme || 'obsidian') === 'midnight';

  const handleReconnect = async () => {
    setIsWorking(true);
    setError(null);
    try {
      const freshToken = await reconnectGoogleDrive();
      setNeedsReconnect(false);
      soundFx.playBirth();
      await loadFiles(freshToken);
    } catch (err) {
      console.error('Google Drive reconnect failed:', err);
      setError(formatAuthError(err).message);
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveNewBackup = async () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsReconnect(true);
      return;
    }
    setIsWorking(true);
    setError(null);
    setNotice(null);
    try {
      const targetFolder = await ensureBubbleNoteFolder(token, folderId);
      if (targetFolder !== folderId) {
        setFolderId(targetFolder);
        onFolderLinked(targetFolder);
      }
      const saved = await uploadDriveBackup(token, targetFolder, notes, config);
      onBackupSaved(saved.id, targetFolder);
      soundFx.playBirth();
      setNotice(`Saved "${saved.name}" to Google Drive.`);
      if (scope === 'backups') {
        await loadFiles(token, 'backups');
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setNeedsReconnect(true);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to save backup to Google Drive.');
      }
    } finally {
      setIsWorking(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const { type, file } = confirmAction;
    const token = getAccessToken();
    if (!token) {
      setConfirmAction(null);
      setNeedsReconnect(true);
      return;
    }

    setIsWorking(true);
    setError(null);
    setNotice(null);
    try {
      if (type === 'delete') {
        await deleteDriveFile(token, file.id);
        setFiles((prev) => prev.filter((f) => f.id !== file.id));
        soundFx.playPop(0.75);
        setNotice(`Deleted "${file.name}" from Google Drive.`);
      } else if (type === 'overwrite') {
        const targetFolder = await ensureBubbleNoteFolder(token, folderId);
        const updated = await uploadDriveBackup(token, targetFolder, notes, config, {
          existingFileId: file.id,
          fileName: file.name,
        });
        onBackupSaved(updated.id, targetFolder);
        soundFx.playBirth();
        setNotice(`Updated "${updated.name}" in Google Drive.`);
        await loadFiles(token);
      } else if (type === 'restore') {
        const data = await downloadDriveBackup(token, file.id);
        onRestoreBackup(data.notes, data.config);
        soundFx.playBirth();
        setNotice(`Restored backup from "${file.name}".`);
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setNeedsReconnect(true);
      } else {
        setError(err instanceof Error ? err.message : 'Google Drive operation failed.');
      }
    } finally {
      setConfirmAction(null);
      setIsWorking(false);
    }
  };

  const isJsonBackup = (file: DriveFileItem) =>
    file.mimeType === 'application/json' || file.name.toLowerCase().endsWith('.json');

  return (
    <div
      id="drive-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75"
      onClick={onClose}
    >
      <div
        id="drive-modal-card"
        className="relative w-full max-w-2xl rounded-3xl obsidian-modal overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`h-[2px] w-full ${
            isMidnight
              ? 'bg-gradient-to-r from-[#00f5d4] via-sky-400 to-violet-400'
              : 'bg-gradient-to-r from-sky-400 via-cyan-400 to-violet-400'
          }`}
        />

        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/10 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white tracking-tight">
                Google Drive Vault
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Save backups, restore snapshots, or link Drive files into bubbles
              </p>
            </div>
          </div>

          <button
            id="btn-close-drive-modal"
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {needsReconnect ? (
            <div className="py-10 text-center space-y-4 flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-white/[0.04] border border-white/10 flex items-center justify-center text-cyan-300">
                <HardDrive className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h3 className="font-display text-sm font-semibold text-white">
                  Reconnect Google Drive
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  For security, Google Drive tokens are kept only in memory and clear on refresh. Reconnect to browse files or save backups.
                </p>
              </div>
              <GoogleSignInButton
                id="btn-drive-reconnect"
                onClick={handleReconnect}
                disabled={isWorking}
                label="Reconnect Google Drive"
              />
              {error && <p className="text-xs text-rose-300 max-w-sm">{error}</p>}
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setScope('backups')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      scope === 'backups'
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    BubbleNote Backups
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      scope === 'all'
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All Drive Files
                  </button>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => void loadFiles()}
                    disabled={isLoading}
                    title="Refresh files"
                    className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  </button>

                  <button
                    id="btn-drive-save-backup"
                    type="button"
                    onClick={handleSaveNewBackup}
                    disabled={isWorking}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60 ${
                      isMidnight
                        ? 'bg-[#00f5d4] hover:bg-[#5efce8] text-black'
                        : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                    }`}
                  >
                    {isWorking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Save Backup</span>
                  </button>
                </div>
              </div>

              {/* Search Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadFiles(undefined, scope, searchQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 focus-within:border-cyan-400">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      scope === 'backups'
                        ? 'Search BubbleNote backups...'
                        : 'Search your Google Drive...'
                    }
                    className="w-full min-w-0 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/12 text-xs font-medium text-slate-200 cursor-pointer transition-colors"
                >
                  Search
                </button>
              </form>

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/12 border border-rose-400/35 text-xs text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/12 border border-emerald-400/35 text-xs text-emerald-200">
                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              {/* File List */}
              {isLoading ? (
                <div className="divide-y divide-white/10 rounded-2xl border border-white/10 overflow-hidden">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="px-4 py-3.5 flex items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="h-3.5 w-48 rounded bg-white/[0.07]" />
                        <div className="h-3 w-32 rounded bg-white/[0.04]" />
                      </div>
                      <div className="h-7 w-20 rounded-lg bg-white/[0.05]" />
                    </div>
                  ))}
                </div>
              ) : files.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-10 text-center space-y-2">
                  <Folder className="w-6 h-6 text-slate-500 mx-auto" />
                  <p className="text-xs font-medium text-slate-200">
                    {scope === 'backups'
                      ? 'No backups saved in your BubbleNote folder yet'
                      : 'No Google Drive files matched your search'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {scope === 'backups'
                      ? 'Click Save Backup above to upload your current workspace JSON.'
                      : 'Try another filename keyword or switch back to BubbleNote Backups.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-white/[0.08] rounded-2xl border border-white/10 bg-white/[0.02] overflow-hidden">
                  {files.map((file) => {
                    const backupFile = isJsonBackup(file);
                    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                    return (
                      <li
                        key={file.id}
                        className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {backupFile ? (
                            <FileJson className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                          ) : isFolder ? (
                            <Folder className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                          ) : (
                            <FileText className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-white truncate">
                              {file.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                              {file.modifiedTime && (
                                <span>
                                  {new Date(file.modifiedTime).toLocaleDateString([], {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}
                                </span>
                              )}
                              {formatBytes(file.size) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatBytes(file.size)}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-auto">
                          {backupFile && (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ type: 'restore', file })}
                                title="Restore backup into workspace"
                                className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-cyan-500/20 text-[11px] font-medium text-slate-200 hover:text-cyan-100 inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Download className="w-3 h-3" />
                                <span>Restore</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ type: 'overwrite', file })}
                                title="Overwrite this Drive backup with current notes"
                                className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-amber-500/20 text-[11px] font-medium text-slate-200 hover:text-amber-100 inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Upload className="w-3 h-3" />
                                <span>Update</span>
                              </button>
                            </>
                          )}

                          {!isFolder && (
                            <button
                              type="button"
                              onClick={() => {
                                onAttachDriveLinkAsBubble(file);
                                soundFx.playBirth();
                                setNotice(`Created bubble linking to "${file.name}".`);
                              }}
                              title="Create a bubble linked to this Drive file"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-white/[0.08] cursor-pointer transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              title="Open in Google Drive"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'delete', file })}
                            title="Delete file from Google Drive"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/12 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>

        {/* Explicit Confirmation Dialog for Mutating / Destructive Drive Operations */}
        {confirmAction && (
          <div className="absolute inset-0 z-20 bg-black/80 flex items-center justify-center p-6">
            <div className="w-full max-w-sm rounded-2xl obsidian-modal p-5 space-y-4">
              <h3 className="font-display text-sm font-semibold text-white">
                {confirmAction.type === 'delete'
                  ? 'Delete file from Google Drive?'
                  : confirmAction.type === 'overwrite'
                  ? 'Overwrite existing Drive backup?'
                  : 'Restore backup from Google Drive?'}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {confirmAction.type === 'delete' ? (
                  <>
                    Permanently remove <strong className="text-white">{confirmAction.file.name}</strong> from your Google Drive. This cannot be undone.
                  </>
                ) : confirmAction.type === 'overwrite' ? (
                  <>
                    Replace the contents of <strong className="text-white">{confirmAction.file.name}</strong> with your current {notes.length} notes and settings.
                  </>
                ) : (
                  <>
                    Replace your active workspace with the notes stored inside <strong className="text-white">{confirmAction.file.name}</strong>. You can still Undo afterwards.
                  </>
                )}
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  disabled={isWorking}
                  className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-drive-confirm-action"
                  type="button"
                  onClick={executeConfirmedAction}
                  disabled={isWorking}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                    confirmAction.type === 'delete'
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                  }`}
                >
                  {isWorking && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {confirmAction.type === 'delete'
                      ? 'Delete'
                      : confirmAction.type === 'overwrite'
                      ? 'Overwrite'
                      : 'Restore'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
