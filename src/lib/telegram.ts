import { getTelegramToken } from "./config";

const API = "https://api.telegram.org";

export interface TelegramChat {
  id: number;
  type: string;
  title?: string;
  username?: string;
}

export interface TelegramMessage {
  message_id: number;
  date: number;
  text?: string;
  caption?: string;
  chat: TelegramChat;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  channel_post?: TelegramMessage;
  edited_channel_post?: TelegramMessage;
}

export function extractMessageText(update: TelegramUpdate): {
  text: string;
  message: TelegramMessage;
} | null {
  const message =
    update.channel_post ?? update.message ?? update.edited_channel_post;
  if (!message) return null;
  const text = message.text ?? message.caption ?? "";
  if (!text.trim()) return null;
  return { text, message };
}

export async function setWebhook(
  url: string,
  secret?: string
): Promise<unknown> {
  const token = getTelegramToken();
  const body: Record<string, unknown> = {
    url,
    allowed_updates: ["message", "channel_post", "edited_channel_post"],
    drop_pending_updates: false,
  };
  if (secret) body.secret_token = secret;

  const res = await fetch(`${API}/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function getWebhookInfo(): Promise<unknown> {
  const token = getTelegramToken();
  const res = await fetch(`${API}/bot${token}/getWebhookInfo`);
  return res.json();
}
