import React, { useMemo, useState } from 'react';
import { AppTheme, BubbleCategory, BubbleNote, CategoryMap } from '../types';
import {
  IMPORTANCE_LEVELS,
  getBubbleAgingVisuals,
  getBubbleTheme,
  getDeadlineInfo,
  getFloatingAgeText,
  getSearchTokens,
  normalizeTag,
  normalizeTags,
  noteMatchesSearchQuery,
} from '../constants';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Film,
  Layers,
  Plus,
  Search,
  Target,
  X,
  ArrowUpDown,
} from 'lucide-react';
import { soundFx } from '../audio/soundEffects';

type ListFocusFilter = 'all' | 'today' | 'overdue';
type ListSortKey = 'urgency' | 'importance' | 'newest' | 'oldest' | 'title';

function renderHighlightedText(
  text: string,
  query: string,
  isMidnight: boolean
): React.ReactNode {
  const tokens = getSearchTokens(query);
  if (tokens.length === 0) return text;

  const escaped = tokens
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return text;

  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  return parts.map((part, idx) => {
    const isMatch = tokens.some((t) => part.toLowerCase() === t);
    if (!isMatch) return part;
    return (
      <mark
        key={`${part}-${idx}`}
        className={`rounded px-0.5 ${
          isMidnight
            ? 'bg-[#00f5d4]/25 text-[#a7fff0]'
            : 'bg-cyan-400/25 text-white'
        }`}
      >
        {part}
      </mark>
    );
  });
}

interface ListViewProps {
  notes: BubbleNote[];
  categories: CategoryMap;
  activeCategoryFilter: BubbleCategory | null;
  activeTagFilter: string | null;
  searchQuery: string;
  theme: AppTheme;
  isHydrating: boolean;
  onNoteClick: (note: BubbleNote) => void;
  onToggleToday: (noteId: string, isToday: boolean) => void;
  onCompleteNote: (noteId: string) => void;
  onRestoreSaturation: (noteId: string) => void;
  onSelectTagFilter: (tag: string | null) => void;
  onClearFilters: () => void;
  onOpenCreate: () => void;
}

export const ListView: React.FC<ListViewProps> = ({
  notes,
  categories,
  activeCategoryFilter,
  activeTagFilter,
  searchQuery,
  theme,
  isHydrating,
  onNoteClick,
  onToggleToday,
  onCompleteNote,
  onRestoreSaturation,
  onSelectTagFilter,
  onClearFilters,
  onOpenCreate,
}) => {
  const isMidnight = theme === 'midnight';
  const [focusFilter, setFocusFilter] = useState<ListFocusFilter>('all');
  const [sortBy, setSortBy] = useState<ListSortKey>('urgency');

  const baseFilteredNotes = useMemo(() => {
    const trimmedSearch = searchQuery.trim();
    return notes.filter((note) => {
      if (activeCategoryFilter && note.category !== activeCategoryFilter) return false;
      if (
        activeTagFilter &&
        !(note.tags || []).some((t) => normalizeTag(t) === activeTagFilter)
      ) {
        return false;
      }
      if (trimmedSearch && !noteMatchesSearchQuery(note, trimmedSearch)) return false;
      return true;
    });
  }, [notes, activeCategoryFilter, activeTagFilter, searchQuery]);

  const counts = useMemo(() => {
    let today = 0;
    let overdue = 0;
    for (const note of baseFilteredNotes) {
      if (note.isToday) today += 1;
      const d = getDeadlineInfo(note.deadline);
      if (d.status === 'overdue') overdue += 1;
    }
    return { all: baseFilteredNotes.length, today, overdue };
  }, [baseFilteredNotes]);

  const visibleNotes = useMemo(() => {
    const list = baseFilteredNotes.filter((note) => {
      if (focusFilter === 'today') return note.isToday;
      if (focusFilter === 'overdue') return getDeadlineInfo(note.deadline).status === 'overdue';
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'urgency') {
        const da = getDeadlineInfo(a.deadline);
        const db = getDeadlineInfo(b.deadline);
        if (da.urgencyLevel !== db.urgencyLevel) return db.urgencyLevel - da.urgencyLevel;
        if (da.daysRemaining !== db.daysRemaining) return da.daysRemaining - db.daysRemaining;
        if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
        if (a.importance !== b.importance) return b.importance - a.importance;
        return b.createdAt - a.createdAt;
      }
      if (sortBy === 'importance') {
        if (a.importance !== b.importance) return b.importance - a.importance;
        return b.createdAt - a.createdAt;
      }
      if (sortBy === 'newest') return b.createdAt - a.createdAt;
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      return a.title.localeCompare(b.title);
    });
    return sorted;
  }, [baseFilteredNotes, focusFilter, sortBy]);

  const hasAnyFilter = Boolean(
    activeCategoryFilter || activeTagFilter || searchQuery.trim() || focusFilter !== 'all'
  );

  const nowMs = Date.now();

  return (
    <section
      id="bubblenote-list-view"
      aria-label="Scannable Notes List"
      className={`fixed inset-0 z-10 overflow-y-auto touch-pan-y pt-16 pb-32 px-4 sm:px-6 transition-colors duration-300 ${
        isMidnight ? 'bg-black/95 text-slate-50' : 'bg-[#030508]/95 text-slate-100'
      }`}
    >
      <div className="mx-auto w-full max-w-4xl flex flex-col gap-4">
        {/* Compact List Toolbar */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 pb-3 border-b ${
            isMidnight ? 'border-[#00f5d4]/20' : 'border-white/10'
          }`}
        >
          {/* Focus Icon Segments */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10">
            {(
              [
                { id: 'all', label: 'All', count: counts.all, icon: Layers },
                { id: 'today', label: 'Today', count: counts.today, icon: Target },
                { id: 'overdue', label: 'Overdue', count: counts.overdue, icon: AlertTriangle },
              ] as { id: ListFocusFilter; label: string; count: number; icon: React.ComponentType<{ className?: string }> }[]
            ).map((seg) => {
              const active = focusFilter === seg.id;
              const Icon = seg.icon;
              return (
                <button
                  key={seg.id}
                  id={`btn-list-focus-${seg.id}`}
                  type="button"
                  onClick={() => setFocusFilter(seg.id)}
                  title={`${seg.label} (${seg.count})`}
                  aria-label={`${seg.label} (${seg.count})`}
                  aria-pressed={active}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? isMidnight
                        ? 'bg-[#00f5d4]/18 text-[#80ffea]'
                        : 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      seg.id === 'overdue' && seg.count > 0 && !active
                        ? 'text-rose-300'
                        : ''
                    }`}
                  />
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      seg.id === 'overdue' && seg.count > 0 && !active
                        ? 'text-rose-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {seg.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sort & Active Filter Reset */}
          <div className="flex items-center gap-2 ml-auto">
            {hasAnyFilter && (
              <button
                id="btn-list-clear-filters"
                type="button"
                onClick={() => {
                  setFocusFilter('all');
                  onClearFilters();
                }}
                title="Clear filters"
                aria-label="Clear filters"
                className="w-8 h-8 rounded-lg text-slate-300 hover:text-white bg-white/[0.05] hover:bg-white/10 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <label
              title="Sort"
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-white/[0.04] border border-white/10 text-xs text-slate-300"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="sr-only">Sort notes</span>
              <select
                id="select-list-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ListSortKey)}
                className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none cursor-pointer pr-1"
              >
                <option value="urgency" className="bg-slate-950">Urgency</option>
                <option value="importance" className="bg-slate-950">Importance</option>
                <option value="newest" className="bg-slate-950">Newest</option>
                <option value="oldest" className="bg-slate-950">Oldest</option>
                <option value="title" className="bg-slate-950">Title</option>
              </select>
            </label>
          </div>
        </div>

        {/* Loading Skeleton */}
        {isHydrating ? (
          <div className="divide-y divide-white/10 rounded-2xl obsidian-surface overflow-hidden">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-56 rounded bg-white/[0.06]" />
                  <div className="h-3 w-80 max-w-full rounded bg-white/[0.04]" />
                </div>
                <div className="h-8 w-24 rounded-lg bg-white/[0.05]" />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          /* Empty State (zero active bubbles) */
          <div className="obsidian-surface rounded-2xl px-6 py-16 text-center space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Your tank is clear
            </h2>
            <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
              Create your first bubble to start organizing ideas, deadlines, and notes across both the 3D tank and this scannable list.
            </p>
            <button
              type="button"
              onClick={() => {
                soundFx.playPop(1.2);
                onOpenCreate();
              }}
              title="New bubble"
              aria-label="New bubble"
              className={`inline-flex items-center justify-center w-10 h-10 rounded-full cursor-pointer transition-colors ${
                isMidnight
                  ? 'bg-[#00f5d4] hover:bg-[#5efce8] text-black'
                  : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
              }`}
            >
              <Plus className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        ) : visibleNotes.length === 0 ? (
          /* Filtered Empty State */
          <div className="obsidian-surface rounded-2xl px-6 py-14 text-center space-y-3">
            <Search className="w-5 h-5 text-slate-500 mx-auto" />
            <h2 className="font-display text-sm font-semibold text-white">
              No matching bubbles
            </h2>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Adjust your category, tag, focus segment, or search term to see more items.
            </p>
            <button
              type="button"
              onClick={() => {
                setFocusFilter('all');
                onClearFilters();
              }}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer transition-colors"
            >
              Clear all filters
            </button>
          </div>
        ) : (
          /* Single-Elevation Hairline Table */
          <div className="obsidian-surface rounded-2xl overflow-hidden">

            <ul className="divide-y divide-white/[0.07]">
              {visibleNotes.map((note) => {
                const category = categories[note.category] || categories.general;
                const bubbleTheme = getBubbleTheme(note);
                const deadline = getDeadlineInfo(note.deadline);
                const importance = IMPORTANCE_LEVELS[note.importance] || IMPORTANCE_LEVELS[3];
                const aging = getBubbleAgingVisuals(note, nowMs);
                const tags = normalizeTags(note.tags);
                const hasQuery = searchQuery.trim().length > 0;
                const bodySnippet = note.fullNote?.trim()
                  ? note.fullNote.trim().replace(/\s+/g, ' ')
                  : '';

                return (
                  <li
                    key={note.id}
                    id={`list-row-${note.id}`}
                    className={`group grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_132px_108px_132px] gap-3 sm:gap-4 items-center px-4 py-3 transition-colors ${
                      isMidnight ? 'hover:bg-[#00f5d4]/[0.04]' : 'hover:bg-white/[0.035]'
                    }`}
                  >
                    {/* Main Title, Body Excerpt & Unboxed Metadata */}
                    <button
                      type="button"
                      onClick={() => onNoteClick(note)}
                      className="min-w-0 text-left cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 rounded-lg"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: bubbleTheme.color,
                            opacity: Math.max(0.35, aging.opacityMultiplier),
                          }}
                          aria-hidden="true"
                        />
                        <span className="text-[13.5px] font-semibold text-white truncate">
                          {hasQuery
                            ? renderHighlightedText(note.title, searchQuery, isMidnight)
                            : note.title}
                        </span>
                      </div>

                      {bodySnippet && (
                        <p className="mt-0.5 pl-5 text-xs text-slate-400 truncate">
                          {hasQuery
                            ? renderHighlightedText(bodySnippet, searchQuery, isMidnight)
                            : bodySnippet}
                        </p>
                      )}

                      <div className="mt-1 pl-5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                        <span style={{ color: category.accentColor }}>{category.name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{getFloatingAgeText(note.createdAt)}</span>
                        {aging.canRestore && aging.saturationPercent < 90 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-slate-500">
                              {aging.saturationPercent}% vivid
                            </span>
                          </>
                        )}
                        {note.videoAttachment && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              title="Video attached"
                              aria-label="Video attached"
                              className={`inline-flex items-center ${
                                isMidnight ? 'text-[#5efce8]' : 'text-cyan-300'
                              }`}
                            >
                              <Film className="w-3 h-3" />
                            </span>
                          </>
                        )}
                        {tags.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex flex-wrap items-center gap-x-1.5 text-slate-400">
                              {tags.slice(0, 4).map((tag) => {
                                const isActiveTag = activeTagFilter === tag;
                                return (
                                  <span
                                    key={tag}
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectTagFilter(isActiveTag ? null : tag);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onSelectTagFilter(isActiveTag ? null : tag);
                                      }
                                    }}
                                    className={`font-mono-tabular hover:underline cursor-pointer ${
                                      isActiveTag
                                        ? isMidnight
                                          ? 'text-[#5efce8] font-semibold'
                                          : 'text-cyan-200 font-semibold'
                                        : 'text-slate-300/80 hover:text-cyan-200'
                                    }`}
                                  >
                                    #{tag}
                                  </span>
                                );
                              })}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    {/* Deadline Column */}
                    <div className="pl-5 sm:pl-0 flex items-center justify-between sm:justify-start gap-2 text-xs font-mono-tabular">
                      {deadline.status !== 'none' ? (
                        <span
                          className={
                            deadline.status === 'overdue'
                              ? 'text-rose-300 font-medium'
                              : deadline.status === 'today'
                              ? isMidnight
                                ? 'text-[#5efce8] font-medium'
                                : 'text-cyan-200 font-medium'
                              : deadline.urgencyLevel >= 2
                              ? 'text-amber-200'
                              : 'text-slate-400'
                          }
                        >
                          {deadline.badgeText}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}

                      <span className="sm:hidden text-[11px] text-slate-400">
                        L{note.importance} · {importance.name}
                      </span>
                    </div>

                    {/* Priority Column (Desktop) */}
                    <div className="hidden sm:flex items-center justify-end gap-1.5 text-xs font-mono-tabular text-slate-300">
                      <span>L{note.importance}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400 text-[11px] font-sans">
                        {importance.name}
                      </span>
                    </div>

                    {/* Row Quick Actions */}
                    <div className="pl-5 sm:pl-0 flex items-center sm:justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          soundFx.playTodayDock();
                          onToggleToday(note.id, !note.isToday);
                        }}
                        title={note.isToday ? 'Remove from Today focus' : 'Mark for Today'}
                        aria-pressed={note.isToday}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          note.isToday
                            ? isMidnight
                              ? 'bg-[#00f5d4]/18 text-[#5efce8]'
                              : 'bg-cyan-500/20 text-cyan-200'
                            : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
                        }`}
                      >
                        <Target className="w-3.5 h-3.5" />
                      </button>

                      {aging.canRestore && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFx.playBirth();
                            onRestoreSaturation(note.id);
                          }}
                          title={`Restore full color (${aging.saturationPercent}% vivid)`}
                          aria-label={`Restore saturation for ${note.title}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-white/[0.07] transition-colors cursor-pointer"
                        >
                          <Droplets className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          soundFx.playCompletionBurst();
                          onCompleteNote(note.id);
                        }}
                        title="Complete / Pop bubble"
                        aria-label={`Complete ${note.title}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/12 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};
