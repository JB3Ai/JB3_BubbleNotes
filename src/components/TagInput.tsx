import React, { useState } from 'react';
import { Hash, Plus, X } from 'lucide-react';
import { normalizeTag } from '../constants';

interface TagInputProps {
  tags: string[];
  onChange: (nextTags: string[]) => void;
  suggestedTags?: string[];
  accentColor?: string;
  inputId?: string;
  maxTags?: number;
}

export const TagInput: React.FC<TagInputProps> = ({
  tags,
  onChange,
  suggestedTags = [],
  accentColor,
  inputId = 'input-bubble-tag',
  maxTags = 12,
}) => {
  const [draft, setDraft] = useState<string>('');

  const addTag = (raw: string) => {
    const cleaned = normalizeTag(raw);
    if (!cleaned) return;
    if (tags.includes(cleaned) || tags.length >= maxTags) {
      setDraft('');
      return;
    }
    onChange([...tags, cleaned]);
    setDraft('');
  };

  const removeTag = (tagToRemove: string) => {
    onChange(tags.filter((t) => t !== tagToRemove));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
      removeTag(tags[tags.length - 1]);
    }
  };

  const availableSuggestions = suggestedTags
    .filter((t) => !tags.includes(t))
    .filter((t) => (!draft.trim() ? true : t.includes(normalizeTag(draft))))
    .slice(0, 8);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={inputId} className="text-xs font-medium text-slate-300">
          Custom Tags
        </label>
        <span className="text-[11px] font-mono-tabular text-slate-500">
          {tags.length}/{maxTags}
        </span>
      </div>

      {/* Selected tags */}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.08] border border-white/15 text-xs text-slate-100"
              style={accentColor ? { borderColor: `${accentColor}45` } : undefined}
            >
              <span className="text-cyan-400 font-mono-tabular">#</span>
              <span>{tag}</span>
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={`Remove tag ${tag}`}
                className="ml-0.5 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Tag input row */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Hash className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id={inputId}
            type="text"
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              if (val.endsWith(',')) {
                addTag(val.slice(0, -1));
              } else {
                setDraft(val);
              }
            }}
            onKeyDown={handleKeyDown}
            disabled={tags.length >= maxTags}
            maxLength={24}
            placeholder={
              tags.length >= maxTags
                ? 'Tag limit reached'
                : 'Add tag (e.g. urgent, q4, design) & press Enter...'
            }
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 disabled:opacity-50"
          />
        </div>
        <button
          type="button"
          onClick={() => addTag(draft)}
          disabled={!normalizeTag(draft) || tags.length >= maxTags}
          className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/12 disabled:opacity-40 border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-cyan-400" />
          <span>Add</span>
        </button>
      </div>

      {/* Existing tank tag suggestions */}
      {availableSuggestions.length > 0 && tags.length < maxTags && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] text-slate-500">Quick add:</span>
          {availableSuggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => addTag(tag)}
              className="px-2 py-0.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/[0.08] text-[11px] text-slate-300 hover:text-cyan-200 transition-colors cursor-pointer"
            >
              +{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
