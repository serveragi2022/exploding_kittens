"use client";
import { useEffect, useState } from "react";
import { useGameStore } from "../store/useGameStore";

/** Seconds remaining until a SERVER timestamp (compensates client clock skew). null when no deadline. */
export function useCountdown(deadline) {
  const skew = useGameStore((s) => s.skew);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline - (Date.now() + skew)) / 1000));
}

export function useProgress(deadline, total) {
  const skew = useGameStore((s) => s.skew);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => tick((n) => n + 1), 120);
    return () => clearInterval(t);
  }, [deadline]);
  if (!deadline || !total) return 0;
  return Math.max(0, Math.min(1, (deadline - (Date.now() + skew)) / total));
}
