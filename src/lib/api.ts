/**
 * api.ts — FastAPI Client
 * =======================
 * Typed HTTP client for the SRE Monitor FastAPI backend.
 * 
 * Configure the base URL via the API_BASE_URL environment variable
 * or default to localhost:8000 for local development.
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL || "https://sla-service-degradation-monitor.onrender.com";

// ── Backend response types (matching FastAPI schemas) ──────────────────────

export interface BackendService {
  id: number;
  name: string;
  url: string;
  sla_threshold_ms: number;
  created_at: string;
  enabled: number;
}

export interface BackendCheckLog {
  id: number;
  service_id: number;
  timestamp: string;
  status_code: number | null;
  response_time_ms: number;
  success: number; // 0 or 1
  classification: "HEALTHY" | "DEGRADED" | "DOWN";
  error_message: string | null;
}

export interface BackendMetrics {
  window_hours: number;
  total_checks: number;
  uptime_pct: number | null;
  sla_compliance_pct: number | null;
  avg_response_time_ms: number;
  min_response_time_ms: number;
  max_response_time_ms: number;
  total_failures: number;
  healthy_checks: number;
  degraded_checks: number;
  down_checks: number;
  last_success: string | null;
  last_failure: string | null;
}

export interface StatusResponse {
  overall_status: "OPERATIONAL" | "DEGRADED" | "INCIDENT" | "NO_SERVICES";
  summary: {
    total: number;
    healthy: number;
    degraded: number;
    down: number;
  };
  services: Array<BackendService & {
    timestamp: string | null;
    status_code: number | null;
    response_time_ms: number | null;
    classification: "HEALTHY" | "DEGRADED" | "DOWN" | null;
    error_message: string | null;
  }>;
  timestamp: string;
}

export interface MetricsResponse {
  service: BackendService;
  metrics: BackendMetrics;
  window_hours: number;
}

// ── Helper ────────────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API ${res.status}: ${body}`);
  }
  return res.json();
}

// ── API Functions ─────────────────────────────────────────────────────────────

export async function fetchServices(): Promise<BackendService[]> {
  const data = await apiFetch<{ services: BackendService[] }>("/services");
  return data.services;
}

export async function fetchStatus(): Promise<StatusResponse> {
  return apiFetch<StatusResponse>("/status");
}

export async function fetchMetrics(serviceId: number, windowHours = 24): Promise<MetricsResponse> {
  return apiFetch<MetricsResponse>(`/metrics/${serviceId}?window_hours=${windowHours}`);
}

export async function createService(name: string, url: string, slaThresholdMs: number): Promise<BackendService> {
  return apiFetch<BackendService>("/services", {
    method: "POST",
    body: JSON.stringify({ name, url, sla_threshold_ms: slaThresholdMs }),
  });
}

export async function deleteService(serviceId: number): Promise<void> {
  await apiFetch(`/services/${serviceId}`, { method: "DELETE" });
}

export async function fetchHealth(): Promise<{ status: string; timestamp: string }> {
  return apiFetch("/health");
}
