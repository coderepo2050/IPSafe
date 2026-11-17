import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ROLES, type Role } from "@/types/auth";
import { roleLabel } from "@/utils/roleUtils";

export function RoleSelect({
  value,
  onChange,
  disabled,
  id,
  className,
}: {
  value: Role | undefined;
  onChange: (role: Role) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v as Role)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        className={cn("h-11", className)}
        data-testid="select-role"
      >
        <SelectValue placeholder="Select a role" />
      </SelectTrigger>
      <SelectContent>
        {ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {roleLabel(role)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
