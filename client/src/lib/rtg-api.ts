import { API_CONFIG, buildApiUrl } from "@/config/api";

export interface RTGApp {
  app_id: string;
  name: string;
  mode: string;
  max_file_size_mb?: number;
  ttl_seconds?: number;
  chunking_strategy?: string;
  chunking_params?: Record<string, any>;
}

export interface RegisterAppRequest {
  app_id: string;
  name: string;
  mode: string;
  max_file_size_mb?: number;
  ttl_seconds?: number;
  chunking_strategy?: string;
  chunking_params?: Record<string, any>;
}

export interface CreateSessionRequest {
  app_id: string;
  file: File;
}

export interface SessionQARequest {
  session_id: string;
  question: string;
}

export interface DestroySessionRequest {
  session_id: string;
}

export interface TraceFile {
  filename: string;
  size_bytes?: number;
  page_count?: number;
  parse_time_ms?: number;
  chunk_count?: number;
  embedding_time_ms?: number;
  indexing_time_ms?: number;
}

export interface Trace {
  session_id: string;
  app_id?: string;
  start_time?: number;
  files?: TraceFile[];
  [key: string]: any;
}

export const rtgApi = {
  listApps: async (): Promise<RTGApp[]> => {
    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RTG.LIST_APPS);
    console.log("🔍 [Query] Fetching RTG apps from:", url);
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch apps: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Query] Apps fetched:", data);
    return data;
  },

  registerApp: async (appData: RegisterAppRequest): Promise<any> => {
    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RTG.REGISTER_APP);
    
    // Build payload with correct field names matching API schema
    const payload: any = {
      app_id: appData.app_id,
      name: appData.name,
      mode: appData.mode,
    };
    
    // Add optional fields only if they have values
    if (appData.max_file_size_mb !== undefined && appData.max_file_size_mb !== null) {
      payload.max_file_size_mb = appData.max_file_size_mb;
    }
    if (appData.ttl_seconds !== undefined && appData.ttl_seconds !== null) {
      payload.ttl_seconds = appData.ttl_seconds;
    }
    if (appData.chunking_strategy) {
      payload.chunking_strategy = appData.chunking_strategy;
    }
    if (appData.chunking_params) {
      payload.chunking_params = appData.chunking_params;
    } else {
      // Default empty object for chunking_params
      payload.chunking_params = {};
    }
    
    console.log("📝 [Command] Registering app with payload:", JSON.stringify(payload, null, 2));
    console.log("📝 [Command] URL:", url);
    
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      let errorDetail = `${response.status} ${response.statusText}`;
      try {
        const errorBody = await response.json();
        console.error("❌ [Command] Error response:", errorBody);
        errorDetail = errorBody.detail || errorBody.message || JSON.stringify(errorBody);
      } catch (e) {
        const errorText = await response.text();
        console.error("❌ [Command] Error text:", errorText);
        if (errorText) errorDetail = errorText;
      }
      throw new Error(`Failed to register app: ${errorDetail}`);
    }

    const data = await response.json();
    console.log("✅ [Command] App registered:", data);
    return data;
  },

  deleteApp: async (appId: string): Promise<any> => {
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RTG.DELETE_APP}/${appId}`);
    console.log("🗑️ [Command] Deleting app:", appId);
    
    const response = await fetch(url, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to delete app: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Command] App deleted:", data);
    return data;
  },

  createSession: async (appId: string, files: File[]): Promise<any> => {
    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RTG.CREATE_SESSION);
    console.log("📝 [Command] Creating session for app:", appId);
    console.log("📁 [Command] File details:", files.map(f => ({ name: f.name, size: f.size, type: f.type })));
    
    const formData = new FormData();
    formData.append("app_id", appId);
    files.forEach((file) => formData.append("files", file));

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "X-App-ID": appId,
        Accept: "application/json",
      },
      body: formData,
      credentials: 'include',
    });

    console.log("📝 [Command] Response status:", response.status, response.statusText);
    console.log("📝 [Command] Response headers:", response.headers.get('content-type'));

    if (!response.ok) {
      let errorDetail = `${response.status} ${response.statusText}`;
      try {
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          const errorBody = await response.json();
          console.error("❌ [Command] Error response:", errorBody);
          errorDetail = errorBody.detail || errorBody.message || JSON.stringify(errorBody);
        } else {
          const errorText = await response.text();
          console.error("❌ [Command] Error text:", errorText);
          if (errorText) errorDetail = errorText;
        }
      } catch (e) {
        console.error("❌ [Command] Error parsing response:", e);
      }
      if (response.status === 500) {
        throw new Error("File content is not valid. Please select a different file.");
      }
      throw new Error(`Failed to create session: ${errorDetail}`);
    }

    const data = await response.json();
    console.log("✅ [Command] Session created:", data);
    return data;
  },

  sessionQA: async (sessionId: string, question: string, appId: string): Promise<any> => {
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RTG.SESSION_QA}/${sessionId}/qa`);
    console.log("❓ [Command] Asking question for session:", sessionId);
    console.log("❓ [Command] Question:", question);

    const payload = {
      query: question,
      top_k: 5,
      rerank: false,
    };

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-App-ID": appId,
        "X-Session-Id": sessionId,
        Accept: "application/json",
      },
      credentials: "include",
      body: JSON.stringify(payload),
    });

    console.log("❓ [Command] Response status:", response.status, response.statusText);
    console.log("❓ [Command] Response headers:", response.headers.get('content-type'));

    if (!response.ok) {
      let errorDetail = `${response.status} ${response.statusText}`;
      try {
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          const errorBody = await response.json();
          console.error("❌ [Command] Error response:", errorBody);
          errorDetail = errorBody.detail || errorBody.message || JSON.stringify(errorBody);
        } else {
          const errorText = await response.text();
          console.error("❌ [Command] Error text:", errorText);
          if (errorText) errorDetail = errorText;
        }
      } catch (e) {
        console.error("❌ [Command] Error parsing response:", e);
      }
      throw new Error(`Failed to ask question: ${errorDetail}`);
    }

    const data = await response.json();
    console.log("✅ [Command] Answer received:", data);
    return data;
  },

  destroySession: async (sessionId: string): Promise<any> => {
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RTG.DESTROY_SESSION}/${sessionId}/destroy`);
    console.log("🗑️ [Command] Destroying session:", sessionId);
    
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to destroy session: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Command] Session destroyed:", data);
    return data;
  },

  getMetrics: async (): Promise<any> => {
    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RTG.GET_METRICS);
    console.log("🔍 [Query] Fetching metrics from:", url);
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch metrics: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Query] Metrics fetched:", data);
    return data;
  },

  getTraces: async (enabled: boolean = true): Promise<Trace[]> => {
    const enabledParam = enabled ? "true" : "false";
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RTG.GET_TRACES}?enabled=${enabledParam}`);
    console.log("🔍 [Query] Fetching traces from:", url);
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch traces: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Query] Traces fetched:", data);
    // some APIs return { enabled, traces: [...] }
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.traces)) return data.traces;
    return [];
  },

  getSessionTrace: async (sessionId: string): Promise<any> => {
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RTG.GET_SESSION_TRACE}/${sessionId}`);
    console.log("🔍 [Query] Fetching session trace:", sessionId);
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch session trace: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Query] Session trace fetched:", data);
    return data;
  },

  getSessionChunks: async (appId: string, sessionId?: string): Promise<any> => {
    const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : "";
    const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RTG.GET_SESSION_CHUNKS}/${appId}/chunks${query}`);
    console.log("🔍 [Query] Fetching session chunks:", { appId, sessionId, url });
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-App-ID": appId,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch session chunks: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Query] Session chunks fetched:", data);
    return data;
  },

  getAdminDashboard: async (): Promise<any> => {
    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RTG.ADMIN_DASHBOARD);
    console.log("🔍 [Query] Fetching admin dashboard from:", url);
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch admin dashboard: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log("✅ [Query] Admin dashboard fetched:", data);
    return data;
  },
};
