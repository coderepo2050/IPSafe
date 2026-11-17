import { Link } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { IconArrowLeft, IconSecurity } from "@/lib/icons";
import { RolesTab } from "./components/RolesTab";
import { UsersTab } from "./components/UsersTab";
import { SecurityGroupsTab } from "./components/SecurityGroupsTab";
import { useChatMode } from "@/hooks/useChatUser";

/**
 * Knowledge Assistant › Admin (CB admin only — the route guard and every
 * /api/chat-admin call check it). Spec: CHAT_V1_REQUIREMENTS.md §7.1.
 */
export default function ChatAdminPage() {
  const { data: chatMode } = useChatMode();

  // Basic Knowledge Assistant: no demo users, profiles or groups to manage.
  if (chatMode === "basic") {
    return (
      <div className="chat-shell-bg min-h-full p-6">
        <div className="glass-card mx-auto max-w-xl space-y-4 rounded-2xl p-6">
          <div className="flex items-center gap-3.5">
            <div className="glass-accent flex h-12 w-12 items-center justify-center rounded-2xl text-white">
              <IconSecurity className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Knowledge Assistant Admin</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            The Knowledge Assistant is running in basic mode: everyone signed in can chat with every active knowledge
            base, so there are no demo users, access profiles or security groups to manage. Set
            CHAT_ACCESS_MODE=secured on the server to turn them on.
          </p>
          <Button variant="outline" size="sm" className="rounded-full" asChild>
            <Link href="/chat-with-ck">
              <IconArrowLeft className="mr-1.5 h-4 w-4" />
              Back to chat
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-shell-bg min-h-full p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div className="flex items-center gap-3.5">
            <div className="glass-accent flex h-12 w-12 items-center justify-center rounded-2xl text-white">
              <IconSecurity className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Knowledge Assistant Admin</h1>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Application Access Profiles decide which knowledge bases a demo user can use; security groups decide
                which documents they see.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="rounded-full bg-card/60 backdrop-blur" asChild>
            <Link href="/chat-with-ck">
              <IconArrowLeft className="mr-1.5 h-4 w-4" />
              Back to chat
            </Link>
          </Button>
        </div>

        <Tabs defaultValue="roles">
          <TabsList className="glass-surface h-auto gap-1 rounded-full border p-1">
            <TabsTrigger
              value="roles"
              className="rounded-full px-4 py-1.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow"
            >
              Access Profiles
            </TabsTrigger>
            <TabsTrigger
              value="users"
              className="rounded-full px-4 py-1.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow"
            >
              Users
            </TabsTrigger>
            <TabsTrigger
              value="groups"
              className="rounded-full px-4 py-1.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow"
            >
              Security Groups
            </TabsTrigger>
          </TabsList>
          <TabsContent value="roles" className="pt-5">
            <RolesTab />
          </TabsContent>
          <TabsContent value="users" className="pt-5">
            <UsersTab />
          </TabsContent>
          <TabsContent value="groups" className="pt-5">
            <SecurityGroupsTab />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
