import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, NoSuchKey, S3Client } from "@aws-sdk/client-s3";
import { MAX_UPLOAD_BYTES } from "@tourism/shared";

/** Worker side of R2: read quarantined uploads, promote clean ones, delete the rest. */
export interface WorkerStorage {
  readonly configured: boolean;
  /** Returns null when the object does not exist (the browser never finished the PUT). */
  read(key: string): Promise<Uint8Array | null>;
  promote(fromKey: string, toKey: string, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
  publicUrl(key: string): string;
}

export class ObjectTooLargeError extends Error {}

export interface R2WorkerConfig {
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME: string;
  NEXT_PUBLIC_R2_PUBLIC_URL?: string;
}

export function r2WorkerStorage(config: R2WorkerConfig): WorkerStorage {
  const configured = Boolean(config.R2_ACCOUNT_ID && config.R2_ACCESS_KEY_ID && config.R2_SECRET_ACCESS_KEY);
  const client = configured
    ? new S3Client({
        region: "auto",
        endpoint: `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: config.R2_ACCESS_KEY_ID!, secretAccessKey: config.R2_SECRET_ACCESS_KEY! },
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      })
    : null;
  const bucket = config.R2_BUCKET_NAME;
  const base = (config.NEXT_PUBLIC_R2_PUBLIC_URL ?? "").replace(/\/$/, "");
  const requireClient = () => {
    if (!client) throw new Error("Cloudflare R2 is not configured for the worker");
    return client;
  };

  return {
    configured,
    async read(key) {
      try {
        const res = await requireClient().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (res.ContentLength !== undefined && res.ContentLength > MAX_UPLOAD_BYTES) {
          throw new ObjectTooLargeError(`object is ${res.ContentLength} bytes`);
        }
        const bytes = await res.Body?.transformToByteArray();
        if (!bytes) return null;
        if (bytes.length > MAX_UPLOAD_BYTES) throw new ObjectTooLargeError(`object is ${bytes.length} bytes`);
        return bytes;
      } catch (error) {
        if (error instanceof NoSuchKey) return null;
        throw error;
      }
    },
    async promote(fromKey, toKey, contentType) {
      await requireClient().send(
        new CopyObjectCommand({
          Bucket: bucket,
          Key: toKey,
          CopySource: `${bucket}/${encodeURIComponent(fromKey).replace(/%2F/g, "/")}`,
          ContentType: contentType,
          MetadataDirective: "REPLACE",
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      await requireClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: fromKey }));
    },
    async remove(key) {
      await requireClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    publicUrl(key) {
      if (!base) throw new Error("NEXT_PUBLIC_R2_PUBLIC_URL is not set: cannot build public media URLs");
      return `${base}/${key}`;
    },
  };
}
