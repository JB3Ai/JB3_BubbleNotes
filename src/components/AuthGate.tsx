import React from 'react';
import { AppTheme } from '../types';
import { AuthNoticeInfo } from '../lib/firebase';
import { Loader2, Cloud, HardDrive, ShieldCheck, ExternalLink, AlertCircle } from 'lucide-react';

export const GoogleLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-[18px] h-[18px]' }) => (
  <svg
    version="1.1"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className={className}
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
    <path fill="none" d="M0 0h48v48H0z" />
  </svg>
);

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  id?: string;
}> = ({ onClick, disabled = false, label = 'Sign in with Google', id = 'btn-google-sign-in' }) => (
  <button
    id={id}
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="gsi-material-button w-full sm:w-auto"
  >
    <div className="gsi-material-button-state" />
    <div className="gsi-material-button-content-wrapper">
      <div className="gsi-material-button-icon">
        {disabled ? (
          <Loader2 className="w-[18px] h-[18px] animate-spin text-slate-600" />
        ) : (
          <GoogleLogoSvg />
        )}
      </div>
      <span className="gsi-material-button-contents">
        {disabled ? 'Connecting...' : label}
      </span>
    </div>
  </button>
);

export const AuthLoadingScreen: React.FC<{ theme?: AppTheme }> = ({ theme = 'obsidian' }) => {
  const isMidnight = theme === 'midnight';
  return (
    <main
      className={`w-screen h-screen flex flex-col items-center justify-center gap-4 font-sans ${
        isMidnight ? 'bg-black text-slate-100' : 'bg-[#030508] text-slate-200'
      }`}
    >
      <div className="font-display text-2xl font-semibold tracking-tight text-white">
        BubbleNote
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <Loader2 className={`w-4 h-4 animate-spin ${isMidnight ? 'text-[#5efce8]' : 'text-cyan-400'}`} />
        <span>Checking your session...</span>
      </div>
    </main>
  );
};

interface SignedOutConnectScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice?: AuthNoticeInfo | null;
  theme?: AppTheme;
}

export const SignedOutConnectScreen: React.FC<SignedOutConnectScreenProps> = ({
  onSignIn,
  isSigningIn,
  notice,
  theme = 'obsidian',
}) => {
  const isMidnight = theme === 'midnight';

  return (
    <main
      id="bubblenote-signed-out-screen"
      className={`relative w-screen h-screen overflow-hidden flex flex-col items-center justify-center p-6 font-sans ${
        isMidnight ? 'bg-black text-slate-50' : 'bg-[#030508] text-slate-100'
      }`}
    >
      {/* Calm ambient aurora backdrop (pure CSS, zero fake Workspace data) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isMidnight
            ? 'radial-gradient(circle at 28% 26%, rgba(0, 245, 212, 0.14) 0%, transparent 42%), radial-gradient(circle at 74% 68%, rgba(56, 189, 248, 0.10) 0%, transparent 46%), radial-gradient(circle at 50% 50%, rgba(168, 85, 247, 0.08) 0%, transparent 55%)'
            : 'radial-gradient(circle at 28% 28%, rgba(34, 211, 238, 0.14) 0%, transparent 44%), radial-gradient(circle at 72% 70%, rgba(129, 140, 248, 0.12) 0%, transparent 46%), radial-gradient(circle at 52% 45%, rgba(232, 121, 249, 0.07) 0%, transparent 52%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md obsidian-modal rounded-3xl p-8 sm:p-10 text-center space-y-7">
        <div className="space-y-2.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            BubbleNote
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-xs mx-auto text-balance">
            Your thoughts, floating like tranquil lava-lamp orbs — backed by your private Google account.
          </p>
        </div>

        <div className="space-y-3 text-left border-y border-white/10 py-5">
          <div className="flex items-start gap-3">
            <Cloud
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isMidnight ? 'text-[#5efce8]' : 'text-cyan-400'
              }`}
            />
            <div>
              <div className="text-xs font-semibold text-white">Private Cloud Sync</div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Your bubbles, tags, and settings sync securely in your own Firebase Firestore workspace.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <HardDrive
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isMidnight ? 'text-[#5efce8]' : 'text-violet-300'
              }`}
            />
            <div>
              <div className="text-xs font-semibold text-white">Google Drive Vault</div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Save and restore JSON backups or link Drive files straight into any floating orb.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isMidnight ? 'text-[#5efce8]' : 'text-emerald-400'
              }`}
            />
            <div>
              <div className="text-xs font-semibold text-white">Permission-First Access</div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Every Google Drive backup overwrite, restore, or delete always asks for confirmation first.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3 flex flex-col items-center">
          <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
          {notice && (
            <div
              role="alert"
              className="w-full rounded-2xl border border-rose-400/30 bg-rose-950/35 px-4 py-3 text-left space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-rose-200 leading-relaxed break-words">
                    {notice.message}
                  </p>
                  {notice.code && (
                    <p className="text-[10px] font-mono-tabular text-rose-300/75">
                      Error code: {notice.code}
                    </p>
                  )}
                </div>
              </div>
              {(notice.showOpenInNewTab || notice.helpUrl) && (
                <div className="flex flex-wrap items-center gap-2 pt-1 pl-5">
                  {notice.showOpenInNewTab && typeof window !== 'undefined' && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open in new tab</span>
                    </a>
                  )}
                  {notice.helpUrl && (
                    <a
                      href={notice.helpUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{notice.helpLabel || 'Open Firebase Console'}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
          <p className="text-[11px] text-slate-500">
            Accesses Firebase Authentication, Firestore, and Google Drive with your permission.
          </p>
        </div>
      </div>

      {/* Discreet Bottom Attribution Footer */}
      <footer
        className={`fixed bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-none select-none whitespace-nowrap text-[9.5px] tracking-wide ${
          isMidnight ? 'text-slate-500/70' : 'text-slate-500/75'
        }`}
      >
        <span>© 2026 JB³. All rights reserved. JB³</span>
        <span className="mx-1.5 text-slate-600" aria-hidden="true">|</span>
        <span className="font-mono-tabular">BUILD 5853daf</span>
      </footer>
    </main>
  );
};
