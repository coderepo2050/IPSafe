/**
 * The single connection-profile picker (FE-3).
 *
 * Before this component the same `listConnectionProfiles` fetch + dropdown was
 * re-implemented inline in Export, Embedding, Chunking, Parsers, ConfigPanel and
 * NodePropertiesModal. Every profile page now renders this instead, and the
 * category it filters by comes from the field's `connection_category`.
 */

import { Loader2 } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useConnectionProfiles, type ConnectionProfileOption } from '@/hooks/useProfileSchema';

export interface ConnectionProfileSelectProps {
  /** Connection category to filter by, e.g. `embedding`, `openai`, `aws`. */
  category: string | undefined;
  value: string;
  onChange: (value: string) => void;
  /**
   * Also hand back the full selected profile row. Pages that derive a sibling
   * field from the connection (e.g. Embedding fills `embeddingprovider` from
   * `connection_type`) use this instead of re-fetching the list themselves.
   */
  onProfileSelected?: (profile: ConnectionProfileOption | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Marks the trigger when the field carries a validation error. */
  invalid?: boolean;
  id?: string;
  /**
   * Which column of the connection row to store.
   *
   * Defaults to `name`, which is what every existing profile page saves and what
   * the designer's `connection_profile_name` expects — do not change that
   * default. Entity extraction opts into `connection_id` because its field is
   * literally named `connection_id` and the backend documents it as "LLM
   * connection profile id". The label shown is the profile name either way, so
   * this never leaks an opaque id into the UI.
   */
  valueKey?: 'name' | 'connection_id';
}

export function ConnectionProfileSelect({
  category,
  value,
  onChange,
  onProfileSelected,
  disabled,
  placeholder = 'Select a connection profile',
  invalid,
  id,
  valueKey = 'name',
}: ConnectionProfileSelectProps) {
  const { data: profiles = [], isLoading, isError } = useConnectionProfiles(category);

  // The stored value for a row. Falls back to the name when the backend omits an
  // id, so switching `valueKey` can never produce an empty option value (Radix
  // rejects those) on a row that lacks the column.
  const valueOf = (profile: ConnectionProfileOption) =>
    (valueKey === 'connection_id' ? profile.connection_id : profile.name) || profile.name;

  const handleChange = (next: string) => {
    onChange(next);
    onProfileSelected?.(profiles.find((p) => valueOf(p) === next));
  };

  // A saved profile may reference a connection the current category filter does
  // not return (it was renamed, or its category changed). Keep it selectable so
  // opening an existing profile never silently blanks the field.
  const current = value ? profiles.find((p) => valueOf(p) === value) : undefined;
  const hasCurrent = value ? Boolean(current) : true;

  return (
    <div className="space-y-1">
      <Select value={value || ''} onValueChange={handleChange} disabled={disabled || isLoading}>
        <SelectTrigger
          id={id}
          className={`h-9 text-sm ${invalid ? 'border-destructive focus:ring-destructive' : ''}`}
        >
          <SelectValue placeholder={isLoading ? 'Loading connections…' : placeholder} />
        </SelectTrigger>
        <SelectContent>
          {!hasCurrent && value && (
            <SelectItem value={value} className="text-sm">
              {value}
            </SelectItem>
          )}
          {profiles.map((profile) => (
            <SelectItem key={profile.connection_id || profile.name} value={valueOf(profile)} className="text-sm">
              {profile.name}
              {profile.connection_type && (
                <span className="ml-2 text-xs text-muted-foreground">{profile.connection_type}</span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isLoading && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading connection profiles…
        </p>
      )}
      {isError && (
        <p className="text-xs text-muted-foreground">
          Connection profiles could not be loaded. You can still type a name on the Connections page.
        </p>
      )}
      {!isLoading && !isError && profiles.length === 0 && category && (
        <p className="text-xs text-muted-foreground">
          No <span className="font-medium">{category}</span> connection profiles yet — create one under Connections.
        </p>
      )}
    </div>
  );
}
