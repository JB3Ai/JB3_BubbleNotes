import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AppTheme,
  BubbleCategory,
  BubbleNote,
  CategoryMap,
  SearchMatchMode,
  SyncStatus,
  ViewMode,
} from '../types';
import { normalizeTag, noteMatchesSearchQuery } from '../constants';
import { soundFx } from '../audio/soundEffects';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Waves,
  RotateCcw,
  Volume2,
  VolumeX,
  CheckCircle2,
  Target,
  Filter,
  Settings,
  EyeOff,
  Eye,
  Hash,
  X,
  Search,
  Sparkles,
  LayoutList,
  Orbit,
  Undo2,
  AlertCircle,
  HardDrive,
  LogOut,
  Compass,
  Layers,
} from 'lucide-react';

interface BottomDockProps {
  notes: BubbleNote[];
  categories: CategoryMap;
  todayCount: number;
  completedCount: number;
  activeCategoryFilter: BubbleCategory | null;
  activeTagFilter: string | null;
  searchQuery: string;
  searchMode: SearchMatchMode;
  mergeSameCategoryOnly: boolean;
  showWorkflowHints: boolean;
  isZenMode: boolean;
  viewMode: ViewMode;
  canUndo: boolean;
  undoLabel?: string | null;
  syncStatus: SyncStatus;
  theme?: AppTheme;
  userDisplayName?: string;
  userEmail?: string;
  userPhotoURL?: string;
  onChangeViewMode: (mode: ViewMode) => void;
  onUndo: () => void;
  onRetrySync: () => void;
  onOpenDrive: () => void;
  onReplayOnboarding: () => void;
  onSignOut: () => void;
  onToggleZenMode: () => void;
  onSelectCategoryFilter: (cat: BubbleCategory | null) => void;
  onSelectTagFilter: (tag: string | null) => void;
  onSearchQueryChange: (query: string) => void;
  onSearchModeChange: (mode: SearchMatchMode) => void;
  onOpenCreate: () => void;
  onOpenCompleted: () => void;
  onOpenSettings: () => void;
  onAgitateTank: () => void;
  onResetCamera: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  notes,
  categories,
  todayCount,
  completedCount,
  activeCategoryFilter,
  activeTagFilter,
  searchQuery,
  searchMode,
  mergeSameCategoryOnly,
  showWorkflowHints,
  isZenMode,
  viewMode,
  canUndo,
  undoLabel,
  syncStatus,
  theme = 'obsidian',
  userDisplayName,
  userEmail,
  userPhotoURL,
  onChangeViewMode,
  onUndo,
  onRetrySync,
  onOpenDrive,
  onReplayOnboarding,
  onSignOut,
  onToggleZenMode,
  onSelectCategoryFilter,
  onSelectTagFilter,
  onSearchQueryChange,
  onSearchModeChange,
  onOpenCreate,
  onOpenCompleted,
  onOpenSettings,
  onAgitateTank,
  onResetCamera,
}) => {
  const isMidnight = theme === 'midnight';
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(false);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState<boolean>(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState<boolean>(false);
  const [soundActive, setSoundActive] = useState<boolean>(soundFx.isEnabled());
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isAccountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isAccountMenuOpen]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      if (!note.tags || note.tags.length === 0) continue;
      const seenInNote = new Set<string>();
      for (const rawTag of note.tags) {
        const tag = normalizeTag(rawTag);
        if (!tag || seenInNote.has(tag)) continue;
        seenInNote.add(tag);
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    });
  }, [notes]);

  const trimmedSearch = searchQuery.trim();
  const hasSearch = trimmedSearch.length > 0;

  const searchMatchCount = useMemo(() => {
    if (!hasSearch) return notes.length;
    return notes.filter((note) => {
      if (activeCategoryFilter && note.category !== activeCategoryFilter) return false;
      if (
        activeTagFilter &&
        !(note.tags || []).some((t) => normalizeTag(t) === activeTagFilter)
      ) {
        return false;
      }
      return noteMatchesSearchQuery(note, trimmedSearch);
    }).length;
  }, [notes, activeCategoryFilter, activeTagFilter, hasSearch, trimmedSearch]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT')
      );

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsDockCollapsed(false);
        setIsSearchExpanded(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }

      if (isInputFocused) return;

      if (e.key === '/') {
        e.preventDefault();
        setIsDockCollapsed(false);
        setIsSearchExpanded(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (e.key === 'h' || e.key === 'H') {
        setIsDockCollapsed((prev) => !prev);
      } else if (e.key === 'z' || e.key === 'Z') {
        if (viewMode === 'tank') {
          onToggleZenMode();
        }
      } else if (e.key === 'v' || e.key === 'V') {
        onChangeViewMode(viewMode === 'tank' ? 'list' : 'tank');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onToggleZenMode, onChangeViewMode, viewMode]);

  const handleToggleSound = () => {
    const next = soundFx.toggleSound();
    setSoundActive(next);
  };

  const hasActiveFilter = Boolean(activeCategoryFilter || activeTagFilter);
  const activeCategoryColor = activeCategoryFilter
    ? categories[activeCategoryFilter]?.color
    : null;
  const activeCategoryLabel = activeCategoryFilter
    ? categories[activeCategoryFilter]?.name
    : null;
  const filterTitle =
    activeCategoryLabel && activeTagFilter
      ? `${activeCategoryLabel} · #${activeTagFilter}`
      : activeCategoryLabel
      ? activeCategoryLabel
      : activeTagFilter
      ? `#${activeTagFilter}`
      : 'Filter';
  const showSearchInput = isSearchExpanded || hasSearch;

  return (
    <>
      {/* Minimal Floating Wordmark & Numeric Indicators */}
      <header className="fixed top-4 left-5 right-5 z-20 flex items-center justify-between pointer-events-none select-none">
        <div
          className="flex items-center gap-3 pointer-events-none"
          title={`${notes.length} active${todayCount > 0 ? ` · ${todayCount} today` : ''}`}
        >
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
            BubbleNote
          </h1>
          <span className="text-xs font-mono-tabular text-slate-400">
            {notes.length}
          </span>
          {todayCount > 0 && (
            <span
              className={`inline-flex items-center gap-1 text-xs font-mono-tabular ${
                isMidnight ? 'text-[#5efce8] bio-accent-text' : 'text-cyan-300'
              }`}
              aria-label={`${todayCount} due today`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>{todayCount}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {syncStatus === 'error' && (
            <button
              id="btn-header-retry-sync"
              type="button"
              onClick={onRetrySync}
              title="Sync failed — retry"
              aria-label="Sync failed — retry"
              className="w-9 h-9 rounded-full bg-rose-500/15 border border-rose-400/40 text-rose-200 hover:text-white hover:bg-rose-500/25 flex items-center justify-center transition-colors cursor-pointer"
            >
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
            </button>
          )}

          {/* Signed-In User Avatar Button (Icon-Only) */}
          {(userEmail || userDisplayName) && (
            <div ref={accountMenuRef} className="relative">
              <button
                id="btn-account-menu"
                type="button"
                onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                aria-expanded={isAccountMenuOpen}
                aria-label={userDisplayName || userEmail || 'Account menu'}
                title={userDisplayName || userEmail || 'Account'}
                className="w-9 h-9 rounded-full obsidian-surface hover:border-cyan-400/40 flex items-center justify-center overflow-hidden transition-colors cursor-pointer"
              >
                {userPhotoURL ? (
                  <img
                    src={userPhotoURL}
                    alt={userDisplayName || 'Account avatar'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="w-full h-full bg-cyan-500/20 text-cyan-200 text-xs font-semibold flex items-center justify-center">
                    {(userDisplayName || userEmail || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
              </button>

              {isAccountMenuOpen && (
                <div
                  id="account-menu-dropdown"
                  className="absolute right-0 mt-2 w-52 rounded-2xl obsidian-modal p-1.5 space-y-0.5 z-50"
                >
                  <div className="px-3 py-2 border-b border-white/10 mb-1">
                    <div className="text-xs font-semibold text-white truncate">
                      {userDisplayName || 'BubbleNote User'}
                    </div>
                    {userEmail && (
                      <div className="text-[11px] text-slate-400 truncate">{userEmail}</div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onOpenDrive();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs text-slate-200 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Google Drive Vault</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onReplayOnboarding();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs text-slate-200 hover:bg-white/[0.08] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Compass className="w-3.5 h-3.5 text-violet-300" />
                    <span>Setup Guide</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs text-rose-200 hover:bg-rose-500/12 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-300" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Collapsible Unified Bottom Dock */}
      <div
        id="bottom-zen-dock-wrapper"
        className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center transition-transform duration-300 ease-out max-w-[94vw] ${
          isDockCollapsed ? 'translate-y-[calc(100%+24px)]' : 'translate-y-0'
        }`}
      >
        {/* Expandable Visual Category & Tag Filter Bar */}
        {showFilters && !isDockCollapsed && (
          <div
            id="dock-filter-panel"
            className="mb-2 obsidian-surface rounded-2xl p-2 flex flex-col gap-1.5 max-w-[92vw]"
          >
            {/* Color-Orb Category Filters Row */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <button
                id="btn-filter-category-all"
                type="button"
                onClick={() => onSelectCategoryFilter(null)}
                title={`All (${notes.length})`}
                aria-label="All categories"
                className={`h-8 px-2.5 rounded-xl text-xs font-mono-tabular inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                  activeCategoryFilter === null
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{notes.length}</span>
              </button>
              {(Object.keys(categories) as BubbleCategory[]).map((catKey) => {
                const cat = categories[catKey];
                const count = notes.filter((n) => n.category === catKey).length;
                const selected = activeCategoryFilter === catKey;
                return (
                  <button
                    key={catKey}
                    id={`btn-filter-category-${catKey}`}
                    type="button"
                    onClick={() => onSelectCategoryFilter(selected ? null : catKey)}
                    title={`${cat.name} (${count})`}
                    aria-label={`${cat.name} (${count})`}
                    className={`h-8 px-2.5 rounded-xl text-xs font-mono-tabular inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white/15 text-white ring-1 ring-white/25'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{
                        backgroundColor: cat.color,
                        boxShadow: selected ? `0 0 10px ${cat.color}` : 'none',
                      }}
                    />
                    {count > 0 && <span>{count}</span>}
                  </button>
                );
              })}

              {hasActiveFilter && (
                <button
                  id="btn-clear-all-filters"
                  type="button"
                  onClick={() => {
                    onSelectCategoryFilter(null);
                    onSelectTagFilter(null);
                  }}
                  title="Clear filters"
                  aria-label="Clear filters"
                  className="ml-auto w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-white/12 text-slate-300 hover:text-white inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Custom Tag Filters Row */}
            {tagCounts.length > 0 && (
              <div
                id="dock-tag-filter-bar"
                className="pt-1.5 border-t border-white/10 flex items-center gap-1 overflow-x-auto no-scrollbar"
              >
                <button
                  id="btn-filter-tag-all"
                  type="button"
                  onClick={() => onSelectTagFilter(null)}
                  title="All tags"
                  aria-label="All tags"
                  className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    activeTagFilter === null
                      ? isMidnight
                        ? 'bg-[#00f5d4]/15 text-[#80ffea]'
                        : 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Hash className="w-3.5 h-3.5" />
                </button>

                {tagCounts.map(([tag, count]) => {
                  const selected = activeTagFilter === tag;
                  return (
                    <button
                      key={tag}
                      id={`btn-filter-tag-${tag}`}
                      type="button"
                      onClick={() => onSelectTagFilter(selected ? null : tag)}
                      title={`#${tag} (${count})`}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                        selected
                          ? isMidnight
                            ? 'bg-[#00f5d4]/18 border-[#00f5d4]/60 text-[#80ffea]'
                            : 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      <span>#{tag}</span>
                      <span className="font-mono-tabular text-[10px] text-slate-400">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Icon-Only Collapse / Expand Handle */}
        <button
          id="btn-toggle-zen-dock"
          type="button"
          onClick={() => setIsDockCollapsed((prev) => !prev)}
          title={isDockCollapsed ? 'Show dock (H)' : 'Hide dock (H)'}
          aria-label={isDockCollapsed ? 'Show dock' : 'Hide dock'}
          className={`px-3 py-1 rounded-t-xl obsidian-surface border-b-0 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition-all ${
            isDockCollapsed ? '-translate-y-10 rounded-xl border-b' : ''
          }`}
        >
          {isDockCollapsed ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Main Icon-Only Floating Control Dock */}
        <nav
          aria-label="Tank Controls"
          className="obsidian-surface rounded-2xl px-2 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full"
        >
          {/* Tank / List View Switcher */}
          <div
            role="group"
            aria-label="Workspace view"
            className="flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.04] border border-white/10 shrink-0"
          >
            <button
              id="btn-view-tank"
              type="button"
              onClick={() => onChangeViewMode('tank')}
              aria-pressed={viewMode === 'tank'}
              aria-label="3D Tank view"
              title="3D Tank (V)"
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                viewMode === 'tank'
                  ? isMidnight
                    ? 'bg-[#00f5d4]/20 text-[#80ffea]'
                    : 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Orbit className="w-4 h-4" />
            </button>
            <button
              id="btn-view-list"
              type="button"
              onClick={() => onChangeViewMode('list')}
              aria-pressed={viewMode === 'list'}
              aria-label="List view"
              title="List (V)"
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? isMidnight
                    ? 'bg-[#00f5d4]/20 text-[#80ffea]'
                    : 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutList className="w-4 h-4" />
            </button>
          </div>

          <div className="w-px h-5 bg-white/10 shrink-0 mx-0.5" />

          {/* Category & Tag Filter Toggle */}
          <button
            id="btn-dock-filters"
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-label={filterTitle}
            title={filterTitle}
            className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              showFilters || hasActiveFilter
                ? isMidnight && hasActiveFilter
                  ? 'bg-[#00f5d4]/15 text-[#80ffea]'
                  : 'bg-white/12 text-white'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Filter className={`w-4 h-4 ${isMidnight && hasActiveFilter ? 'text-[#5efce8]' : ''}`} />
            {hasActiveFilter && (
              <span
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-1 ring-[#05080d]"
                style={{
                  backgroundColor: activeCategoryColor || (isMidnight ? '#00f5d4' : '#22d3ee'),
                }}
              />
            )}
          </button>

          {/* Expandable Icon-First Search */}
          {showSearchInput ? (
            <div
              id="dock-search-bar"
              className={`h-9 flex items-center gap-1.5 px-2.5 rounded-xl border transition-all duration-200 shrink-0 w-44 sm:w-56 ${
                hasSearch
                  ? isMidnight
                    ? 'bg-[#00f5d4]/10 border-[#00f5d4]/50'
                    : 'bg-cyan-500/12 border-cyan-400/45'
                  : 'bg-white/[0.05] border-white/15 focus-within:border-cyan-400/50'
              }`}
            >
              <Search
                className={`w-3.5 h-3.5 shrink-0 ${
                  hasSearch
                    ? isMidnight
                      ? 'text-[#5efce8]'
                      : 'text-cyan-300'
                    : 'text-slate-400'
                }`}
              />
              <input
                ref={searchInputRef}
                id="input-dock-search"
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                onBlur={() => {
                  if (!searchQuery.trim()) {
                    setIsSearchExpanded(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (searchQuery) {
                      onSearchQueryChange('');
                    } else {
                      setIsSearchExpanded(false);
                      e.currentTarget.blur();
                    }
                  }
                }}
                aria-label="Search bubbles by title and content"
                placeholder=""
                className="w-full min-w-0 bg-transparent text-xs text-white focus:outline-none"
              />
              {hasSearch && (
                <>
                  <span
                    id="dock-search-match-count"
                    className={`font-mono-tabular text-[10px] shrink-0 ${
                      searchMatchCount === 0
                        ? 'text-rose-300'
                        : isMidnight
                        ? 'text-[#5efce8]'
                        : 'text-cyan-200'
                    }`}
                  >
                    {searchMatchCount}
                  </span>
                  <button
                    id="btn-toggle-search-mode"
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      onSearchModeChange(searchMode === 'filter' ? 'highlight' : 'filter')
                    }
                    aria-label={
                      searchMode === 'filter' ? 'Switch to spotlight mode' : 'Switch to filter mode'
                    }
                    title={
                      searchMode === 'filter'
                        ? 'Filter mode (click for Glow spotlight)'
                        : 'Glow spotlight mode (click for Filter)'
                    }
                    className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      searchMode === 'highlight'
                        ? isMidnight
                          ? 'bg-[#00f5d4]/25 text-[#80ffea]'
                          : 'bg-cyan-400/25 text-cyan-100'
                        : 'bg-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {searchMode === 'highlight' ? (
                      <Sparkles className="w-3 h-3" />
                    ) : (
                      <Filter className="w-3 h-3" />
                    )}
                  </button>
                </>
              )}
              <button
                id="btn-clear-dock-search"
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSearchQueryChange('');
                  setIsSearchExpanded(false);
                }}
                aria-label="Close search"
                title="Close search"
                className="p-0.5 rounded text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              id="btn-dock-search-trigger"
              type="button"
              onClick={() => {
                setIsSearchExpanded(true);
                requestAnimationFrame(() => searchInputRef.current?.focus());
              }}
              aria-label="Search bubbles (/)"
              title="Search (/ or Cmd+K)"
              className="w-9 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          <div className="w-px h-5 bg-white/10 shrink-0 mx-0.5" />

          {/* Undo */}
          {canUndo && (
            <button
              id="btn-dock-undo"
              type="button"
              onClick={onUndo}
              title={undoLabel ? `Undo: ${undoLabel} (Cmd/Ctrl+Z)` : 'Undo (Cmd/Ctrl+Z)'}
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo last action'}
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isMidnight
                  ? 'text-[#5efce8] hover:bg-[#00f5d4]/15'
                  : 'text-cyan-300 hover:bg-cyan-500/15'
              }`}
            >
              <Undo2 className="w-4 h-4" />
            </button>
          )}

          {/* Google Drive Vault */}
          <button
            id="btn-dock-drive"
            type="button"
            onClick={onOpenDrive}
            title="Google Drive"
            aria-label="Google Drive Vault"
            className="w-9 h-9 rounded-xl text-slate-300 hover:text-cyan-200 hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <HardDrive className="w-4 h-4" />
          </button>

          {/* Tank-only spatial controls */}
          {viewMode === 'tank' && (
            <>
              <button
                id="btn-dock-swirl"
                type="button"
                onClick={onAgitateTank}
                title="Thermal swirl"
                aria-label="Thermal swirl"
                className="w-9 h-9 rounded-xl text-slate-300 hover:text-cyan-300 hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <Waves className="w-4 h-4" />
              </button>

              <button
                id="btn-dock-reset-camera"
                type="button"
                onClick={onResetCamera}
                title="Reset view"
                aria-label="Reset camera view"
                className="w-9 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                id="btn-dock-zen-mode"
                type="button"
                onClick={() => {
                  soundFx.playSquish();
                  onToggleZenMode();
                }}
                aria-pressed={isZenMode}
                aria-label={isZenMode ? 'Show bubble titles' : 'Zen mode'}
                title={isZenMode ? 'Exit Zen mode (Z)' : 'Zen mode (Z)'}
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  isZenMode
                    ? isMidnight
                      ? 'bg-[#00f5d4]/20 text-[#80ffea] border border-[#00f5d4]/60'
                      : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
                }`}
              >
                {isZenMode ? (
                  <Eye className={`w-4 h-4 ${isMidnight ? 'text-[#5efce8]' : 'text-cyan-300'}`} />
                ) : (
                  <EyeOff className="w-4 h-4" />
                )}
              </button>
            </>
          )}

          {/* Completed / Popped Archive */}
          <button
            id="btn-dock-completed"
            type="button"
            onClick={onOpenCompleted}
            title={`Completed (${completedCount})`}
            aria-label={`Completed bubbles (${completedCount})`}
            className="h-9 px-2.5 rounded-xl text-slate-300 hover:text-emerald-300 hover:bg-white/[0.06] flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {completedCount > 0 && (
              <span className="font-mono-tabular text-[11px] text-emerald-300">
                {completedCount}
              </span>
            )}
          </button>

          {/* Sound Toggle */}
          <button
            id="btn-dock-sound"
            type="button"
            onClick={handleToggleSound}
            title={soundActive ? 'Mute' : 'Sound on'}
            aria-label={soundActive ? 'Mute sound' : 'Enable sound'}
            className="w-9 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            {soundActive ? (
              <Volume2 className={`w-4 h-4 ${isMidnight ? 'text-[#5efce8]' : 'text-cyan-400'}`} />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {/* Settings */}
          <button
            id="btn-dock-settings"
            type="button"
            onClick={() => {
              soundFx.playPop(1.0);
              onOpenSettings();
            }}
            title="Settings"
            aria-label="Settings"
            className="w-9 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-white/10 shrink-0 mx-0.5" />

          {/* Primary Icon CTA: New Bubble */}
          <button
            id="btn-dock-new-bubble"
            type="button"
            onClick={() => {
              soundFx.playPop(1.3);
              onOpenCreate();
            }}
            title="New bubble"
            aria-label="New bubble"
            className={`w-9 h-9 rounded-xl font-semibold flex items-center justify-center shrink-0 transition-all cursor-pointer ${
              isMidnight
                ? 'bg-[#00f5d4] hover:bg-[#5efce8] text-black shadow-[0_0_20px_rgba(0,245,212,0.45)]'
                : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
          </button>
        </nav>
      </div>
    </>
  );
};
