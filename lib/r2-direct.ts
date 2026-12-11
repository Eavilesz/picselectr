import "server-only";

import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2, r2Presign, BUCKET } from "@/lib/r2-client";

// Originals go from the browser straight to R2 with a presigned PUT, so their
// bytes never pass through a Vercel Function. Sending them through a Function
// counts as Fast Origin Transfer, and the Hobby plan only allows 10 GB a month.

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB per photo
const UPLOAD_URL_TTL_SECONDS = 15 * 60;

export const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/tiff": "tiff",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXT_RE = /^[a-z0-9]{1,10}$/;

export const isUploadId = (v: unknown): v is string =>
  typeof v === "string" && UUID_RE.test(v);

export const isUploadExt = (v: unknown): v is string =>
  typeof v === "string" && EXT_RE.test(v);

export const isUploadSize = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isInteger(v) &&
  v > 0 &&
  v <= MAX_UPLOAD_BYTES;

export interface DirectUpload {
  url: string;
  // Headers the browser must send with the PUT (they are part of the signature
  // or become the object's metadata)
  headers: Record<string, string>;
}

export async function presignUpload(opts: {
  key: string;
  contentType: string;
  size: number;
  contentDisposition?: string;
  cacheControl?: string;
}): Promise<DirectUpload> {
  const headers: Record<string, string> = { "Content-Type": opts.contentType };
  if (opts.contentDisposition)
    headers["Content-Disposition"] = opts.contentDisposition;
  if (opts.cacheControl) headers["Cache-Control"] = opts.cacheControl;

  // ContentLength is signed: R2 rejects a body of any other size. The browser
  // sets Content-Length itself, so it is not in `headers`.
  const url = await getSignedUrl(
    r2Presign,
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: opts.key,
      ContentType: opts.contentType,
      ContentLength: opts.size,
      ContentDisposition: opts.contentDisposition,
      CacheControl: opts.cacheControl,
    }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS },
  );
  return { url, headers };
}

// Reading from R2 inside the Function is an outbound request, not traffic
// between Vercel's CDN and the Function.
export async function getObjectBuffer(key: string): Promise<Buffer | null> {
  try {
    const res = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    if (!res.Body) return null;
    return Buffer.from(await res.Body.transformToByteArray());
  } catch {
    return null;
  }
}
