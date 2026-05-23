/**
 * React Query hooks for FastAPI backend.
 * Provides live data fetching with auto-refresh.
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchStatus,
  fetchMetrics,
  createService,
  deleteService,
  type StatusResponse,
  type MetricsResponse,
} from "@/lib/api";

/** Polls GET /status every 15s for system-wide health snapshot */
export function useStatus() {
  return useQuery<StatusResponse>({
    queryKey: ["status"],
    queryFn: fetchStatus,
    refetchInterval: 15_000,
    retry: 2,
  });
}

/** Fetches GET /metrics/{id} for a single service, refreshes every 15s */
export function useMetrics(serviceId: number | null) {
  return useQuery<MetricsResponse>({
    queryKey: ["metrics", serviceId],
    queryFn: () => fetchMetrics(serviceId!),
    enabled: serviceId !== null,
    refetchInterval: 15_000,
    retry: 2,
  });
}

/** POST /services mutation */
export function useAddService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { name: string; url: string; slaThresholdMs: number }) =>
      createService(args.name, args.url, args.slaThresholdMs),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["status"] });
    },
  });
}

/** DELETE /services/{id} mutation */
export function useDeleteService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteService(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["status"] });
    },
  });
}
