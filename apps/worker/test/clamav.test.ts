import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createServer, type Server } from "node:net";
import { ClamdError, frameInstream, parseClamdReply, pingClamd, scanBuffer, sniffImageMime } from "../src/lib/clamav";

// The standard, harmless antivirus test string.
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

describe("INSTREAM framing", () => {
  test("command, big-endian length-prefixed chunks, zero terminator", () => {
    const frames = frameInstream(new Uint8Array([1, 2, 3, 4, 5]), 2);
    expect(frames[0]!.toString("ascii")).toBe("zINSTREAM\0");
    expect(frames.slice(1).map((b) => [...b])).toEqual([[0, 0, 0, 2], [1, 2], [0, 0, 0, 2], [3, 4], [0, 0, 0, 1], [5], [0, 0, 0, 0]]);
  });

  test("an empty payload is just the command and the terminator", () => {
    const frames = frameInstream(new Uint8Array());
    expect(frames).toHaveLength(2);
    expect([...frames[1]!]).toEqual([0, 0, 0, 0]);
  });

  test("replies", () => {
    expect(parseClamdReply("stream: OK\0")).toEqual({ status: "clean" });
    expect(parseClamdReply("stream: Win.Test.EICAR_HDB-1 FOUND\0")).toEqual({ status: "infected", signature: "Win.Test.EICAR_HDB-1" });
    expect(() => parseClamdReply("INSTREAM size limit exceeded. ERROR\0")).toThrow(ClamdError);
    expect(() => parseClamdReply("")).toThrow(ClamdError);
  });
});

/** A tiny clamd stand-in that decodes INSTREAM exactly like the real daemon. */
let server: Server;
let port = 0;
const received: Buffer[] = [];

beforeAll(async () => {
  server = createServer((socket) => {
    let buf = Buffer.alloc(0);
    socket.on("data", (data) => {
      buf = Buffer.concat([buf, data]);
      if (buf.toString("ascii").startsWith("zPING\0")) {
        socket.end("PONG\0");
        return;
      }
      const cmd = "zINSTREAM\0";
      if (buf.length < cmd.length) return;
      let offset = cmd.length;
      const chunks: Buffer[] = [];
      while (offset + 4 <= buf.length) {
        const len = buf.readUInt32BE(offset);
        if (len === 0) {
          const payload = Buffer.concat(chunks);
          received.push(payload);
          socket.end(payload.toString("latin1").includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
          return;
        }
        if (offset + 4 + len > buf.length) return; // wait for more bytes
        chunks.push(buf.subarray(offset + 4, offset + 4 + len));
        offset += 4 + len;
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
});

afterAll(() => {
  server.close();
});

describe("clamd over TCP", () => {
  test("a 200 KB image arrives intact across several chunks and is clean", async () => {
    const payload = new Uint8Array(200_000).map((_, i) => i % 251);
    expect(await scanBuffer({ host: "127.0.0.1", port }, payload)).toEqual({ status: "clean" });
    expect(Buffer.compare(received.at(-1)!, Buffer.from(payload))).toBe(0);
  });

  test("EICAR is reported as infected", async () => {
    expect(await scanBuffer({ host: "127.0.0.1", port }, Buffer.from(EICAR))).toEqual({ status: "infected", signature: "Eicar-Test-Signature" });
  });

  test("PING / unreachable daemon", async () => {
    expect(await pingClamd({ host: "127.0.0.1", port })).toBe(true);
    expect(await pingClamd({ host: "127.0.0.1", port: 1, timeoutMs: 500 })).toBe(false);
    await expect(scanBuffer({ host: "127.0.0.1", port: 1, timeoutMs: 500 }, new Uint8Array([1]))).rejects.toBeInstanceOf(ClamdError);
  });
});

describe("magic-byte sniffing", () => {
  test("recognises JPEG, PNG and WEBP; rejects everything else", () => {
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageMime(Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1"))).toBe("image/webp");
    expect(sniffImageMime(Buffer.from("GIF89a"))).toBeNull();
    expect(sniffImageMime(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });
});
