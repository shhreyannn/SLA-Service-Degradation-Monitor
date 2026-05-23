import { Activity, AlertTriangle, CheckCircle, XCircle } from "lucide-react";

interface Props {
  summary: {
    total: number;
    healthy: number;
    degraded: number;
    down: number;
  };
}

export function OverviewCards({ summary }: Props) {
  const cards = [
    {
      label: "TOTAL_MONITOR_NODES",
      value: summary.total,
      icon: Activity,
      textColor: "text-primary neon-glow-primary",
      cardStyle: "sre-card",
      dotStyle: "bg-primary shadow-[0_0_8px_#6366f1]"
    },
    {
      label: "HEALTHY_STATUS",
      value: summary.healthy,
      icon: CheckCircle,
      textColor: "text-success neon-glow-success",
      cardStyle: "sre-card",
      dotStyle: "bg-success shadow-[0_0_8px_#10b981]"
    },
    {
      label: "DEGRADED_STATUS",
      value: summary.degraded,
      icon: AlertTriangle,
      textColor: summary.degraded > 0 ? "text-warning neon-glow-warning" : "text-muted-foreground",
      cardStyle: "sre-card",
      dotStyle: summary.degraded > 0 ? "bg-warning shadow-[0_0_8px_#f59e0b]" : "bg-muted-foreground/30"
    },
    {
      label: "CRITICAL_OUTAGES",
      value: summary.down,
      icon: XCircle,
      textColor: summary.down > 0 ? "text-destructive neon-glow-error" : "text-muted-foreground",
      cardStyle: "sre-card",
      dotStyle: summary.down > 0 ? "bg-destructive shadow-[0_0_8px_#f43f5e]" : "bg-muted-foreground/30"
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((c, idx) => (
        <div
          key={c.label}
          className={`${c.cardStyle} rounded-xl p-5 relative overflow-hidden group select-none animate-slide-up`}
          style={{ animationDelay: `${idx * 40}ms` }}
        >
          {/* Micro Corner Highlights */}
          <span className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-primary/10 group-hover:border-primary/45 transition-colors" />
          <span className="absolute top-0 right-0 w-1.5 h-1.5 border-t border-r border-primary/10 group-hover:border-primary/45 transition-colors" />
          <span className="absolute bottom-0 left-0 w-1.5 h-1.5 border-b border-l border-primary/10 group-hover:border-primary/45 transition-colors" />
          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-primary/10 group-hover:border-primary/45 transition-colors" />

          {/* Header section */}
          <div className="flex items-center justify-between mb-3.5">
            <span className="text-[9px] text-muted-foreground font-mono uppercase tracking-widest font-semibold">
              {c.label}
            </span>
            <div className="flex items-center gap-2">
              <span className={`h-1.5 w-1.5 rounded-full ${c.dotStyle}`} />
              <c.icon className={`w-4 h-4 ${c.textColor} transition-transform group-hover:scale-110 duration-200`} />
            </div>
          </div>

          {/* Numeric metrics */}
          <p className="text-2xl font-bold font-mono tracking-tight text-foreground group-hover:text-primary transition-colors duration-200">
            {c.value.toString().padStart(2, "0")}
          </p>

          {/* Decorative bottom line meter */}
          <div className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-border/20 group-hover:bg-primary/20 transition-colors" />
        </div>
      ))}
    </div>
  );
}
