/**
 * RONIN-TUI — Banner Component
 * Adapted from Decepticon's Banner.tsx with RONIN-X branding.
 */

import React from "react";
import { Text, Box, useStdout } from "ink";

// ── RONIN-X ASCII art banner ─────────────────────────────────────────
const BANNER_ART = `
 ██████╗  ██████╗ ███╗   ██╗██╗███╗   ██╗    ██╗  ██╗
 ██╔══██╗██╔═══██╗████╗  ██║██║████╗  ██║    ╚██╗██╔╝
 ██████╔╝██║   ██║██╔██╗ ██║██║██╔██╗ ██║     ╚███╔╝ 
 ██╔══██╗██║   ██║██║╚██╗██║██║██║╚██╗██║     ██╔██╗ 
 ██║  ██║╚██████╔╝██║ ╚████║██║██║ ╚████║    ██╔╝ ██╗
 ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝╚═╝╚═╝  ╚═══╝    ╚═╝  ╚═╝`;

const BANNER_WIDTH = Math.max(
  ...BANNER_ART.split("\n").map((l) => l.length),
);

export const Banner = React.memo(function Banner() {
  const { stdout } = useStdout();
  const cols = stdout?.columns ?? 80;

  if (cols >= BANNER_WIDTH) {
    return (
      <Box flexDirection="column" marginBottom={1}>
        <Text color="#ef4444">{BANNER_ART}</Text>
        <Text color="#6b7280" italic>
          {" Autonomous AI Agent Built for Terminal Warfare"}
        </Text>
      </Box>
    );
  }

  // Narrow terminal — compact
  return (
    <Box marginTop={1} marginBottom={1} flexDirection="column">
      <Text color="#ef4444" bold>
        R O N I N - X
      </Text>
      <Text color="#6b7280" italic>
        Agent for Terminal Warfare
      </Text>
    </Box>
  );
});
