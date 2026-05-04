// =====================================================================
// RONIN-TUI — Types
// =====================================================================

/** Screen display modes */
export type ScreenMode = "prompt" | "transcript";

/** All event types that can appear in the TUI */
export type AgentEventType =
  | "user"
  | "tool_result"
  | "bash_result"
  | "ai_message"
  | "system";

/** A single displayable event in the activity stream */
export interface AgentEvent {
  id: string;
  type: AgentEventType;
  content: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  status?: "success" | "error";
  timestamp: number;
}

/** Chat message for the Ollama API */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Agent run lifecycle state */
export type RunState = "idle" | "connecting" | "streaming";
