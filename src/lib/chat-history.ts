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
  /^(hi+|hi+\s+i+|hey+|hello+|hlo+|yo+|sup|what'?s\s*up|whats\s*up|whatsapp|hello\s+whatsapp|namaste|namaskar|ram\s*ram|good\s*(morning|afternoon|evening|night)|how\s*are\s*you|kaise\s*ho|kasa\s*aahes|kay\s*challay|ok+|okay|thanks?|thank\s*you|thx|hmm+|test|testing)[\s!?.🙏👋]*$/iu;

const JUNK_TITLE_RE =
  /^(untitled(\s+chat)?|new\s+chat|new\s+conversation|quick\s+chat|greeting|whatsapp\s+greeting|casual\s+greeting|hello|hi|hi\s+i|hey|namaste|namaskar|test|no\s+previous\s+answer.*|temporary\s+service.*|timed\s+out.*|error.*)$/i;

const LEADING_FILLER_RE =
  /^(?:please\s+|plz\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|explain\s+|tell\s+me\s+(?:about\s+)?|what\s+is\s+(?:the\s+)?|what's\s+(?:the\s+)?|whats\s+(?:the\s+)?|who\s+is\s+(?:the\s+)?|how\s+to\s+|give\s+me\s+(?:the\s+)?|show\s+me\s+(?:the\s+)?|is\s+(?:today'?s\s+)?|are\s+|compare\s+|check\s+(?:today'?s\s+)?|best\s+)+/i;

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "for",
  "of",
  "in",
  "on",
  "to",
  "at",
  "by",
  "with",
  "from",
  "about",
  "around",
  "near",
  "my",
  "me",
  "i",
  "it",
  "is",
  "are",
  "safe",
  "required",
  "benefits",
  "apmc",
  "today",
  "todays",
  "today's",
]);

/**
 * Repairs legacy broken apostrophes like "Today s" -> "Today's", "PM-KISAN s" -> "PM-KISAN's",
 * and replaces "mandi" -> "market" for clean sidebar/card display.
 */
export function normalizeDisplayTitle(title: string | null | undefined): string {
  const raw = (title ?? "").trim();
  if (!raw) return "";
  return raw
    .replace(
      /\b(Today|It|What|Farmer|Onion|Tomato|Grape|Market|PM-KISAN|Scheme|Crop|Weather)\s+s\b/gi,
      "$1's",
    )
    .replace(/\bmandis\b/gi, "Markets")
    .replace(/\bmandi\b/gi, "Market")
    .replace(/मंडी/g, "बाज़ार")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Stage 1 (0ms local): generates a clean 2–5 word (~34 char) summary title from the first
 * substantive user message, preserving contractions/possessives ("Today's", "PM-KISAN's")
 * and avoiding clipped 1-word fragments like "Purple".
 */
export function generateInstantLocalTitle(text: string): string | null {
  const cleaned = text
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/’/g, "'")
    .replace(/\bmandis\b/gi, "markets")
    .replace(/\bmandi\b/gi, "market")
    .replace(/मंडी/g, "बाज़ार")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || isGreetingOnlyText(cleaned)) return null;

  // High-signal pattern shortcuts for crisp 2–5 word titles
  const pmKisanMatch = cleaned.match(/\b(PM-KISAN|PMFBY|KCC|AgriStack|Namo Shetkari)\b/i);
  if (pmKisanMatch && /eligib|doc|benefit|apply|status/i.test(cleaned)) {
    return `${pmKisanMatch[1]!.toUpperCase()} Eligibility & Docs`;
  }
  const sprayMatch = cleaned.match(/\b(weather|wind|rain|spray(?:ing)?)\b/i);
  if (sprayMatch && /spray/i.test(cleaned)) {
    const placeMatch = cleaned.match(/\bin\s+([A-Z][a-zA-Z]+)\b/);
    return placeMatch ? `${placeMatch[1]} Weather & Spray` : "Today's Weather & Spray";
  }

  const stripped = cleaned
    .replace(LEADING_FILLER_RE, "")
    .replace(/[?!.,;:"()[\]{}]/g, " ")
    .replace(/(^|\s)'+|'+(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const allWords = (stripped || cleaned).split(/\s+/).filter(Boolean);
  const meaningful = allWords.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const sourceWords = meaningful.length >= 2 ? meaningful : allWords;

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const w of sourceWords) {
    const lower = w.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    const formatted = /^[a-z]/.test(w) && w.length > 1 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    deduped.push(formatted);
    if (deduped.length >= 5) break;
  }

  let out = "";
  for (const w of deduped) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > 34 && out.split(" ").length >= 2) break;
    out = next;
  }
  const finalTitle = normalizeDisplayTitle(out);
  if (!finalTitle || isEmptyOrGreetingTitle(finalTitle)) return null;
  return finalTitle;
}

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

  const fallback = generateInstantLocalTitle(content);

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
