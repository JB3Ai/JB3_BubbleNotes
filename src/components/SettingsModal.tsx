import React, { useState, useEffect, useRef } from 'react';
import {
  AppConfig,
  AppTheme,
  BubbleCategory,
  BubbleColorId,
  BubbleImportance,
  BubbleMaterialStyle,
  BubbleNote,
  CategoryMap,
  DriftSpeedPreset,
  SyncStatus,
  VideoAttachment,
} from '../types';
import {
  APP_THEME_PRESETS,
  CATEGORIES,
  DEFAULT_APP_CONFIG,
  JELLYFISH_COLORS,
  MATERIAL_STYLE_PRESETS,
  normalizeTags,
} from '../constants';
import { soundFx } from '../audio/soundEffects';
import {
  X,
  Settings,
  Tag,
  GitMerge,
  Split,
  Volume2,
  VolumeX,
  RotateCcw,
  Check,
  Sliders,
  Sparkles,
  Flame,
  Moon,
  Download,
  Upload,
  FileJson,
  Type,
} from 'lucide-react';

const VALID_CATEGORIES = new Set<BubbleCategory>([
  'bills',
  'income',
  'family',
  'work',
  'ideas',
  'personal',
  'general',
]);

const VALID_COLORS = new Set<BubbleColorId>(Object.keys(JELLYFISH_COLORS) as BubbleColorId[]);

export function sanitizeImportedNotes(raw: unknown): BubbleNote[] {
  const candidateArray: unknown[] | null = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { notes?: unknown[] }).notes)
    ? (raw as { notes: unknown[] }).notes
    : null;

  if (!candidateArray) {
    throw new Error('Invalid backup format. Expected a BubbleNote JSON backup file.');
  }

  const seenIds = new Set<string>();
  const sanitized: BubbleNote[] = [];

  candidateArray.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!rawTitle) return;

    let id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `restored-${Date.now()}-${index}`;
    if (seenIds.has(id)) {
      id = `${id}-${index}`;
    }
    seenIds.add(id);

    const category: BubbleCategory =
      typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category as BubbleCategory)
        ? (obj.category as BubbleCategory)
        : 'general';

    const color: BubbleColorId | undefined =
      typeof obj.color === 'string' && VALID_COLORS.has(obj.color as BubbleColorId)
        ? (obj.color as BubbleColorId)
        : undefined;

    const rawImportance = Number(obj.importance);
    const importance: BubbleImportance =
      Number.isFinite(rawImportance) && rawImportance >= 1 && rawImportance <= 5
        ? (Math.round(rawImportance) as BubbleImportance)
        : 3;

    const createdAt =
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now();

    const completed = Boolean(obj.completed);
    const completedAt =
      completed && typeof obj.completedAt === 'number' && Number.isFinite(obj.completedAt)
        ? obj.completedAt
        : completed
        ? Date.now()
        : undefined;

    const saturationRestoredAt =
      typeof obj.saturationRestoredAt === 'number' && Number.isFinite(obj.saturationRestoredAt)
        ? obj.saturationRestoredAt
        : undefined;

    const deadline =
      typeof obj.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.deadline)
        ? obj.deadline
        : undefined;

    let videoAttachment: VideoAttachment | undefined;
    if (obj.videoAttachment && typeof obj.videoAttachment === 'object') {
      const va = obj.videoAttachment as Record<string, unknown>;
      if (typeof va.url === 'string' && va.url.trim()) {
        videoAttachment = {
          url: va.url,
          aspectRatio: va.aspectRatio === '9:16' ? '9:16' : '16:9',
          prompt: typeof va.prompt === 'string' ? va.prompt : '',
          createdAt:
            typeof va.createdAt === 'number' && Number.isFinite(va.createdAt)
              ? va.createdAt
              : Date.now(),
          interactionId: typeof va.interactionId === 'string' ? va.interactionId : undefined,
        };
      }
    }

    const tags = normalizeTags(obj.tags);

    sanitized.push({
      id,
      title: rawTitle.slice(0, 140),
      fullNote: typeof obj.fullNote === 'string' && obj.fullNote.trim() ? obj.fullNote : undefined,
      category,
      tags: tags.length > 0 ? tags : undefined,
      color,
      importance,
      createdAt,
      saturationRestoredAt,
      deadline,
      isToday: Boolean(obj.isToday),
      completed,
      completedAt,
      videoAttachment,
    });
  });

  if (candidateArray.length > 0 && sanitized.length === 0) {
    throw new Error('No valid bubbles were found in the selected JSON file.');
  }

  return sanitized;
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AppConfig;
  categories: CategoryMap;
  notes: BubbleNote[];
  syncStatus?: SyncStatus;
  lastSavedAt?: number | null;
  onSyncNow?: () => void;
  onOpenDrive?: () => void;
  onUpdateConfig: (next: AppConfig) => void;
  onImportNotes: (importedNotes: BubbleNote[]) => void;
  onResetSampleNotes: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  categories,
  notes,
  syncStatus = 'idle',
  lastSavedAt = null,
  onSyncNow,
  onOpenDrive,
  onUpdateConfig,
  onImportNotes,
  onResetSampleNotes,
}) => {
  const [activeTab, setActiveTab] = useState<'workflow' | 'categories'>('workflow');
  const [draftConfig, setDraftConfig] = useState<AppConfig>(config);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(soundFx.isEnabled());
  const [confirmResetNotes, setConfirmResetNotes] = useState<boolean>(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftConfig(config);
      setSoundEnabled(soundFx.isEnabled());
      setConfirmResetNotes(false);
      setBackupFeedback(null);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const handleCategoryNameChange = (catKey: BubbleCategory, name: string) => {
    const existing = draftConfig.categoryOverrides[catKey] || {};
    const updated: AppConfig = {
      ...draftConfig,
      categoryOverrides: {
        ...draftConfig.categoryOverrides,
        [catKey]: {
          ...existing,
          name,
        },
      },
    };
    setDraftConfig(updated);
    onUpdateConfig(updated);
  };

  const handleCategoryDescChange = (catKey: BubbleCategory, description: string) => {
    const existing = draftConfig.categoryOverrides[catKey] || {};
    const updated: AppConfig = {
      ...draftConfig,
      categoryOverrides: {
        ...draftConfig.categoryOverrides,
        [catKey]: {
          ...existing,
          description,
        },
      },
    };
    setDraftConfig(updated);
    onUpdateConfig(updated);
  };

  const handleResetCategories = () => {
    const updated: AppConfig = {
      ...draftConfig,
      categoryOverrides: {},
    };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    soundFx.playPop(1.0);
  };

  const handleSetMergePolicy = (sameOnly: boolean) => {
    const updated: AppConfig = { ...draftConfig, mergeSameCategoryOnly: sameOnly };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    soundFx.playPop(1.05);
  };

  const handleSetDriftSpeed = (driftSpeed: DriftSpeedPreset) => {
    const updated: AppConfig = { ...draftConfig, driftSpeed };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    soundFx.playSquish();
  };

  const handleSetMaterialStyle = (materialStyle: BubbleMaterialStyle) => {
    const updated: AppConfig = { ...draftConfig, materialStyle };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    soundFx.playPop(1.15);
  };

  const handleSetTheme = (theme: AppTheme) => {
    const updated: AppConfig = { ...draftConfig, theme };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    soundFx.playPop(1.25);
  };

  const handleToggleThermalPulse = () => {
    const next = !draftConfig.thermalPulse;
    const updated: AppConfig = { ...draftConfig, thermalPulse: next };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    if (next) {
      soundFx.playBounce(0.75);
    } else {
      soundFx.playSquish();
    }
  };

  const handleToggleHints = () => {
    const updated: AppConfig = {
      ...draftConfig,
      showWorkflowHints: !draftConfig.showWorkflowHints,
    };
    setDraftConfig(updated);
    onUpdateConfig(updated);
  };

  const handleToggleSolidLabelPill = () => {
    const next = !draftConfig.solidLabelPill;
    const updated: AppConfig = {
      ...draftConfig,
      solidLabelPill: next,
    };
    setDraftConfig(updated);
    onUpdateConfig(updated);
    soundFx.playPop(next ? 1.15 : 0.9);
  };

  const handleToggleSound = () => {
    const next = soundFx.toggleSound();
    setSoundEnabled(next);
  };

  const activeNoteCount = notes.filter((n) => !n.completed).length;
  const completedNoteCount = notes.filter((n) => n.completed).length;

  const handleExportNotes = () => {
    try {
      const payload = {
        app: 'BubbleNote',
        version: 1,
        exportedAt: new Date().toISOString(),
        activeCount: activeNoteCount,
        completedCount: completedNoteCount,
        notes,
      };
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `bubblenote-backup-${dateStr}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      soundFx.playPop(1.2);
      setBackupFeedback({
        type: 'success',
        message: `Exported ${activeNoteCount} active & ${completedNoteCount} completed notes.`,
      });
    } catch {
      setBackupFeedback({
        type: 'error',
        message: 'Unable to generate JSON backup file.',
      });
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const restoredNotes = sanitizeImportedNotes(parsed);
      onImportNotes(restoredNotes);

      const restoredActive = restoredNotes.filter((n) => !n.completed).length;
      const restoredCompleted = restoredNotes.filter((n) => n.completed).length;
      soundFx.playBirth();
      setBackupFeedback({
        type: 'success',
        message: `Restored ${restoredActive} active & ${restoredCompleted} completed notes.`,
      });
    } catch (err) {
      soundFx.playPop(0.75);
      setBackupFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not read backup file. Make sure it is valid JSON.',
      });
    }
  };

  return (
    <div
      id="settings-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75"
      onClick={onClose}
    >
      <div
        id="settings-modal-card"
        className="relative w-full max-w-xl rounded-3xl obsidian-modal overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`h-[2px] w-full ${
            (draftConfig.theme || 'obsidian') === 'midnight'
              ? 'bg-gradient-to-r from-[#00f5d4] via-cyan-400 to-violet-400'
              : 'bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400'
          }`}
        />

        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white tracking-tight">
                Tank Setup & Categories
              </h2>
              <p className="text-xs text-slate-400">
                Customize category names, merge workflow, and drift pace
              </p>
            </div>
          </div>

          <button
            id="btn-close-settings-modal"
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-white/10 flex items-center gap-2">
          <button
            id="tab-settings-workflow"
            type="button"
            onClick={() => setActiveTab('workflow')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'workflow'
                ? 'bg-white/15 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-violet-400" />
            <span>Material & Workflow</span>
          </button>
          <button
            id="tab-settings-categories"
            type="button"
            onClick={() => setActiveTab('categories')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'categories'
                ? 'bg-white/15 text-white'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <Tag className="w-3.5 h-3.5 text-cyan-400" />
            <span>Categories</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {activeTab === 'categories' ? (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  Rename categories to match your life, team, or projects. Changes save instantly.
                </p>
                <button
                  id="btn-reset-category-names"
                  type="button"
                  onClick={handleResetCategories}
                  className="text-[11px] text-slate-400 hover:text-cyan-300 inline-flex items-center gap-1 shrink-0 ml-3 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Names</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {(Object.keys(CATEGORIES) as BubbleCategory[]).map((catKey) => {
                  const base = CATEGORIES[catKey];
                  const override = draftConfig.categoryOverrides[catKey];
                  const currentName = override?.name !== undefined ? override.name : categories[catKey].name;
                  const currentDesc =
                    override?.description !== undefined
                      ? override.description
                      : categories[catKey].description;

                  return (
                    <div
                      key={catKey}
                      className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{
                            backgroundColor: base.color,
                            boxShadow: `0 0 8px ${base.color}`,
                          }}
                        />
                        <input
                          id={`input-category-name-${catKey}`}
                          type="text"
                          value={currentName}
                          onChange={(e) => handleCategoryNameChange(catKey, e.target.value)}
                          onBlur={() => {
                            if (!currentName.trim()) {
                              handleCategoryNameChange(catKey, base.name);
                            }
                          }}
                          maxLength={28}
                          placeholder={base.name}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-cyan-400"
                        />
                        <span className="text-[10px] font-mono-tabular text-slate-500 uppercase shrink-0">
                          {catKey}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={currentDesc}
                        onChange={(e) => handleCategoryDescChange(catKey, e.target.value)}
                        maxLength={60}
                        placeholder={base.description}
                        className="w-full px-3 py-1 rounded-xl bg-transparent border border-white/[0.06] text-[11px] text-slate-400 focus:text-slate-200 focus:outline-none focus:border-cyan-400/60"
                      />
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-5">
              {/* Tank Atmosphere Theme Switcher */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium text-white">
                    <Moon className="w-4 h-4 text-[#00f5d4]" />
                    <span>Tank Theme</span>
                  </div>
                  <span className="text-[11px] text-slate-400">Applies live</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {APP_THEME_PRESETS.map((preset) => {
                    const selected = (draftConfig.theme || 'obsidian') === preset.id;
                    const isMidnightPreset = preset.id === 'midnight';
                    return (
                      <button
                        key={preset.id}
                        id={`btn-theme-${preset.id}`}
                        type="button"
                        onClick={() => handleSetTheme(preset.id)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                          selected
                            ? isMidnightPreset
                              ? 'bg-[#00f5d4]/12 border-[#00f5d4]/70 text-white shadow-[0_0_20px_rgba(0,245,212,0.18)]'
                              : 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className="w-9 h-9 rounded-full shrink-0 border"
                          style={{
                            background: preset.swatchStyle,
                            borderColor: isMidnightPreset ? 'rgba(0, 245, 212, 0.55)' : 'rgba(255, 255, 255, 0.25)',
                            boxShadow: isMidnightPreset && selected ? '0 0 14px rgba(0, 245, 212, 0.45)' : undefined,
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                            <span className="truncate">{preset.name}</span>
                            {selected && (
                              <Check
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isMidnightPreset ? 'text-[#5efce8]' : 'text-cyan-300'
                                }`}
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">{preset.subtitle}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3D Bubble Material Style Switcher */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium text-white">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    <span>3D Orb Material Style</span>
                  </div>
                  <span className="text-[11px] text-slate-400">Applies live</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MATERIAL_STYLE_PRESETS.map((preset) => {
                    const selected = (draftConfig.materialStyle || 'iridescent-metal') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        id={`btn-material-${preset.id}`}
                        type="button"
                        onClick={() => handleSetMaterialStyle(preset.id)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                          selected
                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className="w-9 h-9 rounded-full shrink-0 border border-white/25"
                          style={{ background: preset.swatchStyle }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                            <span className="truncate">{preset.name}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">{preset.subtitle}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Merge / Join Policy */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-white">
                  <GitMerge className="w-4 h-4 text-cyan-400" />
                  <span>Bubble Joining Rule</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    id="btn-policy-same-category"
                    type="button"
                    onClick={() => handleSetMergePolicy(true)}
                    className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer space-y-1 ${
                      draftConfig.mergeSameCategoryOnly
                        ? 'bg-cyan-500/15 border-cyan-400 text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Same Category Only</span>
                      {draftConfig.mergeSameCategoryOnly && (
                        <Check className="w-3.5 h-3.5 text-cyan-300" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Recommended. Keeps bills, work, and ideas cleanly grouped without accidental cross-merges.
                    </p>
                  </button>

                  <button
                    id="btn-policy-any-category"
                    type="button"
                    onClick={() => handleSetMergePolicy(false)}
                    className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer space-y-1 ${
                      !draftConfig.mergeSameCategoryOnly
                        ? 'bg-cyan-500/15 border-cyan-400 text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Allow Cross-Category</span>
                      {!draftConfig.mergeSameCategoryOnly && (
                        <Check className="w-3.5 h-3.5 text-cyan-300" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Join any bubble onto any other bubble; the higher-priority bubble sets the category.
                    </p>
                  </button>
                </div>
              </div>

              {/* Recommended Workflow Note */}
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-cyan-200">
                  <Split className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Join & Split Workflow</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Drag related bubbles together to combine their notes and amplify importance. Need to separate tasks later? Open any bubble and click <strong className="text-slate-200">Split</strong> to divide it cleanly into two drifting orbs.
                </p>
              </div>

              {/* Lava-Lamp Drift Pace */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    <span>Lava-Lamp Drift Pace</span>
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'ultra-slow', label: 'Ultra-Slow', sub: 'Barely drifting' },
                      { id: 'calm', label: 'Slow / Calm', sub: 'Tranquil lava' },
                      { id: 'gentle', label: 'Gentle', sub: 'Soft glide' },
                    ] as { id: DriftSpeedPreset; label: string; sub: string }[]
                  ).map((preset) => {
                    const selected = draftConfig.driftSpeed === preset.id;
                    return (
                      <button
                        key={preset.id}
                        id={`btn-drift-${preset.id}`}
                        type="button"
                        onClick={() => handleSetDriftSpeed(preset.id)}
                        className={`p-2.5 rounded-xl border text-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-cyan-500/20 border-cyan-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div className="text-[10px] opacity-75">{preset.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Thermal Pulse */}
              <div
                className={`flex items-center justify-between p-3.5 rounded-2xl border transition-colors ${
                  draftConfig.thermalPulse
                    ? 'bg-orange-500/12 border-orange-400/40'
                    : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="flex items-center gap-3 pr-3">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                      draftConfig.thermalPulse
                        ? 'bg-orange-500/20 border-orange-400/40 text-orange-300'
                        : 'bg-white/[0.04] border-white/10 text-slate-400'
                    }`}
                  >
                    <Flame className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-white">Thermal Pulse</span>
                      {draftConfig.thermalPulse && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-400/30">
                          Heated
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      Energizes convective currents, raising bubble drift velocity, turbulence, and heated plinth glow
                    </div>
                  </div>
                </div>
                <button
                  id="btn-toggle-thermal-pulse"
                  type="button"
                  role="switch"
                  aria-checked={Boolean(draftConfig.thermalPulse)}
                  aria-label="Toggle Thermal Pulse"
                  onClick={handleToggleThermalPulse}
                  className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                    draftConfig.thermalPulse ? 'bg-orange-500' : 'bg-slate-800'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                      draftConfig.thermalPulse ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Toggles */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-2.5 pr-3">
                    <Type
                      className={`w-4 h-4 shrink-0 ${
                        draftConfig.solidLabelPill ? 'text-cyan-400' : 'text-slate-400'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-medium text-white">
                        Solid Dark Glass Label Pill
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Place an opaque dark glass badge behind bubble text for maximum contrast
                      </div>
                    </div>
                  </div>
                  <button
                    id="btn-toggle-solid-label-pill"
                    type="button"
                    role="switch"
                    aria-checked={Boolean(draftConfig.solidLabelPill)}
                    aria-label="Toggle Solid Dark Glass Label Pill"
                    onClick={handleToggleSolidLabelPill}
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                      draftConfig.solidLabelPill ? 'bg-cyan-500' : 'bg-slate-800'
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        draftConfig.solidLabelPill ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <div>
                    <div className="text-xs font-medium text-white">Workflow Hints</div>
                    <div className="text-[11px] text-slate-400">
                      Show subtle gesture tips in the top-right corner
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleHints}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                      draftConfig.showWorkflowHints ? 'bg-cyan-500' : 'bg-slate-800'
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        draftConfig.showWorkflowHints ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-2.5">
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-500" />
                    )}
                    <div>
                      <div className="text-xs font-medium text-white">Fluid Sound Effects</div>
                      <div className="text-[11px] text-slate-400">
                        Soft acoustic pops on merge, split, and completion
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                      soundEnabled ? 'bg-cyan-500' : 'bg-slate-800'
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        soundEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Backup & Restore (JSON Export / Import) */}
              <div
                id="settings-backup-restore-panel"
                className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-white">
                    <FileJson className="w-4 h-4 text-cyan-400" />
                    <span>Server Storage & Backup</span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-400">
                    {activeNoteCount} active · {completedNoteCount} popped
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    {syncStatus === 'saving'
                      ? 'Syncing changes to Firebase cloud...'
                      : syncStatus === 'error'
                      ? 'Last cloud sync failed — cached locally.'
                      : lastSavedAt
                      ? `Synced to cloud at ${new Date(lastSavedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}`
                      : 'Notes and settings sync automatically to your Firebase account.'}
                  </span>
                  {onSyncNow && (
                    <button
                      id="btn-settings-sync-now"
                      type="button"
                      onClick={onSyncNow}
                      className={`shrink-0 font-medium cursor-pointer transition-colors ${
                        syncStatus === 'error'
                          ? 'text-rose-300 hover:text-rose-200 underline'
                          : 'text-cyan-300 hover:text-cyan-200'
                      }`}
                    >
                      {syncStatus === 'error' ? 'Retry sync' : 'Sync now'}
                    </button>
                  )}
                </div>

                {onOpenDrive && (
                  <button
                    id="btn-settings-open-drive"
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDrive();
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/15 text-xs font-medium text-slate-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>Open Google Drive Vault</span>
                  </button>
                )}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Download a portable JSON backup anytime or restore from a previous export.
                </p>

                <input
                  ref={importInputRef}
                  id="input-import-notes-json"
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFileChange}
                  className="hidden"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    id="btn-export-notes-json"
                    type="button"
                    onClick={handleExportNotes}
                    className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Export JSON</span>
                  </button>

                  <button
                    id="btn-import-notes-json"
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/15 text-slate-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-violet-300" />
                    <span>Import JSON</span>
                  </button>
                </div>

                {backupFeedback && (
                  <div
                    id="settings-backup-feedback"
                    className={`px-3 py-2 rounded-xl border text-[11px] font-medium ${
                      backupFeedback.type === 'success'
                        ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                        : 'bg-rose-500/12 border-rose-400/35 text-rose-200'
                    }`}
                  >
                    {backupFeedback.message}
                  </div>
                )}
              </div>

              {/* Reset Sample Bubbles */}
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
                <div className="text-[11px] text-slate-400">
                  Restore default starter bubbles or reset all tank config.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {confirmResetNotes ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmResetNotes(false)}
                        className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-slate-300 text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetSampleNotes();
                          onUpdateConfig(DEFAULT_APP_CONFIG);
                          setDraftConfig(DEFAULT_APP_CONFIG);
                          setConfirmResetNotes(false);
                          soundFx.playBirth();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Confirm Reset
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetNotes(true)}
                      className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs text-slate-300 cursor-pointer"
                    >
                      Reset Defaults
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-black/40 border-t border-white/10 flex items-center justify-end">
          <button
            id="btn-settings-done"
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
