import type { Api } from "grammy";

const MAX_BYTES = 10 * 1024 * 1024;

export function telegramDownloader(api: Api, token: string) {
  return async (fileId: string): Promise<Buffer> => {
    const file = await api.getFile(fileId);
    if (!file.file_path) throw new Error("Telegram returned no file path");
    // The URL contains the bot token, so it must never appear in an error or a log line.
    const response = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    if (!response.ok) throw new Error(`Telegram file download failed: ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > MAX_BYTES) throw new Error("Image is larger than 10 MB");
    return data;
  };
}
