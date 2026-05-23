import { useState } from "react";
import { Plus, X, Layers } from "lucide-react";

interface Props {
  onAdd: (name: string, url: string, threshold: number) => void;
}

export function AddServiceDialog({ onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [threshold, setThreshold] = useState("200");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    onAdd(name.trim(), url.trim(), parseInt(threshold) || 200);
    setName(""); setUrl(""); setThreshold("200");
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-mono font-bold tracking-widest hover:bg-primary/95 transition-all border border-primary/20 shadow-[0_0_12px_rgba(99,102,241,0.2)] cursor-pointer"
      >
        <Plus className="w-4 h-4 neon-glow-primary" /> REGISTER_NEW_NODE
      </button>
    );
  }

  return (
    <div className="sre-card rounded-xl p-5 relative overflow-hidden space-y-4 max-w-sm w-full animate-slide-up select-none">
      {/* Corner brackets */}
      <span className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-primary/30" />
      <span className="absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 border-primary/30" />
      <span className="absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 border-primary/30" />
      <span className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-primary/30" />

      <div className="flex items-center justify-between pb-2 border-b border-border/40 mb-2">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-primary neon-glow-primary" />
          <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-primary">
            REGISTER_NODE_CONFIG
          </h3>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="p-1 rounded bg-background border border-border/60 hover:bg-primary/5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="space-y-1">
          <label className="block text-[8.5px] font-mono text-muted-foreground uppercase tracking-widest font-semibold">
            01 // SERVICE_IDENTIFIER
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Auth Service Gate"
            className="w-full px-3 py-2 rounded bg-background/50 border border-border/80 text-xs text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
            required
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[8.5px] font-mono text-muted-foreground uppercase tracking-widest font-semibold">
            02 // HOST_ROUTING_URL
          </label>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://api.domain.com/health"
            className="w-full px-3 py-2 rounded bg-background/50 border border-border/80 text-xs font-mono text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
            required
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[8.5px] font-mono text-muted-foreground uppercase tracking-widest font-semibold">
            03 // SLA_LATENCY_THRESHOLD (MS)
          </label>
          <div className="relative">
            <input
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              placeholder="200"
              type="number"
              className="w-full px-3 py-2 rounded bg-background/50 border border-border/80 text-xs font-mono text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
              required
            />
            <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-muted-foreground tracking-wider font-bold">MS</span>
          </div>
        </div>

        <button
          type="submit"
          className="w-full px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-mono font-bold tracking-widest hover:bg-primary/95 transition-all border border-primary/20 shadow-[0_0_12px_rgba(99,102,241,0.15)] cursor-pointer"
        >
          INITIATE_SERVICE_MONITOR
        </button>
      </form>
    </div>
  );
}
