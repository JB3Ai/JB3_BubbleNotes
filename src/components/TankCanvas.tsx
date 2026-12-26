import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import {
  AppTheme,
  BubbleMaterialStyle,
  BubbleNote,
  DriftSpeedPreset,
  SearchMatchMode,
} from '../types';
import {
  getBubbleTheme,
  getDeadlineInfo,
  getSearchTokens,
  normalizeTags,
  noteMatchesSearchQuery,
} from '../constants';
import {
  LavaLampTankEngine,
  MergePreviewState,
  OrbScreenSnapshot,
} from '../scene/LavaLampTankEngine';
import { Film, Target, Sparkles, Lock, FileText } from 'lucide-react';

function renderHighlightedTitle(
  title: string,
  query: string,
  isMidnight: boolean
): React.ReactNode {
  const tokens = getSearchTokens(query);
  if (tokens.length === 0) return title;

  const escaped = tokens
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return title;

  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = title.split(regex);
  if (parts.length <= 1) return title;

  return parts.map((part, idx) => {
    const isMatch = tokens.some((t) => part.toLowerCase() === t);
    if (!isMatch) return part;
    return (
      <mark
        key={`${part}-${idx}`}
        className={`rounded px-0.5 ${
          isMidnight
            ? 'bg-[#00f5d4]/30 text-[#a7fff0]'
            : 'bg-cyan-400/30 text-white'
        }`}
      >
        {part}
      </mark>
    );
  });
}

export interface TankCanvasRef {
  triggerPop: (noteId: string) => void;
  agitate: () => void;
  resetCamera: () => void;
  setCategoryFilter: (category: string | null) => void;
  setTagFilter: (tag: string | null) => void;
  setSearchFilter: (query: string, mode?: SearchMatchMode) => void;
  registerSplitPosition: (sourceId: string, newId: string) => void;
}

interface TankCanvasProps {
  notes: BubbleNote[];
  onBubbleClick: (note: BubbleNote) => void;
  onBubbleMoveToToday: (noteId: string, isToday: boolean) => void;
  onBubbleMerge?: (mergedNote: BubbleNote, sourceNoteId: string) => void;
  activeCategoryFilter: string | null;
  activeTagFilter: string | null;
  searchQuery: string;
  searchMode: SearchMatchMode;
  mergeSameCategoryOnly: boolean;
  driftSpeed: DriftSpeedPreset;
  materialStyle: BubbleMaterialStyle;
  thermalPulse: boolean;
  theme: AppTheme;
  isZenMode: boolean;
  solidLabelPill: boolean;
  isActive?: boolean;
}

export const TankCanvas = forwardRef<TankCanvasRef, TankCanvasProps>(
  (
    {
      notes,
      onBubbleClick,
      onBubbleMoveToToday,
      onBubbleMerge,
      activeCategoryFilter,
      activeTagFilter,
      searchQuery,
      searchMode,
      mergeSameCategoryOnly,
      driftSpeed,
      materialStyle,
      thermalPulse,
      theme,
      isZenMode,
      solidLabelPill,
      isActive = true,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const engineRef = useRef<LavaLampTankEngine | null>(null);
    const orbDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const collisionTimersRef = useRef<Map<string, number>>(new Map());
    const lastDiametersRef = useRef<Map<string, number>>(new Map());
    const mergeBadgeRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);

    const callbacksRef = useRef({ onBubbleClick, onBubbleMoveToToday, onBubbleMerge });
    useEffect(() => {
      callbacksRef.current = { onBubbleClick, onBubbleMoveToToday, onBubbleMerge };
    });

    useImperativeHandle(ref, () => ({
      triggerPop: (noteId: string) => {
        engineRef.current?.triggerCompletionPop(noteId);
      },
      agitate: () => {
        engineRef.current?.agitateTank();
      },
      resetCamera: () => {
        engineRef.current?.resetCamera();
      },
      setCategoryFilter: (cat: string | null) => {
        engineRef.current?.setCategoryFilter(cat);
      },
      setTagFilter: (tag: string | null) => {
        engineRef.current?.setTagFilter(tag);
      },
      setSearchFilter: (query: string, mode: SearchMatchMode = 'filter') => {
        engineRef.current?.setSearchFilter(query, mode);
      },
      registerSplitPosition: (sourceId: string, newId: string) => {
        engineRef.current?.registerSplitPosition(sourceId, newId);
      },
    }));

    useEffect(() => {
      if (!mountRef.current) return;

      const engine = new LavaLampTankEngine(mountRef.current);
      engineRef.current = engine;

      engine.setCallbacks(
        (note) => callbacksRef.current.onBubbleClick(note),
        (noteId, isToday) => callbacksRef.current.onBubbleMoveToToday(noteId, isToday),
        (mergedNote, sourceNoteId) => callbacksRef.current.onBubbleMerge?.(mergedNote, sourceNoteId)
      );

      const handleFrameSync = (
        snapshots: OrbScreenSnapshot[],
        mergePreview: MergePreviewState | null
      ) => {
        const activeIds = new Set<string>();

        for (let i = 0; i < snapshots.length; i++) {
          const snap = snapshots[i];
          activeIds.add(snap.id);
          const el = orbDomRefs.current.get(snap.id);
          if (!el) continue;

          const diameter = Math.max(36, snap.screenRadius * 2);
          el.style.transform = `translate3d(${snap.screenX}px, ${snap.screenY}px, 0)`;
          el.style.zIndex = String(snap.isDragging ? 9999 : snap.zOrder);

          const prevDiameter = lastDiametersRef.current.get(snap.id);
          if (prevDiameter === undefined || Math.abs(prevDiameter - diameter) > 0.5) {
            lastDiametersRef.current.set(snap.id, diameter);
            el.style.width = `${diameter}px`;
            el.style.height = `${diameter}px`;
            el.style.marginLeft = `${-diameter / 2}px`;
            el.style.marginTop = `${-diameter / 2}px`;
          }

          el.style.opacity = String(snap.opacity);
          el.style.pointerEvents = snap.opacity > 0.08 ? 'auto' : 'none';
        }

        orbDomRefs.current.forEach((el, id) => {
          if (!activeIds.has(id)) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
          }
        });

        // Update floating merge badge without React re-render
        const badgeEl = mergeBadgeRef.current;
        if (badgeEl) {
          if (mergePreview && mergePreview.active) {
            badgeEl.style.opacity = '1';
            badgeEl.style.transform = `translate3d(${mergePreview.x}px, ${mergePreview.y}px, 0) translate(-50%, -50%)`;
            const allowBox = badgeEl.querySelector('[data-merge-allowed]') as HTMLElement | null;
            const blockBox = badgeEl.querySelector('[data-merge-blocked]') as HTMLElement | null;
            if (mergePreview.blocked) {
              if (allowBox) allowBox.style.display = 'none';
              if (blockBox) blockBox.style.display = 'flex';
            } else {
              if (allowBox) allowBox.style.display = 'flex';
              if (blockBox) blockBox.style.display = 'none';
              const lvlSpan = badgeEl.querySelector('[data-merge-level]');
              if (lvlSpan) {
                lvlSpan.textContent = `Level ${mergePreview.combinedLevel}`;
              }
            }
          } else {
            badgeEl.style.opacity = '0';
          }
        }
      };

      const triggerCollisionSquish = (id: string) => {
        const el = orbDomRefs.current.get(id);
        if (!el) return;

        el.classList.remove('is-colliding');
        void el.offsetWidth;
        el.classList.add('is-colliding');

        const existingTimer = collisionTimersRef.current.get(id);
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
        }

        const timerId = window.setTimeout(() => {
          el.classList.remove('is-colliding');
          collisionTimersRef.current.delete(id);
        }, 720);
        collisionTimersRef.current.set(id, timerId);
      };

      const handleBubbleCollide = (id1: string, id2: string) => {
        triggerCollisionSquish(id1);
        triggerCollisionSquish(id2);
      };

      engine.setVisualSyncCallbacks(handleFrameSync, handleBubbleCollide, setContextLost);
      engine.setCategoryFilter(activeCategoryFilter);
      engine.setTagFilter(activeTagFilter);
      engine.setSearchFilter(searchQuery, searchMode);
      engine.setConfig({ mergeSameCategoryOnly, driftSpeed, materialStyle, thermalPulse, theme });

      const updateSize = () => {
        if (!mountRef.current) return;
        engine.resize(mountRef.current.clientWidth, mountRef.current.clientHeight);
      };

      const resizeObserver = new ResizeObserver(() => {
        updateSize();
      });

      resizeObserver.observe(mountRef.current);
      updateSize();

      engine.syncNotes(notes);
      engine.start();

      return () => {
        resizeObserver.disconnect();
        collisionTimersRef.current.forEach((t) => window.clearTimeout(t));
        collisionTimersRef.current.clear();
        engine.dispose();
        engineRef.current = null;
      };
    }, []);

    useEffect(() => {
      engineRef.current?.syncNotes(notes);
    }, [notes]);

    useEffect(() => {
      engineRef.current?.setCategoryFilter(activeCategoryFilter);
    }, [activeCategoryFilter]);

    useEffect(() => {
      engineRef.current?.setTagFilter(activeTagFilter);
    }, [activeTagFilter]);

    useEffect(() => {
      engineRef.current?.setSearchFilter(searchQuery, searchMode);
    }, [searchQuery, searchMode]);

    useEffect(() => {
      engineRef.current?.setConfig({ mergeSameCategoryOnly, driftSpeed, materialStyle, thermalPulse, theme });
    }, [mergeSameCategoryOnly, driftSpeed, materialStyle, thermalPulse, theme]);

    const isMidnight = theme === 'midnight';

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      engineRef.current?.handlePointerDown(e.clientX, e.clientY);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      engineRef.current?.handlePointerMove(e.clientX, e.clientY);
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
      engineRef.current?.handlePointerUp(e.clientX, e.clientY);
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      engineRef.current?.handleWheel(e.deltaY);
    };

    return (
      <div
        id="tank-canvas-container"
        className={`relative w-full h-full overflow-hidden select-none touch-none transition-colors duration-300 ${
          isMidnight ? 'bg-black' : 'bg-[#030508]'
        } ${isActive ? '' : 'pointer-events-none'}`}
        onPointerDown={isActive ? handlePointerDown : undefined}
        onPointerMove={isActive ? handlePointerMove : undefined}
        onPointerUp={isActive ? handlePointerUp : undefined}
        onPointerCancel={isActive ? handlePointerUp : undefined}
        onWheel={isActive ? handleWheel : undefined}
      >
        {/* Dedicated isolated WebGL mount container */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* Graceful fallback if WebGL context is lost */}
        {contextLost && (
          <div
            className={`absolute inset-0 z-30 flex items-center justify-center text-slate-300 text-sm ${
              isMidnight ? 'bg-black/95' : 'bg-[#030508]/95'
            }`}
          >
            Restoring 3D Iridescent Tank Graphics...
          </div>
        )}

        {/* Synced Projected Semantic DOM Overlay (Upright Crisp Text + CSS Squish Membrane) */}
        <div
          className={`absolute inset-0 pointer-events-none overflow-hidden z-10 transition-opacity duration-200 ${
            isActive ? 'opacity-100' : 'opacity-0 invisible'
          }`}
        >
          {notes.map((note, idx) => {
            const bubbleTheme = getBubbleTheme(note);
            const deadline = getDeadlineInfo(note.deadline);
            const isSmall = note.importance <= 1;
            const visibleTags = normalizeTags(note.tags).slice(0, isSmall ? 1 : 2);
            const hasSearch = searchQuery.trim().length > 0;
            const categoryOrTagBlocked =
              (activeCategoryFilter !== null && note.category !== activeCategoryFilter) ||
              (activeTagFilter !== null &&
                !normalizeTags(note.tags).includes(activeTagFilter));
            const isSearchMatch =
              hasSearch && !categoryOrTagBlocked && noteMatchesSearchQuery(note, searchQuery);
            const tokens = hasSearch ? getSearchTokens(searchQuery) : [];
            const titleLower = note.title.toLowerCase();
            const fullNoteLower = (note.fullNote || '').toLowerCase();
            const matchedInBody =
              isSearchMatch &&
              tokens.some(
                (t) => fullNoteLower.includes(t) && !titleLower.includes(t)
              );

            const isHovered = hoveredNoteId === note.id;

            return (
              <div
                key={note.id}
                onPointerEnter={() => setHoveredNoteId(note.id)}
                onPointerLeave={() =>
                  setHoveredNoteId((curr) => (curr === note.id ? null : curr))
                }
                ref={(node) => {
                  if (node) {
                    orbDomRefs.current.set(note.id, node);
                  } else {
                    orbDomRefs.current.delete(note.id);
                    lastDiametersRef.current.delete(note.id);
                    const timerId = collisionTimersRef.current.get(note.id);
                    if (timerId !== undefined) {
                      window.clearTimeout(timerId);
                      collisionTimersRef.current.delete(note.id);
                    }
                  }
                }}
                className={`lava-orb-wrapper absolute left-0 top-0 rounded-full pointer-events-auto cursor-grab active:cursor-grabbing ${
                  isSearchMatch ? 'is-search-match' : ''
                }`}
                style={
                  {
                    opacity: 0,
                    willChange: 'transform, opacity',
                    '--orb-glow': bubbleTheme.glowColor,
                    '--orb-core': bubbleTheme.coreColor,
                    '--orb-accent': bubbleTheme.accentColor,
                  } as React.CSSProperties
                }
              >
                <div
                  className="lava-orb-membrane w-full h-full flex items-center justify-center"
                  style={{
                    animationDelay: `${-((idx * 1.9) % 12).toFixed(2)}s`,
                  }}
                >
                  <div
                    className={`lava-orb-squish relative w-full h-full border border-transparent flex flex-col items-center justify-center text-center ${
                      isSmall ? 'px-2.5' : 'px-3.5'
                    }`}
                  >
                    {/* Feather-soft radial spotlight scrim (deepens on hover when solid pill is off) */}
                    {!solidLabelPill && (
                      <div
                        className={`lava-orb-scrim absolute inset-[5%] rounded-full pointer-events-none ${
                          isZenMode ? 'opacity-0' : 'opacity-100'
                        }`}
                        style={{
                          background: isHovered
                            ? isMidnight
                              ? 'radial-gradient(circle, rgba(0, 0, 0, 0.90) 0%, rgba(0, 0, 0, 0.64) 58%, rgba(0, 0, 0, 0) 88%)'
                              : 'radial-gradient(circle, rgba(3, 6, 14, 0.84) 0%, rgba(3, 6, 14, 0.56) 58%, rgba(3, 6, 14, 0) 88%)'
                            : isMidnight
                            ? 'radial-gradient(circle, rgba(0, 0, 0, 0.74) 0%, rgba(0, 0, 0, 0.44) 55%, rgba(0, 0, 0, 0) 84%)'
                            : 'radial-gradient(circle, rgba(3, 6, 14, 0.64) 0%, rgba(3, 6, 14, 0.36) 55%, rgba(3, 6, 14, 0) 84%)',
                        }}
                        aria-hidden="true"
                      />
                    )}

                    <div
                      className={`lava-orb-label-content relative z-10 flex flex-col items-center justify-center pointer-events-none ${
                        isZenMode ? 'opacity-0' : 'opacity-100'
                      } ${
                        solidLabelPill
                          ? `rounded-2xl px-2.5 py-1.5 border ${
                              isMidnight
                                ? 'bg-black/92 border-[#00f5d4]/35 shadow-[0_10px_28px_rgba(0,0,0,0.96),0_0_16px_rgba(0,245,212,0.16)]'
                                : 'bg-[#04070e]/92 border-white/15 shadow-[0_10px_26px_rgba(0,0,0,0.9)]'
                            }`
                          : isHovered
                          ? 'rounded-2xl px-2.5 py-1 bg-[#03050a]/75 border border-white/10 shadow-[0_10px_28px_rgba(0,0,0,0.88)]'
                          : ''
                      }`}
                      aria-hidden={isZenMode}
                    >
                      {/* Upright Single-Sentence Bubble Text */}
                      <span
                        className={`lava-orb-title font-display font-semibold leading-[1.2] tracking-[0.005em] text-balance select-none pointer-events-none line-clamp-3 ${
                          isSmall
                            ? 'text-[11.5px]'
                            : note.importance >= 4
                            ? 'text-sm sm:text-[15px]'
                            : 'text-[12.5px] sm:text-[13.5px]'
                        }`}
                        style={{
                          color: '#ffffff',
                          textShadow: solidLabelPill
                            ? '0 1px 2px rgba(0, 0, 0, 0.85)'
                            : '0 1px 2px rgba(0, 0, 0, 0.98), 0 2px 10px rgba(0, 0, 0, 0.92), 0 0 18px rgba(0, 0, 0, 0.75)',
                        }}
                      >
                        {hasSearch
                          ? renderHighlightedTitle(note.title, searchQuery, isMidnight)
                          : note.title}
                      </span>

                      {/* Quiet inline indicators for Today / Video / Urgent Deadline / Search Body Match */}
                      {(note.isToday ||
                        note.videoAttachment ||
                        deadline.urgencyLevel >= 2 ||
                        matchedInBody) && (
                        <div
                          className="mt-1 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[10px] font-medium font-mono-tabular text-white/95 pointer-events-none"
                          style={{
                            textShadow: '0 1px 4px rgba(0, 0, 0, 0.95), 0 0 8px rgba(0, 0, 0, 0.85)',
                          }}
                        >
                          {note.videoAttachment && (
                            <span
                              className={`inline-flex items-center gap-0.5 ${
                                isMidnight ? 'text-[#5efce8]' : 'text-cyan-200'
                              }`}
                              title="Video attached"
                            >
                              <Film className="w-2.5 h-2.5" />
                              <span>Clip</span>
                            </span>
                          )}
                          {note.isToday && (
                            <span
                              className={`inline-flex items-center gap-0.5 ${
                                isMidnight ? 'text-[#5efce8]' : 'text-sky-200'
                              }`}
                            >
                              <Target className="w-2.5 h-2.5" />
                              <span>Today</span>
                            </span>
                          )}
                          {deadline.urgencyLevel >= 2 && (
                            <span
                              className={
                                deadline.status === 'overdue'
                                  ? 'text-rose-200'
                                  : 'text-amber-200'
                              }
                            >
                              {deadline.badgeText}
                            </span>
                          )}
                          {matchedInBody && (
                            <span
                              className={`inline-flex items-center gap-0.5 ${
                                isMidnight ? 'text-[#5efce8]' : 'text-cyan-200'
                              }`}
                            >
                              <FileText className="w-2.5 h-2.5" />
                              <span>in note</span>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Quiet #tag markers */}
                      {visibleTags.length > 0 && !isSmall && (
                        <div
                          className="mt-0.5 flex items-center justify-center gap-1 text-[10px] font-medium font-mono-tabular pointer-events-none"
                          style={{
                            textShadow: '0 1px 4px rgba(0, 0, 0, 0.95), 0 0 8px rgba(0, 0, 0, 0.85)',
                          }}
                        >
                          {visibleTags.map((tag) => {
                            const isTagMatched = activeTagFilter === tag;
                            return (
                              <span
                                key={tag}
                                className={
                                  isTagMatched
                                    ? isMidnight
                                      ? 'text-[#5efce8] font-semibold'
                                      : 'text-cyan-200 font-semibold'
                                    : 'text-slate-100/90'
                                }
                              >
                                #{tag}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Floating Merge Preview Indicator (zero React re-renders during drag) */}
        <div
          ref={mergeBadgeRef}
          className="absolute left-0 top-0 z-20 pointer-events-none opacity-0 transition-opacity duration-150"
        >
          <div
            data-merge-allowed
            className="obsidian-surface px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs text-cyan-200 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Drop to merge</span>
            <span className="text-slate-500">·</span>
            <span data-merge-level className="font-mono-tabular font-semibold text-cyan-300">
              Level 4
            </span>
          </div>
          <div
            data-merge-blocked
            style={{ display: 'none' }}
            className="obsidian-surface px-3.5 py-1.5 rounded-full items-center gap-2 text-xs text-amber-200 whitespace-nowrap border-amber-500/30"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            <span>Same category only</span>
          </div>
        </div>
      </div>
    );
  }
);

TankCanvas.displayName = 'TankCanvas';
