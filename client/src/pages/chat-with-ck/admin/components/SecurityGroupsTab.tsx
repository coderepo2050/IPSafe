import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/hooks/use-toast";
import { IconAdd, IconDelete, IconWarning } from "@/lib/icons";
import { checkPrincipal } from "@shared/principals";
import { useAddSecurityGroup, useRemoveSecurityGroup, useSecurityGroups } from "@/hooks/useChatAdmin";

/**
 * The list demo users' security groups are picked from. The backend has no
 * endpoint listing principals yet (§15), so the Chat Admin keeps it here —
 * copy the groups the source system sends with each document.
 */
export function SecurityGroupsTab() {
  const { toast } = useToast();
  const groupsQuery = useSecurityGroups();
  const addGroup = useAddSecurityGroup();
  const removeGroup = useRemoveSecurityGroup();
  const [principal, setPrincipal] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  const check = principal.trim() ? checkPrincipal(principal) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!check) return setError("Enter a group, for example claims:group:finance");
    if (!check.valid) return setError(check.error ?? "That group is not in a valid format");
    addGroup.mutate(
      { principal: principal.trim(), label: label.trim() || undefined },
      {
        onSuccess: () => {
          toast({ title: `${principal.trim()} added` });
          setPrincipal("");
          setLabel("");
        },
        onError: (err) => setError(err.message),
      },
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Security groups are matched against each document's allowed groups. Add the groups your source system sends
        (e.g. <span className="font-mono">claims:group:finance</span>); they then appear as a pick list when you create
        or edit a user.
      </p>

      <form onSubmit={submit} className="glass-card grid gap-3 rounded-2xl p-4 sm:grid-cols-[2fr_2fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="sg-principal">Group (principal)</Label>
          <Input
            id="sg-principal"
            value={principal}
            onChange={(e) => {
              setPrincipal(e.target.value);
              setError(null);
            }}
            placeholder="namespace:group:name"
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sg-label">Description (optional)</Label>
          <Input id="sg-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Finance team" />
        </div>
        {/* Stays enabled so it never looks broken; submit explains what's missing. */}
        <Button type="submit" disabled={addGroup.isPending}>
          <IconAdd className="mr-1.5 h-4 w-4" />
          Add group
        </Button>
        {(error || check?.warning) && (
          <p className={`flex items-start gap-1 text-xs sm:col-span-3 ${error ? "text-destructive" : "text-amber-600"}`}>
            {!error && <IconWarning className="mt-0.5 h-3 w-3 shrink-0" />}
            {error ?? check?.warning}
          </p>
        )}
      </form>

      {groupsQuery.isLoading ? (
        <div className="flex justify-center py-10">
          <LoadingSpinner />
        </div>
      ) : groupsQuery.error ? (
        <p className="text-sm text-destructive">{groupsQuery.error.message}</p>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Group</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-center">Users</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupsQuery.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                    No groups yet. Add the first one above.
                  </TableCell>
                </TableRow>
              )}
              {groupsQuery.data?.map((g) => (
                <TableRow key={g.principal}>
                  <TableCell className="font-mono text-xs">
                    {g.principal}
                    {!g.inCatalog && (
                      <Badge variant="outline" className="ml-2 text-[10px]" title="Held by a user but not in this list">
                        not in list
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{g.label ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="text-center">{g.userCount}</TableCell>
                  <TableCell className="text-right">
                    {!g.inCatalog ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => addGroup.mutate({ principal: g.principal })}
                        disabled={addGroup.isPending}
                      >
                        <IconAdd className="mr-1 h-3.5 w-3.5" />
                        Add to list
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={removeGroup.isPending || g.userCount > 0}
                        title={g.userCount > 0 ? "Remove it from its users first" : "Remove from the list"}
                        onClick={() =>
                          removeGroup.mutate(g.principal, {
                            onError: (err) =>
                              toast({ title: "Could not remove", description: err.message, variant: "destructive" }),
                          })
                        }
                      >
                        <IconDelete className="mr-1 h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
