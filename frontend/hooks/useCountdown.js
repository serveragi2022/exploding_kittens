"use client";
import { useEffect, useState } from "react";
import { useGameStore } from "../store/useGameStore";

/** Seconds remaining until a SERVER timestamp (compensates client clock skew). null when no deadline or paused. */
export function useCountdown(deadline) {
  const skew = useGameStore((s) => s.skew);
  const paused = useGameStore((s) => !!s.game?.paused);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!deadline || paused) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [deadline, paused]);
  if (!deadline || paused) return null;
  return Math.max(0, Math.ceil((deadline - (Date.now() + skew)) / 1000));
}

export function useProgress(deadline, total) {
  const skew = useGameStore((s) => s.skew);
  const paused = useGameStore((s) => !!s.game?.paused);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!deadline || paused) return;
    const t = setInterval(() => tick((n) => n + 1), 120);
    return () => clearInterval(t);
  }, [deadline, paused]);
  if (!deadline || !total || paused) return 0;
  return Math.max(0, Math.min(1, (deadline - (Date.now() + skew)) / total));
}
