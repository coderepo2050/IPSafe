import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { IconLock } from "@/lib/icons";

export default function PermissionDenied() {
  const [, setLocation] = useLocation();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card variant="elevated" className="w-full max-w-md text-center">
        <CardContent className="space-y-6 p-8">
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
              <IconLock className="h-8 w-8 text-destructive" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-foreground">
              Permission Denied
            </h1>
            <p className="text-sm text-muted-foreground">
              You do not have permission to access this feature.
            </p>
          </div>
          <Button
            variant="brand"
            className="w-full"
            onClick={() => setLocation("/")}
            data-testid="button-back-to-dashboard"
          >
            Back to Dashboard
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
