import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface UnsavedChangesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDiscard: () => void;
  onSave?: () => void;
  changes?: string[];
  isSaving?: boolean;
  isUpdating?: boolean;
  isEditMode?: boolean;
}

export function UnsavedChangesDialog({
  open,
  onOpenChange,
  onDiscard,
  onSave,
  changes = [],
  isSaving = false,
  isUpdating = false,
  isEditMode = false,
}: UnsavedChangesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Unsaved Changes</DialogTitle>
          <DialogDescription>
            You have unsaved changes to the profile. What would you like to do?
          </DialogDescription>
        </DialogHeader>
        
        {changes.length > 0 && (
          <div className="px-6 py-5">
            <p className="text-sm font-medium text-muted-foreground mb-3">
              Changes detected in:
            </p>
            <ul className="space-y-2">
              {changes.map((change, index) => (
                <li key={index} className="flex items-center space-x-3 text-sm">
                  <span className="w-2 h-2 bg-orange-500 rounded-full flex-shrink-0"></span>
                  <span className="text-foreground">{change}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onDiscard}
          >
            Discard Changes
          </Button>
          {onSave && (
            <Button
              onClick={onSave}
              disabled={isSaving || isUpdating}
            >
              {isSaving || isUpdating ? "Saving..." : isEditMode ? "Update Profile" : "Save Profile"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
  itemName?: string;
  itemLabel?: string;
  buttonLabel?: string;
  isDeleting?: boolean;
}

export function DeleteConfirmationDialog({
  open,
  onOpenChange,
  onConfirm,
  title = "Delete Profile",
  description = "Are you sure you want to delete this profile? This action cannot be undone.",
  itemName,
  itemLabel = "Profile to be deleted:",
  buttonLabel = "Delete Profile",
  isDeleting = false,
}: DeleteConfirmationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description}
          </DialogDescription>
        </DialogHeader>
        
        {itemName && (
          <div className="px-6 py-5">
            <div className="rounded-lg bg-destructive/10 border-2 border-destructive/30 p-4">
              <p className="text-sm font-semibold text-destructive mb-1">
                {itemLabel}
              </p>
              <p className="text-base font-bold text-destructive/90">
                {itemName}
              </p>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting..." : buttonLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
