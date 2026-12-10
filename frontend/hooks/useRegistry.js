"use client";
import { useEffect } from "react";
import { api } from "../lib/api";
import { useGameStore } from "../store/useGameStore";

/** Loads the card/edition registry from the backend once (single source of truth). */
export function useRegistry() {
  const registry = useGameStore((s) => s.registry);
  const setRegistry = useGameStore((s) => s.setRegistry);
  useEffect(() => {
    if (registry) return;
    let cancelled = false;
    const load = (n = 0) => api("/api/registry").then((r) => { if (!cancelled) setRegistry(r); }).catch(() => { if (!cancelled && n < 8) setTimeout(() => load(n + 1), 2500 * (n + 1)); });
    load();
    return () => { cancelled = true; };
  }, [registry, setRegistry]);
  return registry;
}
