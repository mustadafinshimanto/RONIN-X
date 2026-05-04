/**
 * RONIN-TUI — Main REPL Screen
 *
 * Adapted from Decepticon's REPL.tsx.
 * Removed: sub-agent sessions, opplan, question picker, session picker.
 * Kept: banner, event list, activity indicator, prompt, keybindings.
 */

import React, { useCallback, useMemo, useState } from "react";
import { Box, Text, Static, useApp, useInput } from "ink";
import { useAgent } from "./useAgent.js";
import { Banner } from "./components/Banner.js";
import { EventItem } from "./components/EventItem.js";
import { ActivityIndicator } from "./components/ActivityIndicator.js";
import { Prompt } from "./components/Prompt.js";

interface REPLProps {
  initialMessage?: string;
}

export function REPL({ initialMessage }: REPLProps) {
  const { exit } = useApp();
  const agent = useAgent();

  // ── Global keybindings ──────────────────────────────────────────
  useInput((_input, key) => {
    if (key.ctrl && _input === "c") {
      if (agent.runState !== "idle") {
        agent.interrupt();
      } else {
        exit();
      }
    }
  });

  // ── Handle submit ───────────────────────────────────────────────
  const handleSubmit = useCallback(
    (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) return;

      // Slash commands
      if (trimmed.startsWith("/")) {
        const cmd = trimmed.toLowerCase();
        if (cmd === "/exit" || cmd === "/quit" || cmd === "/q") {
          exit();
          return;
        }
        if (cmd === "/clear" || cmd === "/reset") {
          agent.clearEvents();
          return;
        }
        if (cmd === "/help" || cmd === "/?") {
          agent.addSystemEvent(
            "Commands: /clear — reset history | /exit — quit | /help — show this",
          );
          return;
        }
        if (cmd === "/model") {
          const { CONFIG } = require("./config.js") as { CONFIG: { model: string; ollamaBase: string } };
          agent.addSystemEvent(`Model: ${CONFIG.model}  Endpoint: ${CONFIG.ollamaBase}`);
          return;
        }
        agent.addSystemEvent(`Unknown command: ${trimmed}. Type /help for commands.`);
        return;
      }

      // Queue if already streaming, otherwise submit
      if (agent.runState === "streaming" || agent.runState === "connecting") {
        agent.enqueue(trimmed);
      } else {
        agent.submit(trimmed);
      }
    },
    [agent, exit],
  );

  // ── Static event items ──────────────────────────────────────────
  const staticItems = useMemo(() => {
    type Item =
      | { id: "__banner__"; kind: "banner" }
      | { id: string; kind: "event"; event: (typeof agent.events)[0] };

    const items: Item[] = [{ id: "__banner__", kind: "banner" }];
    for (let i = 0; i < agent.events.length - 1; i++) {
      const ev = agent.events[i]!;
      items.push({ id: ev.id, kind: "event", event: ev });
    }
    return items;
  }, [agent.events]);

  const lastEvent = agent.events[agent.events.length - 1];

  return (
    <Box flexDirection="column" flexGrow={1}>
      <Static items={staticItems}>
        {(item) => (
          <Box key={item.id}>
            {item.kind === "banner" ? (
              <Banner />
            ) : (
              <EventItem event={item.event} />
            )}
          </Box>
        )}
      </Static>

      {lastEvent && (
        <Box key={lastEvent.id}>
          <EventItem event={lastEvent} />
        </Box>
      )}

      <ActivityIndicator
        runState={agent.runState}
        streamStats={agent.streamStats}
        pendingTool={agent.pendingTool}
      />

      {agent.error && (
        <Box marginTop={1}>
          <Text color="#ef4444">✗ {agent.error}</Text>
        </Box>
      )}

      <Prompt
        runState={agent.runState}
        onSubmit={handleSubmit}
        queuedMessage={agent.queuedMessage}
        onEditQueue={agent.enqueue}
      />
    </Box>
  );
}
