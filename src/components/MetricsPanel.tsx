import { useMetrics } from "@/hooks/use-services";
import { StatusBadge } from "./StatusBadge";
import { Clock, TrendingUp, AlertCircle, ShieldCheck, ShieldX, Loader2, BarChart2, Calendar, Database } from "lucide-react";
import type { StatusResponse } from "@/lib/api";

type ServiceRow = StatusResponse["services"][number];

interface Props {
  serviceId: number;
  service: ServiceRow;
}

export function MetricsPanel({ serviceId, service }: Props) {
  const { data, isLoading } = useMetrics(serviceId);

  const status = service.classification
    ? (service.classification.toLowerCase() as "healthy" | "degraded" | "down")
    : null;

  if (isLoading || !data) {
    return (
      <div className="sre-card rounded-xl p-12 flex flex-col items-center justify-center text-muted-foreground gap-3.5 h-full min-h-[350px] animate-pulse">
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
        <span className="font-mono text-xs tracking-widest uppercase">FETCHING_ANALYTICS_METRICS...</span>
      </div>
    );
  }

  const m = data.metrics;
  const slaCompliant = m.sla_compliance_pct !== null && m.sla_compliance_pct >= 99;

  const metrics = [
    {
      label: "CLUSTER_UPTIME",
      value: m.uptime_pct !== null ? `${m.uptime_pct.toFixed(2)}%` : "N/A",
      icon: TrendingUp,
      textColor: m.uptime_pct && m.uptime_pct > 99.5 ? "text-success neon-glow-success" : "text-primary neon-glow-primary",
      dotColor: m.uptime_pct && m.uptime_pct > 99.5 ? "bg-success shadow-[0_0_8px_#10b981]" : "bg-primary shadow-[0_0_8px_#6366f1]"
    },
    {
      label: "AVG_RESPONSE_LATENCY",
      value: `${Math.round(m.avg_response_time_ms)}ms`,
      icon: Clock,
      textColor: "text-accent neon-glow-primary",
      dotColor: "bg-accent shadow-[0_0_8px_#3b82f6]"
    },
    {
      label: "DETECTED_FAILURES",
      value: m.total_failures,
      icon: AlertCircle,
      textColor: m.total_failures > 0 ? "text-destructive neon-glow-error" : "text-muted-foreground",
      dotColor: m.total_failures > 0 ? "bg-destructive shadow-[0_0_8px_#f43f5e]" : "bg-muted-foreground/35"
    },
    {
      label: "SLA_COMPLIANCE_STATE",
      value: slaCompliant ? "COMPLIANT" : "BREACHED",
      icon: slaCompliant ? ShieldCheck : ShieldX,
      textColor: slaCompliant ? "text-success neon-glow-success" : "text-destructive neon-glow-error",
      dotColor: slaCompliant ? "bg-success shadow-[0_0_8px_#10b981]" : "bg-destructive shadow-[0_0_8px_#f43f5e]"
    },
  ];

  return (
    <div className="space-y-5 animate-slide-up select-none">
      
      {/* HUD Header */}
      <div className="sre-card rounded-xl p-5 relative overflow-hidden">
        <span className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-primary/30" />
        <span className="absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 border-primary/30" />
        <span className="absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 border-primary/30" />
        <span className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-primary/30" />

        <div className="flex items-center justify-between pb-3 border-b border-border/40 mb-3">
          <div className="min-w-0 pr-4">
            <h2 className="text-md font-bold tracking-tight text-foreground">{service.name}</h2>
            <p className="text-[10px] text-muted-foreground font-mono truncate mt-0.5">{service.url}</p>
          </div>
          {status && <StatusBadge status={status} />}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[10px] text-muted-foreground">
          <div>
            SLA_LIMIT: <span className="font-bold text-foreground">{service.sla_threshold_ms}ms</span>
          </div>
          <div className="text-border/60">•</div>
          <div>
            WINDOW: <span className="font-bold text-foreground">{m.window_hours} HOURS</span>
          </div>
          <div className="text-border/60">•</div>
          <div>
            CHECKS: <span className="font-bold text-foreground">{m.total_checks} RECORDS</span>
          </div>
        </div>
      </div>

      {/* Primary metrics grid */}
      <div className="grid grid-cols-2 gap-4">
        {metrics.map((item) => (
          <div key={item.label} className="sre-card rounded-xl p-4 relative overflow-hidden group">
            <span className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-primary/10" />
            <span className="absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-primary/10" />
            
            <div className="flex items-center justify-between mb-3">
              <span className="text-[9px] text-muted-foreground font-mono uppercase tracking-widest font-semibold">
                {item.label}
              </span>
              <div className="flex items-center gap-1.5">
                <span className={`h-1.5 w-1.5 rounded-full ${item.dotColor}`} />
                <item.icon className={`w-3.5 h-3.5 ${item.textColor}`} />
              </div>
            </div>
            <p className="text-xl font-bold font-mono tracking-tight text-foreground">
              {String(item.value)}
            </p>
          </div>
        ))}
      </div>

      {/* SLA compliance bar progress */}
      <div className="sre-card rounded-xl p-5 relative overflow-hidden space-y-3.5">
        <span className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-primary/30" />
        <span className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-primary/30" />

        <div className="flex items-center justify-between border-b border-border/40 pb-2.5">
          <div className="flex items-center gap-2">
            <BarChart2 className="h-4 w-4 text-primary neon-glow-primary" />
            <h3 className="text-xs font-mono text-primary font-bold uppercase tracking-widest">
              SLA_COMPLIANCE_RATIO
            </h3>
          </div>
          <span className="text-[9px] font-mono text-muted-foreground tracking-wider uppercase font-semibold">
            SLO: &gt;= 99.00%
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between items-baseline font-mono text-xs">
            <span className="text-muted-foreground">AGR_COMPLIANCE</span>
            <span className={`text-md font-extrabold ${slaCompliant ? "text-success" : "text-destructive"}`}>
              {m.sla_compliance_pct !== null ? `${m.sla_compliance_pct.toFixed(2)}%` : "N/A"}
            </span>
          </div>
          {/* Progress rail */}
          <div className="h-2 rounded bg-background border border-border/60 overflow-hidden relative p-[1px]">
            <div
              className={`h-full rounded-sm transition-all duration-1000 ${
                slaCompliant
                  ? "bg-success shadow-[0_0_8px_#10b981]"
                  : "bg-destructive shadow-[0_0_8px_#f43f5e]"
              }`}
              style={{ width: `${m.sla_compliance_pct !== null ? Math.min(m.sla_compliance_pct, 100) : 0}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[10.5px] font-mono border-t border-border/20 pt-3 text-muted-foreground">
          {m.last_success && (
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-success shrink-0" />
              <span className="truncate">LAST_OK: <strong className="text-foreground">{new Date(m.last_success).toLocaleString()}</strong></span>
            </div>
          )}
          {m.last_failure && (
            <div className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
              <span className="truncate">LAST_FAIL: <strong className="text-foreground">{new Date(m.last_failure).toLocaleString()}</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Split breakdown row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Breakdown checks counts */}
        <div className="sre-card rounded-xl p-5 relative overflow-hidden">
          <span className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-primary/25" />
          
          <h3 className="text-xs font-mono text-muted-foreground uppercase tracking-widest font-semibold pb-2 border-b border-border/40 mb-3.5">
            SIGNAL_CHECK_BREAKDOWN
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center font-mono">
            <div className="bg-background/60 border border-border/40 rounded p-2.5">
              <p className="text-md font-bold text-success">{m.healthy_checks}</p>
              <p className="text-[9px] text-muted-foreground uppercase mt-0.5">Healthy</p>
            </div>
            <div className="bg-background/60 border border-border/40 rounded p-2.5">
              <p className="text-md font-bold text-warning">{m.degraded_checks}</p>
              <p className="text-[9px] text-muted-foreground uppercase mt-0.5">Degraded</p>
            </div>
            <div className="bg-background/60 border border-border/40 rounded p-2.5">
              <p className="text-md font-bold text-destructive">{m.down_checks}</p>
              <p className="text-[9px] text-muted-foreground uppercase mt-0.5">Down</p>
            </div>
          </div>
        </div>

        {/* Latency Bounds min/avg/max */}
        <div className="sre-card rounded-xl p-5 relative overflow-hidden">
          <span className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-primary/25" />
          
          <h3 className="text-xs font-mono text-muted-foreground uppercase tracking-widest font-semibold pb-2 border-b border-border/40 mb-3.5">
            RESPONSE_LATENCY_BOUNDS
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center font-mono">
            <div className="bg-background/60 border border-border/40 rounded p-2.5">
              <p className="text-md font-bold text-foreground">{Math.round(m.min_response_time_ms)}ms</p>
              <p className="text-[9px] text-muted-foreground uppercase mt-0.5">Min</p>
            </div>
            <div className="bg-background/60 border border-border/40 rounded p-2.5">
              <p className="text-md font-bold text-primary">{Math.round(m.avg_response_time_ms)}ms</p>
              <p className="text-[9px] text-muted-foreground uppercase mt-0.5">Avg</p>
            </div>
            <div className="bg-background/60 border border-border/40 rounded p-2.5">
              <p className="text-md font-bold text-foreground">{Math.round(m.max_response_time_ms)}ms</p>
              <p className="text-[9px] text-muted-foreground uppercase mt-0.5">Max</p>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
}
