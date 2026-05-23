import { useState, useEffect } from "react";
import { Radio, WifiOff, Clock, Server, Layers, Cpu } from "lucide-react";
import { useStatus, useAddService, useDeleteService } from "@/hooks/use-services";
import { OverviewCards } from "@/components/OverviewCards";
import { ServiceTable } from "@/components/ServiceTable";
import { MetricsPanel } from "@/components/MetricsPanel";
import { AddServiceDialog } from "@/components/AddServiceDialog";

const Index = () => {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { data: status, isLoading, isError } = useStatus();
  const addService = useAddService();
  const deleteSvc = useDeleteService();
  const [timeStr, setTimeStr] = useState("");

  const services = status?.services ?? [];
  const selectedService = services.find((s) => s.id === selectedId) ?? null;

  useEffect(() => {
    const updateTime = () => {
      const d = new Date();
      setTimeStr(d.toISOString().replace("T", " ").substring(0, 19) + " UTC");
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleDelete = (id: number) => {
    deleteSvc.mutate(id);
    if (selectedId === id) setSelectedId(null);
  };

  const handleAdd = (name: string, url: string, threshold: number) => {
    addService.mutate({ name, url, slaThresholdMs: threshold });
  };

  const getSystemHealthBadge = (sysStatus: string) => {
    const statusLower = sysStatus.toLowerCase();
    if (statusLower.includes("healthy") || statusLower.includes("ok")) {
      return { text: "SYSTEM_NOMINAL", dot: "status-dot-healthy" };
    }
    if (statusLower.includes("degraded")) {
      return { text: "STATE_DEGRADED", dot: "status-dot-degraded" };
    }
    return { text: "OUTAGE_CRITICAL", dot: "status-dot-down" };
  };

  const healthBadge = status ? getSystemHealthBadge(status.overall_status) : null;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans select-none relative pb-12 tech-grid">
      {/* Decorative top indicator rail */}
      <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent" />

      {/* Corporate Dashboard Header */}
      <header className="border-b border-border/60 bg-card/45 backdrop-blur-md px-6 py-4 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          <div className="flex items-center gap-4">
            <div className="h-10 w-10 rounded-lg border border-primary/20 bg-primary/5 flex items-center justify-center relative overflow-hidden group">
              <div className="absolute inset-0 bg-primary/5 opacity-0 group-hover:opacity-100 transition-opacity" />
              <Radio className="h-5 w-5 text-primary neon-glow-primary animate-pulse" />
              <span className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-primary/40" />
              <span className="absolute top-0 right-0 w-1.5 h-1.5 border-t border-r border-primary/40" />
              <span className="absolute bottom-0 left-0 w-1.5 h-1.5 border-b border-l border-primary/40" />
              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-primary/40" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-md font-extrabold font-mono tracking-wider text-glow-primary text-primary">
                  SRE_RELIABILITY_CONSOLE
                </h1>
                <span className="text-[9px] font-mono bg-primary/10 border border-primary/20 text-primary px-1.5 py-0.5 rounded uppercase tracking-widest font-semibold">
                  PRO_MODE
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground font-mono uppercase tracking-widest mt-0.5">
                Enterprise service latency & SLA compliance matrix
              </p>
            </div>
          </div>

          {/* SRE Stats & Utilities */}
          <div className="flex flex-wrap items-center gap-4 md:gap-6 font-mono text-[10px] text-muted-foreground">
            {/* Clock */}
            <div className="flex items-center gap-2 border-r border-border/40 pr-4">
              <Clock className="h-3 w-3 text-primary" />
              <span className="text-foreground tracking-widest font-medium min-w-[130px]">{timeStr}</span>
            </div>

            {/* Storage state */}
            <div className="flex items-center gap-2 border-r border-border/40 pr-4">
              <Server className="h-3 w-3 text-primary" />
              <span className="text-foreground">DATABASE_ENGINE:</span>
              <span className="text-primary font-bold">SQLITE_WAL_ACTIVE</span>
            </div>

            {/* Health signal */}
            {healthBadge && (
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 ${healthBadge.dot}`} />
                <span className="text-foreground font-extrabold tracking-widest uppercase text-[9.5px]">
                  {healthBadge.text}
                </span>
              </div>
            )}
          </div>

          <div className="shrink-0">
            <AddServiceDialog onAdd={handleAdd} />
          </div>

        </div>
      </header>

      {/* Main Command deck container */}
      <main className="max-w-7xl mx-auto px-6 py-6 space-y-6 w-full flex-grow">
        
        {/* Offline Warning Banner */}
        {isError && (
          <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 flex items-start gap-3.5 text-sm text-destructive animate-pulse-glow">
            <WifiOff className="w-5 h-5 shrink-0 mt-0.5 neon-glow-error" />
            <div>
              <p className="font-mono font-bold tracking-wider uppercase text-xs">CRITICAL: BACKEND_CONNECTION_FAILURE</p>
              <p className="text-[11px] font-mono text-muted-foreground mt-1 leading-relaxed">
                Unable to locate FastAPI serving node. Verify local server instance is online and <code className="bg-destructive/10 border border-destructive/20 text-destructive px-1.5 py-0.5 rounded font-mono text-[10px]">VITE_API_BASE_URL</code> environment matches local serving port.
              </p>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="flex flex-col items-center justify-center py-24 text-muted-foreground font-mono text-xs gap-3">
            <Layers className="h-6 w-6 text-primary animate-spin" />
            <span className="tracking-widest uppercase">SYNCHRONIZING_METRIC_FEEDS...</span>
          </div>
        )}

        {status && (
          <div className="space-y-6 animate-slide-up">
            
            {/* SRE Overview telemetry nodes */}
            <OverviewCards summary={status.summary} />

            {/* Grid system for services list and metrics panels */}
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              
              <div className="lg:col-span-5 flex flex-col">
                <ServiceTable
                  services={services}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onDelete={handleDelete}
                />
              </div>

              <div className="lg:col-span-7 flex flex-col">
                {selectedService ? (
                  <MetricsPanel serviceId={selectedService.id} service={selectedService} />
                ) : (
                  <div className="sre-card rounded-xl p-12 text-center text-muted-foreground font-mono text-xs flex flex-col items-center justify-center gap-3.5 h-full min-h-[350px]">
                    <Cpu className="h-8 w-8 text-muted-foreground/30 animate-pulse-glow" />
                    <div>
                      <span className="tracking-widest font-extrabold text-foreground uppercase block">
                        NO_ACTIVE_MONITOR_NODE
                      </span>
                      <p className="text-[10px] text-muted-foreground leading-relaxed mt-1.5 max-w-[280px]">
                        Select an active service node from the routing directory to display live latency traces and SLA thresholds.
                      </p>
                    </div>
                  </div>
                )}
              </div>

            </div>

          </div>
        )}
      </main>
    </div>
  );
};

export default Index;
