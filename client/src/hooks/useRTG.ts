import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { rtgApi, RegisterAppRequest, RTGApp } from "@/lib/rtg-api";
import { useToast } from "@/hooks/use-toast";

export const RTG_QUERY_KEYS = {
  APPS: ["rtg", "apps"] as const,
  TRACES: (enabled: boolean) => ["rtg", "traces", enabled] as const,
  METRICS: ["rtg", "metrics"] as const,
  SESSION_TRACE: (sessionId: string) => ["rtg", "session-trace", sessionId] as const,
  SESSION_CHUNKS: (appId: string, sessionId?: string) => ["rtg", "session-chunks", appId, sessionId] as const,
  ADMIN_DASHBOARD: ["rtg", "admin-dashboard"] as const,
};

export function useRTGApps() {
  return useQuery({
    queryKey: RTG_QUERY_KEYS.APPS,
    queryFn: rtgApi.listApps,
    staleTime: 30000, // CQRS: Cache for 30 seconds
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

export function useRegisterApp() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (appData: RegisterAppRequest) => rtgApi.registerApp(appData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: RTG_QUERY_KEYS.APPS });
      toast({
        title: "Success",
        description: "Application registered successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to register application",
        variant: "destructive",
      });
    },
  });
}

export function useDeleteApp() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: (appId: string) => rtgApi.deleteApp(appId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: RTG_QUERY_KEYS.APPS });
      toast({
        title: "Success",
        description: "Application deleted successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete application",
        variant: "destructive",
      });
    },
  });
}

export function useCreateSession() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ appId, files }: { appId: string; files: File[] }) =>
      rtgApi.createSession(appId, files),
    onSuccess: (data) => {
      toast({
        title: "Success",
        description: `Session created: ${data.session_id || "Session ID"}`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create session",
        variant: "destructive",
      });
    },
  });
}

export function useSessionQA() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ sessionId, question, appId }: { sessionId: string; question: string; appId: string }) =>
      rtgApi.sessionQA(sessionId, question, appId),
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to ask question",
        variant: "destructive",
      });
    },
  });
}

export function useDestroySession() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: (sessionId: string) => rtgApi.destroySession(sessionId),
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Session destroyed successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to destroy session",
        variant: "destructive",
      });
    },
  });
}

export function useRTGMetrics() {
  return useQuery({
    queryKey: RTG_QUERY_KEYS.METRICS,
    queryFn: rtgApi.getMetrics,
    staleTime: 60000, // CQRS: Cache for 60 seconds
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

export function useRTGTraces(enabled: boolean = true) {
  return useQuery({
    queryKey: RTG_QUERY_KEYS.TRACES(enabled),
    queryFn: () => rtgApi.getTraces(enabled),
    enabled,
    refetchInterval: 10000, // CQRS: slow-ish poll to reduce noise
    staleTime: 5000,
    retry: 2,
    refetchOnWindowFocus: false,
  });
}

export function useSessionTrace(sessionId: string, enabled: boolean = true) {
  return useQuery({
    queryKey: RTG_QUERY_KEYS.SESSION_TRACE(sessionId),
    queryFn: () => rtgApi.getSessionTrace(sessionId),
    enabled: enabled && !!sessionId,
    staleTime: 30000, // CQRS: Cache for 30 seconds
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

export function useSessionChunks(appId: string, sessionId?: string, enabled: boolean = true) {
  return useQuery({
    queryKey: RTG_QUERY_KEYS.SESSION_CHUNKS(appId, sessionId),
    queryFn: () => rtgApi.getSessionChunks(appId, sessionId),
    enabled: enabled && !!appId,
    staleTime: 30000, // CQRS: Cache for 30 seconds
    retry: 3,
    refetchOnWindowFocus: false,
  });
}

export function useAdminDashboard() {
  return useQuery({
    queryKey: RTG_QUERY_KEYS.ADMIN_DASHBOARD,
    queryFn: rtgApi.getAdminDashboard,
    staleTime: 30000, // CQRS: Cache for 30 seconds
    retry: 3,
    refetchOnWindowFocus: false,
  });
}
