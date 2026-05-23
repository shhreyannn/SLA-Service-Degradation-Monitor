import { Trash2, Cpu, HardDrive } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import type { StatusResponse } from "@/lib/api";

type ServiceRow = StatusResponse["services"][number];

interface Props {
  services: ServiceRow[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
}

export function ServiceTable({ services, selectedId, onSelect, onDelete }: Props) {
  return (
    <div className="sre-card rounded-xl overflow-hidden h-full flex flex-col relative">
      {/* Corner brackets */}
      <span className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-primary/30" />
      <span className="absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 border-primary/30" />
      <span className="absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 border-primary/30" />
      <span className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-primary/30" />

      {/* Panel Header */}
      <div className="px-5 py-4 border-b border-border/40 bg-muted/20 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-primary neon-glow-primary" />
          <h2 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            SERVICE_ROUTING_DIRECTORY
          </h2>
        </div>
        <span className="text-[9px] font-mono text-muted-foreground uppercase tracking-widest font-semibold">
          ACTIVE_MONITORS: {services.length.toString().padStart(2, "0")}
        </span>
      </div>

      {/* Services List scroll area */}
      <div className="divide-y divide-border/20 overflow-y-auto max-h-[450px] flex-grow">
        {services.map((svc, idx) => {
          const status = svc.classification
            ? (svc.classification.toLowerCase() as "healthy" | "degraded" | "down")
            : null;
          const isSelected = selectedId === svc.id;
          
          return (
            <div
              key={svc.id}
              onClick={() => onSelect(svc.id)}
              className={`w-full flex items-center justify-between px-5 py-4 transition-all duration-150 cursor-pointer select-none group/row ${
                isSelected
                  ? "bg-primary/[0.04] border-l-2 border-primary"
                  : "hover:bg-primary/[0.01] border-l-2 border-transparent"
              }`}
              style={{ animationDelay: `${idx * 40}ms` }}
            >
              <div className="flex-1 min-w-0 pr-4">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-mono text-primary/40 font-bold group-hover/row:text-primary transition-colors">
                    #{(idx + 1).toString().padStart(2, "0")}
                  </span>
                  <p className="font-semibold text-foreground text-sm truncate group-hover/row:text-primary transition-colors duration-150">
                    {svc.name}
                  </p>
                </div>
                <p className="text-[10.5px] text-muted-foreground font-mono truncate mt-1 pl-6">
                  {svc.url}
                </p>
              </div>

              <div className="flex items-center gap-3.5 shrink-0">
                {svc.response_time_ms != null && (
                  <span className="text-[10.5px] text-muted-foreground font-mono font-semibold hidden sm:block">
                    {Math.round(svc.response_time_ms)}ms
                  </span>
                )}
                
                {status && <StatusBadge status={status} />}
                
                <button
                  onClick={(e) => { e.stopPropagation(); onDelete(svc.id); }}
                  className="p-2 rounded bg-background border border-border/50 hover:border-destructive/30 hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-all duration-150 cursor-pointer"
                  aria-label={`Delete ${svc.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}

        {services.length === 0 && (
          <div className="px-5 py-20 text-center text-muted-foreground font-mono text-xs flex flex-col items-center justify-center gap-2.5">
            <Cpu className="h-6 w-6 text-muted-foreground/30 animate-pulse-glow" />
            <span>NO MONITORED SERVICE ENDPOINTS FOUND.</span>
            <span className="text-[10px] text-muted-foreground/75 italic">Add a new routing endpoint above to initiate health checks.</span>
          </div>
        )}
      </div>
    </div>
  );
}
