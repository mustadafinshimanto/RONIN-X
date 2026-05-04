/**
 * RONIN-TUI — Activity Indicator
 * Adapted from Decepticon's ActivityIndicator.tsx.
 * Added pendingTool display.
 */

import React, { useRef } from "react";
import { Box, Text } from "ink";
import type { RunState } from "../types.js";
import type { StreamStats } from "../useAgent.js";

// Shimmer gradient — RONIN-X purple/red theme
const SHIMMER_COLORS = [
  "#7c3aed", // violet-700
  "#8b5cf6", // violet-500
  "#a78bfa", // violet-400
  "#c4b5fd", // violet-300
  "#ddd6fe", // violet-200
  "#c4b5fd",
  "#a78bfa",
  "#8b5cf6",
  "#7c3aed",
  "#6d28d9",
];

const PULSE_COLORS = [
  "#ddd6fe",
  "#c4b5fd",
  "#a78bfa",
  "#8b5cf6",
  "#7c3aed",
  "#6d28d9",
  "#7c3aed",
  "#8b5cf6",
  "#a78bfa",
  "#c4b5fd",
];

function useSpinnerTick(active: boolean) {
  const tickRef = useRef(0);
  const [, forceRender] = React.useState(0);

  React.useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      tickRef.current += 1;
      forceRender((n) => n + 1);
    }, 80);
    return () => clearInterval(id);
  }, [active]);

  return tickRef.current;
}

function ShimmerText({ text, tick }: { text: string; tick: number }) {
  const chars = text.split("");
  const offset = Math.floor(tick / 2);
  return (
    <Text>
      {chars.map((ch, i) => (
        <Text key={i} color={SHIMMER_COLORS[(i + offset) % SHIMMER_COLORS.length]}>
          {ch}
        </Text>
      ))}
    </Text>
  );
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function formatTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

interface ActivityIndicatorProps {
  runState: RunState;
  streamStats: StreamStats | null;
  pendingTool: { name: string; args: Record<string, unknown> } | null;
}

export const ActivityIndicator = React.memo(function ActivityIndicator({
  runState,
  streamStats,
  pendingTool,
}: ActivityIndicatorProps) {
  const isActive = runState === "streaming" || runState === "connecting";
  const tick = useSpinnerTick(isActive);

  if (!isActive) return <Box marginTop={1} height={1} />;

  const elapsed = streamStats ? formatElapsed(Date.now() - streamStats.startTime) : "";
  const tokens = streamStats?.totalTokens
    ? `↑ ${formatTokens(streamStats.totalTokens)} tokens`
    : "";
  const meta = [elapsed, tokens].filter(Boolean).join(" · ");
  const metaStr = meta ? ` (${meta})` : "";

  const pulseIdx = Math.floor(tick / 3) % PULSE_COLORS.length;

  const label = pendingTool ? `Running ${pendingTool.name}...` : "Thinking...";

  return (
    <Box marginTop={1} height={1} flexDirection="column">
      <Text>
        <Text color={PULSE_COLORS[pulseIdx]}>◆</Text>
        <Text> </Text>
        <ShimmerText text={label} tick={tick} />
        <Text dimColor>{metaStr}</Text>
      </Text>
    </Box>
  );
});
