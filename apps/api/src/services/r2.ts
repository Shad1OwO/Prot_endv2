import { DeleteObjectsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PRESIGN_EXPIRES_SECONDS } from "@tourism/shared";

/**
 * Object storage used by the API: presigned browser uploads into `quarantine/`
 * and deletion of moderated media. Promotion to `public/` happens in the worker
 * after the ClamAV scan.
 */
export interface MediaStorage {
  readonly configured: boolean;
  presignPut(key: string, mimeType: string, sizeBytes: number): Promise<string>;
  deleteObjects(keys: string[]): Promise<void>;
}

export interface R2Config {
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME: string;
}

export function createR2Client(config: R2Config): S3Client | null {
  if (!config.R2_ACCOUNT_ID || !config.R2_ACCESS_KEY_ID || !config.R2_SECRET_ACCESS_KEY) return null;
  return new S3Client({
    region: "auto",
    endpoint: `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: config.R2_ACCESS_KEY_ID, secretAccessKey: config.R2_SECRET_ACCESS_KEY },
    // Presigned browser PUTs must not carry SDK-computed CRC32 checksums: the
    // signature would cover a checksum of an empty body and R2 rejects the upload.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

class NotConfiguredError extends Error {
  constructor() {
    super("Cloudflare R2 is not configured (R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY)");
  }
}

export function r2Storage(config: R2Config): MediaStorage {
  const client = createR2Client(config);
  const bucket = config.R2_BUCKET_NAME;
  return {
    configured: client !== null,
    async presignPut(key, mimeType, sizeBytes) {
      if (!client) throw new NotConfiguredError();
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: mimeType,
        ContentLength: sizeBytes,
      });
      return getSignedUrl(client, command, { expiresIn: PRESIGN_EXPIRES_SECONDS });
    },
    async deleteObjects(keys) {
      if (!client || keys.length === 0) return;
      for (let i = 0; i < keys.length; i += 1000) {
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
          }),
        );
      }
    },
  };
}

/** Object keys for one media asset; both prefixes are always cleaned up together. */
export function mediaObjectKeys(media: { quarantineKey: string | null; publicKey: string | null }): string[] {
  return [media.quarantineKey, media.publicKey].filter((k): k is string => typeof k === "string" && k.length > 0);
}
