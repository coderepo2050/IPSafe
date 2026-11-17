import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ProfileDraft } from '../lib/profileDraft';
import { useRegisterPending } from './editors/pendingRules';

interface TagInputProps {
  id: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  /** Fixed label sets (document_profile) are shown but cannot be edited. */
  readOnly?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /**
   * Inside a modal: on Apply, add a label that was typed but not added with
   * Enter / "+ Add" (it used to be dropped silently).
   */
  collectInto?: (draft: ProfileDraft, label: string) => ProfileDraft;
}

/** Taxonomy labels: add with Enter or the button, remove with × (CLF-44). */
export function TagInput({ id, tags, onChange, placeholder = 'Add a label…', readOnly, invalid, describedBy, collectInto }: TagInputProps) {
  const [draft, setDraft] = useState('');
  const [duplicate, setDuplicate] = useState(false);

  useRegisterPending({
    hasPending: () => Boolean(collectInto) && !readOnly && Boolean(draft.trim()),
    collect: (profile) => {
      const value = draft.trim();
      // A duplicate is harmless — the label is already there.
      if (!collectInto || readOnly || !value || tags.includes(value)) return { draft: profile, errors: [] };
      return { draft: collectInto(profile, value), errors: [] };
    },
    clear: () => {
      setDraft('');
      setDuplicate(false);
    },
  });

  const add = () => {
    const value = draft.trim();
    if (!value) return;
    if (tags.includes(value)) {
      setDuplicate(true);
      return;
    }
    onChange([...tags, value]);
    setDraft('');
    setDuplicate(false);
  };

  return (
    <div className="space-y-2">
      <ul className="flex min-h-9 flex-wrap items-center gap-1.5" aria-label="Labels">
        {tags.map((tag) => (
          <li key={tag}>
            <Badge variant="secondary" className="gap-1 py-1 pl-2.5 pr-1 text-xs font-medium">
              {tag}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onChange(tags.filter((t) => t !== tag))}
                  className="rounded-sm p-0.5 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Remove label ${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          </li>
        ))}
        {tags.length === 0 && <li className="text-xs text-muted-foreground">No labels yet.</li>}
      </ul>
      {!readOnly && (
        <div className="flex gap-2">
          <Input
            id={id}
            value={draft}
            placeholder={placeholder}
            aria-invalid={invalid || duplicate || undefined}
            aria-describedby={describedBy}
            onChange={(e) => {
              setDraft(e.target.value);
              setDuplicate(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            className="h-9"
          />
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={add} disabled={!draft.trim()}>
            <Plus className="mr-1 h-4 w-4" /> Add
          </Button>
        </div>
      )}
      {duplicate && <p className="text-xs text-destructive">"{draft.trim()}" is already in the list.</p>}
    </div>
  );
}
