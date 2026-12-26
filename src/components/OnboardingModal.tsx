import React, { useState } from 'react';
import { AppConfig, AppTheme, BubbleMaterialStyle } from '../types';
import { APP_THEME_PRESETS, MATERIAL_STYLE_PRESETS } from '../constants';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  HardDrive,
  Loader2,
  Sparkles,
  Upload,
  PlusCircle,
  Inbox,
} from 'lucide-react';
import { soundFx } from '../audio/soundEffects';
import { formatAuthError } from '../lib/firebase';

export type OnboardingSeedChoice = 'empty' | 'samples' | 'migrate-local';

interface OnboardingModalProps {
  isOpen: boolean;
  initialDisplayName: string;
  config: AppConfig;
  hasLocalNotesToMigrate: boolean;
  localNotesCount: number;
  hasDriveToken: boolean;
  onUpdateConfig: (next: AppConfig) => void;
  onConnectDriveAndBackup: () => Promise<boolean>;
  onComplete: (options: {
    displayName: string;
    seedChoice: OnboardingSeedChoice;
    driveLinked: boolean;
  }) => Promise<void>;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  initialDisplayName,
  config,
  hasLocalNotesToMigrate,
  localNotesCount,
  hasDriveToken,
  onUpdateConfig,
  onConnectDriveAndBackup,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState<string>(initialDisplayName);
  const [seedChoice, setSeedChoice] = useState<OnboardingSeedChoice>(
    hasLocalNotesToMigrate ? 'migrate-local' : 'empty'
  );
  const [driveStatus, setDriveStatus] = useState<'idle' | 'working' | 'connected' | 'error'>(
    'idle'
  );
  const [driveError, setDriveError] = useState<string | null>(null);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);

  if (!isOpen) return null;

  const isMidnight = (config.theme || 'obsidian') === 'midnight';

  const handleSetTheme = (theme: AppTheme) => {
    soundFx.playPop(1.2);
    onUpdateConfig({ ...config, theme });
  };

  const handleSetMaterial = (materialStyle: BubbleMaterialStyle) => {
    soundFx.playPop(1.1);
    onUpdateConfig({ ...config, materialStyle });
  };

  const handleConnectDrive = async () => {
    setDriveStatus('working');
    setDriveError(null);
    try {
      const ok = await onConnectDriveAndBackup();
      if (ok) {
        soundFx.playBirth();
        setDriveStatus('connected');
      } else {
        setDriveStatus('error');
        setDriveError('Could not link Google Drive right now. You can connect it later.');
      }
    } catch (err) {
      setDriveStatus('error');
      setDriveError(formatAuthError(err).message);
    }
  };

  const handleFinish = async () => {
    setIsFinishing(true);
    try {
      await onComplete({
        displayName: displayName.trim() || initialDisplayName || 'BubbleNote User',
        seedChoice,
        driveLinked: driveStatus === 'connected',
      });
      soundFx.playBirth();
    } finally {
      setIsFinishing(false);
    }
  };

  return (
    <div
      id="onboarding-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80"
    >
      <div
        id="onboarding-modal-card"
        className="relative w-full max-w-xl rounded-3xl obsidian-modal overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div
          className={`h-[2px] w-full ${
            isMidnight
              ? 'bg-gradient-to-r from-[#00f5d4] via-cyan-400 to-violet-400'
              : 'bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400'
          }`}
        />

        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white tracking-tight">
              {step === 1
                ? 'Welcome to BubbleNote'
                : step === 2
                ? 'Choose your starting tank'
                : 'Connect Google Drive Vault'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Step {step} of 3 ·{' '}
              {step === 1
                ? 'Personalize your name, theme, and orb feel'
                : step === 2
                ? 'Pick how you want to begin your private workspace'
                : 'Optionally save backups inside a BubbleNote folder in Drive'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            {[1, 2, 3].map((idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === step
                    ? isMidnight
                      ? 'w-6 bg-[#00f5d4]'
                      : 'w-6 bg-cyan-400'
                    : idx < step
                    ? 'w-2 bg-cyan-400/50'
                    : 'w-2 bg-white/15'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {step === 1 && (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="input-onboarding-name"
                  className="block text-xs font-medium text-slate-300"
                >
                  Display name
                </label>
                <input
                  id="input-onboarding-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={120}
                  placeholder="How should we greet you?"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-300">Tank Theme</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {APP_THEME_PRESETS.map((preset) => {
                    const selected = (config.theme || 'obsidian') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSetTheme(preset.id)}
                        className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer flex items-center gap-3 ${
                          selected
                            ? preset.id === 'midnight'
                              ? 'bg-[#00f5d4]/12 border-[#00f5d4]/70 text-white'
                              : 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className="w-8 h-8 rounded-full shrink-0 border border-white/25"
                          style={{ background: preset.swatchStyle }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{preset.name}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">{preset.subtitle}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-300">3D Orb Material</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MATERIAL_STYLE_PRESETS.map((preset) => {
                    const selected = (config.materialStyle || 'iridescent-metal') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSetMaterial(preset.id)}
                        className={`p-2.5 rounded-2xl border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                          selected
                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-full shrink-0 border border-white/25"
                          style={{ background: preset.swatchStyle }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{preset.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">{preset.subtitle}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-3">
              {hasLocalNotesToMigrate && (
                <button
                  type="button"
                  onClick={() => setSeedChoice('migrate-local')}
                  className={`w-full p-4 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                    seedChoice === 'migrate-local'
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <Upload className="w-5 h-5 text-cyan-300 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span>Import existing notes ({localNotesCount})</span>
                      {seedChoice === 'migrate-local' && (
                        <Check className="w-4 h-4 text-cyan-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      Move the bubbles currently saved on this device straight into your private Firebase account.
                    </p>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSeedChoice('empty')}
                className={`w-full p-4 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                  seedChoice === 'empty'
                    ? 'bg-cyan-500/15 border-cyan-400 text-white'
                    : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                }`}
              >
                <Inbox className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>Start with a clean empty tank</span>
                    {seedChoice === 'empty' && (
                      <Check className="w-4 h-4 text-cyan-300 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    Zero clutter. Add your own thoughts and tasks one bubble at a time.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSeedChoice('samples')}
                className={`w-full p-4 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                  seedChoice === 'samples'
                    ? 'bg-cyan-500/15 border-cyan-400 text-white'
                    : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                }`}
              >
                <Sparkles className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>Load 7 starter example bubbles</span>
                    {seedChoice === 'samples' && (
                      <Check className="w-4 h-4 text-cyan-300 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    Explore dragging, merging, aging patina, tags, deadlines, and List View immediately.
                  </p>
                </div>
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-start gap-3">
                  <HardDrive
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      isMidnight ? 'text-[#5efce8]' : 'text-cyan-400'
                    }`}
                  />
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white">
                      Your BubbleNote Drive Folder
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Creates a dedicated <strong className="text-slate-200">BubbleNote</strong> folder in your Google Drive so you can save, browse, overwrite, or restore JSON backups anytime.
                    </p>
                  </div>
                </div>

                {driveStatus === 'connected' ? (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/12 border border-emerald-400/35 text-xs font-medium text-emerald-200">
                    <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>Google Drive folder connected and ready.</span>
                  </div>
                ) : (
                  <button
                    id="btn-onboarding-connect-drive"
                    type="button"
                    onClick={handleConnectDrive}
                    disabled={driveStatus === 'working'}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                      isMidnight
                        ? 'bg-[#00f5d4] hover:bg-[#5efce8] text-black'
                        : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                    }`}
                  >
                    {driveStatus === 'working' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Setting up BubbleNote folder...</span>
                      </>
                    ) : (
                      <>
                        <PlusCircle className="w-4 h-4" />
                        <span>
                          {hasDriveToken
                            ? 'Create BubbleNote folder in Drive'
                            : 'Connect Google Drive & create folder'}
                        </span>
                      </>
                    )}
                  </button>
                )}

                {driveError && (
                  <p className="text-xs text-rose-300 leading-relaxed">{driveError}</p>
                )}
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                You can skip this step anytime — your notes are already synced securely to your Firebase account, and Google Drive stays one click away in the bottom dock.
              </p>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-6 py-4 bg-black/40 border-t border-white/10 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">Step 1 of 3</span>
          )}

          {step < 3 ? (
            <button
              id="btn-onboarding-next"
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className={`px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isMidnight
                  ? 'bg-[#00f5d4] hover:bg-[#5efce8] text-black'
                  : 'bg-white hover:bg-slate-100 text-slate-950'
              }`}
            >
              <span>Continue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              id="btn-onboarding-finish"
              type="button"
              onClick={handleFinish}
              disabled={isFinishing}
              className={`px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                isMidnight
                  ? 'bg-[#00f5d4] hover:bg-[#5efce8] text-black'
                  : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
              }`}
            >
              {isFinishing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Preparing...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Enter BubbleNote</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
