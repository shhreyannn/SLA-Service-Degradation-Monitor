export type ServiceStatus = "healthy" | "degraded" | "down";

export interface Service {
  id: string;
  name: string;
  url: string;
  slaThresholdMs: number;
  status: ServiceStatus;
  uptimePercent: number;
  avgResponseTime: number;
  lastChecked: string;
  lastFailure: string | null;
  slaCompliant: boolean;
  totalChecks: number;
  totalFailures: number;
}

export interface CheckLog {
  id: string;
  serviceId: string;
  timestamp: string;
  statusCode: number | null;
  responseTime: number;
  success: boolean;
  classification: ServiceStatus;
}

export interface LatencyPoint {
  time: string;
  latency: number;
  threshold: number;
}

const now = Date.now();
const minute = 60_000;

export const MOCK_SERVICES: Service[] = [
  {
    id: "svc-001",
    name: "Auth Gateway",
    url: "https://api.example.com/auth/health",
    slaThresholdMs: 200,
    status: "healthy",
    uptimePercent: 99.97,
    avgResponseTime: 45,
    lastChecked: new Date(now - minute).toISOString(),
    lastFailure: new Date(now - 86400000 * 3).toISOString(),
    slaCompliant: true,
    totalChecks: 8640,
    totalFailures: 3,
  },
  {
    id: "svc-002",
    name: "Payment Service",
    url: "https://api.example.com/payments/health",
    slaThresholdMs: 300,
    status: "degraded",
    uptimePercent: 99.82,
    avgResponseTime: 347,
    lastChecked: new Date(now - minute).toISOString(),
    lastFailure: new Date(now - 3600000).toISOString(),
    slaCompliant: false,
    totalChecks: 8640,
    totalFailures: 16,
  },
  {
    id: "svc-003",
    name: "User Profile API",
    url: "https://api.example.com/users/health",
    slaThresholdMs: 150,
    status: "healthy",
    uptimePercent: 100,
    avgResponseTime: 32,
    lastChecked: new Date(now - minute).toISOString(),
    lastFailure: null,
    slaCompliant: true,
    totalChecks: 8640,
    totalFailures: 0,
  },
  {
    id: "svc-004",
    name: "Notification Worker",
    url: "https://api.example.com/notify/health",
    slaThresholdMs: 500,
    status: "down",
    uptimePercent: 94.21,
    avgResponseTime: 0,
    lastChecked: new Date(now - minute).toISOString(),
    lastFailure: new Date(now - minute * 2).toISOString(),
    slaCompliant: false,
    totalChecks: 8640,
    totalFailures: 500,
  },
  {
    id: "svc-005",
    name: "CDN Edge",
    url: "https://cdn.example.com/health",
    slaThresholdMs: 100,
    status: "healthy",
    uptimePercent: 99.99,
    avgResponseTime: 12,
    lastChecked: new Date(now - minute).toISOString(),
    lastFailure: new Date(now - 86400000 * 14).toISOString(),
    slaCompliant: true,
    totalChecks: 8640,
    totalFailures: 1,
  },
];

export function generateLatencyData(service: Service): LatencyPoint[] {
  const points: LatencyPoint[] = [];
  for (let i = 29; i >= 0; i--) {
    const base = service.status === "down" ? 0 : service.avgResponseTime;
    const jitter = service.status === "degraded" 
      ? (Math.random() - 0.3) * service.slaThresholdMs * 0.8
      : (Math.random() - 0.5) * base * 0.6;
    points.push({
      time: `${i}m ago`,
      latency: Math.max(0, Math.round(base + jitter)),
      threshold: service.slaThresholdMs,
    });
  }
  return points;
}

export function generateLogs(service: Service): CheckLog[] {
  const logs: CheckLog[] = [];
  for (let i = 0; i < 20; i++) {
    const isFailure = service.status === "down" ? i < 5 : Math.random() < 0.03;
    const isDegraded = !isFailure && service.status === "degraded" ? Math.random() < 0.6 : Math.random() < 0.05;
    const responseTime = isFailure ? 0 : isDegraded 
      ? service.slaThresholdMs + Math.round(Math.random() * 200) 
      : Math.round(service.avgResponseTime + (Math.random() - 0.5) * 40);
    
    logs.push({
      id: `log-${service.id}-${i}`,
      serviceId: service.id,
      timestamp: new Date(now - i * minute * 2).toISOString(),
      statusCode: isFailure ? null : isDegraded ? 200 : 200,
      responseTime,
      success: !isFailure,
      classification: isFailure ? "down" : isDegraded ? "degraded" : "healthy",
    });
  }
  return logs;
}
