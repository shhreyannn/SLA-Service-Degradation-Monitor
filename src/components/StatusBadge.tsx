import { type ServiceStatus } from "@/lib/mock-data";

const config: Record<ServiceStatus, { label: string; dotClass: string; textClass: string; bgClass: string }> = {
  healthy: { label: "Healthy", dotClass: "status-dot-healthy", textClass: "status-healthy", bgClass: "bg-success/10 border-success/20" },
  degraded: { label: "Degraded", dotClass: "status-dot-degraded", textClass: "status-degraded", bgClass: "bg-warning/10 border-warning/20" },
  down: { label: "Down", dotClass: "status-dot-down", textClass: "status-down", bgClass: "bg-destructive/10 border-destructive/20" },
};

export function StatusBadge({ status }: { status: ServiceStatus }) {
  const c = config[status];
  return (
    <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-mono font-semibold uppercase tracking-wider ${c.bgClass} ${c.textClass}`}>
      <span className={c.dotClass} />
      {c.label}
    </span>
  );
}
