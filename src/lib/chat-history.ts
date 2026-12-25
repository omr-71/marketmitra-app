import type { UIMessage } from "ai";

import { supabase } from "@/integrations/supabase/client";
import { generateThreadTitle } from "@/lib/chat.functions";

export type StoredRole = "user" | "assistant";

export type ChatThread = {
  id: string;
  messages: UIMessage[];
};

export type ChatSessionMeta = {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
};

const GREETING_ONLY_RE =
  /^(hi+|hey+|hello+|hlo+|yo+|sup|what'?s\s*up|whats\s*up|whatsapp|hello\s+whatsapp|namaste|namaskar|ram\s*ram|good\s*(morning|afternoon|evening|night)|how\s*are\s*you|kaise\s*ho|kasa\s*aahes|kay\s*challay|ok+|okay|thanks?|thank\s*you|thx|hmm+|test|testing)[\s!?.🙏👋]*$/iu;

const JUNK_TITLE_RE =
  /^(untitled(\s+chat)?|new\s+chat|quick\s+chat|greeting|whatsapp\s+greeting|casual\s+greeting|hello|hi|hey|namaste|namaskar|test|no\s+previous\s+answer.*|temporary\s+service.*|timed\s+out.*|error.*)$/i;

/** Returns true when a user message is just a casual greeting/filler without a real topic. */
export function isGreetingOnlyText(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (cleaned.length <= 2) return true;
  return GREETING_ONLY_RE.test(cleaned);
}

/** Returns true when a stored thread title is empty or a low-value greeting placeholder. */
export function isEmptyOrGreetingTitle(title: string | null | undefined): boolean {
  const cleaned = (title ?? "").trim();
  if (!cleaned) return true;
  return JUNK_TITLE_RE.test(cleaned) || GREETING_ONLY_RE.test(cleaned);
}

function textOf(message: UIMessage): string {
  return message.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("")
    .trim();
}

/** Lists the farmer's chat sessions ordered by most recently updated. */
export async function listUserConversations(userId: string): Promise<ChatSessionMeta[]> {
  const { data, error } = await supabase
    .from("chat_conversations")
    .select("id,title,created_at,updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as ChatSessionMeta[];
}

/** Loads a specific conversation by ID with its messages in chronological order. */
export async function loadThread(
  conversationId: string,
  userId: string,
): Promise<ChatThread | null> {
  const { data: conversation, error } = await supabase
    .from("chat_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!conversation) return null;

  const { data: rows, error: messageError } = await supabase
    .from("chat_messages")
    .select("id,role,content,created_at")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messageError) throw new Error(messageError.message);

  return {
    id: conversation.id,
    messages: (rows ?? [])
      .filter((r) => r.role === "user" || r.role === "assistant")
      .map((r) => ({
        id: r.id,
        role: r.role as StoredRole,
        parts: [{ type: "text" as const, text: r.content }],
      })),
  };
}

/** Deletes a chat conversation and its cascading messages. */
export async function deleteThread(conversationId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("chat_conversations")
    .delete()
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/** Deletes multiple chat conversations at once (used by Clear empty chats). */
export async function deleteThreads(conversationIds: string[], userId: string): Promise<void> {
  if (conversationIds.length === 0) return;
  const { error } = await supabase
    .from("chat_conversations")
    .delete()
    .in("id", conversationIds)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/** Deletes specific messages (matched by DB row id or client_message_id metadata) from a conversation. */
export async function deleteThreadMessages(
  conversationId: string,
  userId: string,
  messageIds: string[],
): Promise<void> {
  if (messageIds.length === 0) return;

  const targetIds = new Set(messageIds);
  const { data: rows, error: readError } = await supabase
    .from("chat_messages")
    .select("id,metadata")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
  if (readError) throw new Error(readError.message);

  const rowIdsToDelete = (rows ?? [])
    .filter((row) => {
      const meta = row.metadata as { client_message_id?: string } | null;
      return (
        targetIds.has(row.id) ||
        (meta?.client_message_id ? targetIds.has(meta.client_message_id) : false)
      );
    })
    .map((row) => row.id);

  if (rowIdsToDelete.length === 0) return;

  const { error: deleteError } = await supabase
    .from("chat_messages")
    .delete()
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .in("id", rowIdsToDelete);
  if (deleteError) throw new Error(deleteError.message);
}

/** Loads the farmer's most recent conversation with its messages in order. */
export async function loadLatestThread(userId: string): Promise<ChatThread | null> {
  const { data: conversation, error } = await supabase
    .from("chat_conversations")
    .select("id")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!conversation) return null;

  const { data: rows, error: messageError } = await supabase
    .from("chat_messages")
    .select("id,role,content,created_at")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messageError) throw new Error(messageError.message);

  return {
    id: conversation.id,
    messages: (rows ?? [])
      .filter((r) => r.role === "user" || r.role === "assistant")
      .map((r) => ({
        id: r.id,
        role: r.role as StoredRole,
        parts: [{ type: "text" as const, text: r.content }],
      })),
  };
}

/** Creates a new conversation for the farmer and returns its id. */
export async function createThread(userId: string, lang: string, title?: string) {
  const { data, error } = await supabase
    .from("chat_conversations")
    .insert({ user_id: userId, lang, title: title?.slice(0, 80) ?? null } as never)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

/** Saves one message. The database is the source of truth for chat history. */
export async function saveMessage(input: {
  conversationId: string;
  userId: string;
  role: StoredRole;
  message: UIMessage;
  diagnosisId?: string | null;
}) {
  const content = textOf(input.message);
  if (!content) return;
  const { error } = await supabase.from("chat_messages").insert({
    conversation_id: input.conversationId,
    user_id: input.userId,
    role: input.role,
    content,
    diagnosis_id: input.diagnosisId ?? null,
    metadata: { client_message_id: input.message.id },
  } as never);
  if (error) throw new Error(error.message);

  await supabase
    .from("chat_conversations")
    .update({ updated_at: new Date().toISOString() } as never)
    .eq("id", input.conversationId);
}

/**
 * Names a conversation from its first substantive user message (skipping casual greetings
 * like "Hi" or "Hello WhatsApp" so History stays clean and descriptive).
 */
export async function titleThread(
  conversationId: string,
  message: UIMessage,
): Promise<string | null> {
  const content = textOf(message);
  if (!content || isGreetingOnlyText(content)) return null;

  try {
    const result = await generateThreadTitle({
      data: {
        conversationId,
        messageText: content,
      },
    });
    if (result?.title && !isEmptyOrGreetingTitle(result.title)) {
      return result.title;
    }
  } catch (err) {
    console.warn("Groq title generation failed, falling back to local word extraction:", err);
  }

  const fallback = content
    .replace(/[?!.,;:'"()]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(" ");

  if (!fallback || isEmptyOrGreetingTitle(fallback)) return null;

  try {
    await supabase
      .from("chat_conversations")
      .update({ title: fallback } as never)
      .eq("id", conversationId);
  } catch {
    // ignore
  }

  return fallback;
}
