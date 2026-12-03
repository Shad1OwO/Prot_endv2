import { Socket } from "node:net";

/**
 * Minimal clamd client speaking the INSTREAM protocol over TCP:
 *
 *   "zINSTREAM\0"  then  <uint32 BE length><bytes> ...  then  <0x00000000>
 *
 * clamd answers e.g. "stream: OK\0" or "stream: Win.Test.EICAR_HDB-1 FOUND\0".
 */
export const INSTREAM_COMMAND = Buffer.from("zINSTREAM\0", "ascii");
export const PING_COMMAND = Buffer.from("zPING\0", "ascii");
/** clamd's default StreamMaxLength is 25 MB; uploads are capped at 8 MB anyway. */
export const DEFAULT_CHUNK_SIZE = 64 * 1024;

/** Frames a payload as INSTREAM chunks, including the zero-length terminator. */
export function frameInstream(payload: Uint8Array, chunkSize = DEFAULT_CHUNK_SIZE): Buffer[] {
  if (chunkSize <= 0) throw new Error("chunkSize must be positive");
  const frames: Buffer[] = [INSTREAM_COMMAND];
  for (let offset = 0; offset < payload.length; offset += chunkSize) {
    const chunk = payload.subarray(offset, Math.min(offset + chunkSize, payload.length));
    const header = Buffer.alloc(4);
    header.writeUInt32BE(chunk.length, 0);
    frames.push(header, Buffer.from(chunk));
  }
  frames.push(Buffer.alloc(4)); // 0x00000000 terminator
  return frames;
}

export type ScanVerdict = { status: "clean" } | { status: "infected"; signature: string };

export class ClamdError extends Error {}

/** Parses clamd's reply; throws ClamdError for protocol/limit errors so the job retries. */
export function parseClamdReply(raw: string): ScanVerdict {
  const reply = raw.replace(/\0+$/, "").trim();
  const found = /^(?:stream|\d+): (.+) FOUND$/.exec(reply);
  if (found?.[1]) return { status: "infected", signature: found[1] };
  if (/^(?:stream|\d+): OK$/.test(reply)) return { status: "clean" };
  throw new ClamdError(`unexpected clamd reply: ${reply || "<empty>"}`);
}

export interface ClamdOptions {
  host: string;
  port: number;
  timeoutMs?: number;
}

function exchange(options: ClamdOptions, frames: Buffer[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (error: Error | null, value?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error);
      else resolve(value ?? "");
    };
    socket.setTimeout(options.timeoutMs ?? 30_000);
    socket.on("timeout", () => finish(new ClamdError("clamd timed out")));
    socket.on("error", (error) => finish(new ClamdError(`clamd connection failed: ${error.message}`)));
    socket.on("data", (data) => {
      chunks.push(data);
      // Replies are NUL-terminated in z-mode.
      if (data.includes(0)) finish(null, Buffer.concat(chunks).toString("utf8"));
    });
    socket.on("end", () => finish(null, Buffer.concat(chunks).toString("utf8")));
    socket.connect(options.port, options.host, () => {
      for (const frame of frames) socket.write(frame);
    });
  });
}

export async function scanBuffer(options: ClamdOptions, payload: Uint8Array): Promise<ScanVerdict> {
  return parseClamdReply(await exchange(options, frameInstream(payload)));
}

export async function pingClamd(options: ClamdOptions): Promise<boolean> {
  try {
    const reply = await exchange({ ...options, timeoutMs: options.timeoutMs ?? 3000 }, [PING_COMMAND]);
    return reply.replace(/\0+$/, "").trim() === "PONG";
  } catch {
    return false;
  }
}

/** Checks the file really is the image type it claims to be (magic bytes). */
export function sniffImageMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}
