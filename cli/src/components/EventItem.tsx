/**
 * RONIN-TUI — Event Item Component
 * Routes an AgentEvent to the appropriate visual renderer.
 */

import React from "react";
import { Box, Text } from "ink";
import type { AgentEvent } from "../types.js";
import { marked } from "marked";
// @ts-ignore
import TerminalRenderer from "marked-terminal";

// Configure marked-terminal for pretty CLI output
marked.setOptions({
  renderer: new TerminalRenderer({
    reflowText: true,
    width: Math.min(process.stdout.columns || 80, 100),
  }),
});

function printMarkdown(text: string): string {
  try {
    return (marked(text) as any as string).trim();
  } catch {
    return text;
  }
}

interface EventItemProps {
  event: AgentEvent;
}

export const EventItem = React.memo(function EventItem({ event }: EventItemProps) {
  switch (event.type) {
    case "user":
      return (
        <Box marginTop={1} marginBottom={0} flexDirection="column">
          <Text color="#a78bfa" bold>❯ User</Text>
          <Text>{event.content}</Text>
        </Box>
      );

    case "ai_message":
      return (
        <Box marginTop={1} marginBottom={0} flexDirection="column">
          <Text color="#8b5cf6" bold>❯ RONIN-X</Text>
          <Text>{printMarkdown(event.content)}</Text>
        </Box>
      );

    case "bash_result":
      return (
        <Box marginTop={1} marginBottom={0} flexDirection="column">
          <Text color="#38bdf8" bold>❖ Bash Output [Exit Code: {event.status === "error" ? 1 : 0}]</Text>
          <Box borderStyle="round" borderColor="#38bdf8" paddingLeft={1} paddingRight={1}>
            <Text>{event.content || "(no output)"}</Text>
          </Box>
        </Box>
      );

    case "tool_result":
      return (
        <Box marginTop={1} marginBottom={0} flexDirection="column">
          <Text color="#34d399" bold>✦ Tool Output [{event.toolName || "tool"}]</Text>
          <Box borderStyle="round" borderColor="#34d399" paddingLeft={1} paddingRight={1}>
            <Text>{event.content || "(no output)"}</Text>
          </Box>
        </Box>
      );

    case "system":
      return (
        <Box marginTop={1} marginBottom={0}>
          <Text color="#6b7280" italic>ℹ {event.content}</Text>
        </Box>
      );

    default:
      return null;
  }
});
