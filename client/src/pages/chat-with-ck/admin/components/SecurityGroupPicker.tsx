import { IconWarning } from "@/lib/icons";
import { checkPrincipal } from "@shared/principals";
import { useAddSecurityGroup, useSecurityGroups } from "@/hooks/useChatAdmin";
import { MultiSelect } from "./MultiSelect";

interface SecurityGroupPickerProps {
  value: string[];
  onChange: (next: string[]) => void;
}

/** "claims:group:finance" → "Claims"; the heading each group is listed under. */
function domainOf(principal: string): string {
  const head = principal.split(":")[0] ?? "";
  if (!head || head === "public") return "General";
  return head.charAt(0).toUpperCase() + head.slice(1);
}

/**
 * Security groups (AU-5) picked from the Chat Admin's catalog. A new group can
 * still be added from the search box; it is format-checked (AU-6) and saved
 * to the catalog so the next user can simply pick it.
 */
export function SecurityGroupPicker({ value, onChange }: SecurityGroupPickerProps) {
  const groupsQuery = useSecurityGroups();
  const addGroup = useAddSecurityGroup();

  // Grouped by the first part of the principal (claims:group:finance → "claims"),
  // so the list stays readable as more domains are added.
  const options = [...(groupsQuery.data ?? [])]
    .sort((a, b) => a.principal.localeCompare(b.principal))
    .map((g) => ({
      value: g.principal,
      label: g.label ?? g.principal,
      chipLabel: g.label ?? g.principal,
      hint: g.label ? g.principal : g.userCount ? `${g.userCount} user(s)` : undefined,
      group: domainOf(g.principal),
    }));

  const onCreate = async (typed: string) => {
    const check = checkPrincipal(typed);
    if (!check.valid) return check.error ?? "Invalid principal";
    try {
      await addGroup.mutateAsync({ principal: typed });
      return null;
    } catch (err) {
      return (err as Error).message;
    }
  };

  // AU-7: upper case is allowed but matching is exact.
  const warnings = value.map((p) => checkPrincipal(p).warning).filter(Boolean) as string[];

  return (
    <div className="space-y-1.5">
      <MultiSelect
        options={options}
        value={value}
        onChange={onChange}
        placeholder={groupsQuery.isLoading ? "Loading groups…" : "Select security groups"}
        searchPlaceholder="Search, or type a new group (namespace:group:name)"
        emptyText="No groups in the catalog yet — type one to add it"
        onCreate={onCreate}
        createHint="new group"
      />
      {groupsQuery.error && (
        <p className="text-xs text-destructive">Couldn't load the group list: {groupsQuery.error.message}</p>
      )}
      {warnings.map((w) => (
        <p key={w} className="flex items-start gap-1 text-xs text-amber-600">
          <IconWarning className="mt-0.5 h-3 w-3 shrink-0" />
          {w}
        </p>
      ))}
      <p className="text-[11px] text-muted-foreground">
        Pick one or more. Documents are matched exactly on these groups. No groups = public documents only. Manage the
        list on the Security Groups tab.
      </p>
    </div>
  );
}
