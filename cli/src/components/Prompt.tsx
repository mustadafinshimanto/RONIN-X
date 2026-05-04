/**
 * RONIN-TUI — Prompt Component
 * Adapted from Decepticon's Prompt.tsx.
 */

import React, { useState, useCallback, useRef, useEffect } from "react";
import { Box, Text, useInput } from "ink";
import { TextInput } from "@inkjs/ui";
import type { RunState } from "../types.js";

const COMMANDS = [
  { cmd: "/clear", desc: "Reset conversation history" },
  { cmd: "/exit",  desc: "Quit the CLI" },
  { cmd: "/model", desc: "Show current model info" },
  { cmd: "/help",  desc: "Show this help" },
];

function useTerminalCols(): number {
  const [cols, setCols] = React.useState(process.stdout.columns ?? 80);
  React.useEffect(() => {
    const handler = () => setCols(process.stdout.columns ?? 80);
    process.stdout.on("resize", handler);
    return () => { process.stdout.off("resize", handler); };
  }, []);
  return cols;
}

function useSpinnerTick(active: boolean) {
  const tickRef = useRef(0);
  const [, forceRender] = React.useState(0);
  React.useEffect(() => {
    if (!active) return;
    const id = setInterval(() => { tickRef.current += 1; forceRender((n) => n + 1); }, 120);
    return () => clearInterval(id);
  }, [active]);
  return tickRef.current;
}

interface PromptProps {
  runState: RunState;
  onSubmit: (input: string) => void;
  queuedMessage?: string | null;
  onEditQueue?: (message: string) => void;
}

export const Prompt = React.memo(function Prompt({
  runState,
  onSubmit,
  queuedMessage = null,
  onEditQueue,
}: PromptProps) {
  const cols = useTerminalCols();
  const [inputValue, setInputValue] = useState("");
  const [inputKey, setInputKey] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const lastSubmitRef = useRef(0);
  const isActive = runState === "streaming" || runState === "connecting";
  const tick = useSpinnerTick(isActive);

  const isTypingCommand = inputValue.startsWith("/") && !inputValue.includes(" ");
  const filteredCmds = isTypingCommand
    ? COMMANDS.filter((c) => c.cmd.startsWith(inputValue) && c.cmd !== inputValue)
    : [];
  const showMenu = filteredCmds.length > 0;

  useEffect(() => { setSelectedIdx(0); }, [inputValue]);

  useInput((_input, key) => {
    if (key.upArrow && queuedMessage && isActive) {
      setInputValue(queuedMessage);
      setInputKey((k) => k + 1);
      return;
    }
    if (!showMenu) return;
    if (key.upArrow) setSelectedIdx((p) => Math.max(0, p - 1));
    else if (key.downArrow) setSelectedIdx((p) => Math.min(filteredCmds.length - 1, p + 1));
    else if (key.tab) {
      const cmd = filteredCmds[selectedIdx]?.cmd;
      if (cmd) { setInputValue(cmd); setInputKey((k) => k + 1); }
    }
  });

  const handleSubmit = useCallback(
    (value: string) => {
      const now = Date.now();
      if (now - lastSubmitRef.current < 150) return;
      lastSubmitRef.current = now;
      setInputValue("");
      setInputKey((k) => k + 1);
      if (isActive && onEditQueue && !value.startsWith("/")) {
        onEditQueue(value);
        return;
      }
      onSubmit(value);
    },
    [onSubmit, isActive, onEditQueue],
  );

  // Spinner glyphs
  const spinnerFrames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const spinnerChar = spinnerFrames[tick % spinnerFrames.length];

  const maxCmdLen = Math.max(...COMMANDS.map((c) => c.cmd.length));
  const divider = "─".repeat(Math.min(cols, 120));

  return (
    <Box flexDirection="column" marginTop={1}>
      {queuedMessage && isActive && (
        <Box marginLeft={2} marginBottom={0}>
          <Text dimColor italic>  {queuedMessage}</Text>
        </Box>
      )}

      <Text dimColor>{divider}</Text>

      <Box flexDirection="row">
        {isActive ? (
          <Text color="#a78bfa">{spinnerChar} </Text>
        ) : (
          <Text color="#8b5cf6">❯ </Text>
        )}
        <TextInput
          key={inputKey}
          placeholder={
            queuedMessage && isActive
              ? "Press ↑ to edit queued message"
              : isActive
              ? "Queuing next message..."
              : ""
          }
          defaultValue={inputValue || undefined}
          suggestions={COMMANDS.map((c) => c.cmd)}
          isDisabled={false}
          onChange={setInputValue}
          onSubmit={handleSubmit}
        />
      </Box>

      <Text dimColor>{divider}</Text>

      {showMenu && (
        <Box flexDirection="column" marginLeft={2}>
          {filteredCmds.map((cmd, i) => (
            <Text key={cmd.cmd}>
              <Text bold={i === selectedIdx} dimColor={i !== selectedIdx}>
                {` ${cmd.cmd.padEnd(maxCmdLen + 2)}`}
              </Text>
              <Text dimColor>{cmd.desc}</Text>
            </Text>
          ))}
        </Box>
      )}

      {/* Status bar */}
      <Box flexDirection="row">
        <Text dimColor>{"["}</Text>
        <Text color="#8b5cf6">{"RONIN-X"}</Text>
        <Text dimColor>{" | "}</Text>
        {isActive ? (
          <Text color="#ef4444" bold={(tick % 12) < 8}>
            {runState === "connecting" ? "connecting" : "generating"}
          </Text>
        ) : (
          <Text color="#6b7280">idle</Text>
        )}
        <Text dimColor>{"]"}</Text>
        <Text dimColor>
          {isActive
            ? "  ctrl+c: cancel"
            : "  ctrl+c: exit  /clear: reset  /help: commands"}
        </Text>
      </Box>
    </Box>
  );
});
