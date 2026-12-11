import { NextRequest, NextResponse } from "next/server";
import {
  attachmentDisposition,
  galleryPrefix,
  getOwnedGallery,
} from "@/lib/galleries";
import { isUploadSize, MIME_TO_EXT, presignUpload } from "@/lib/r2-direct";

export const dynamic = "force-dynamic";

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

// Step 1 of a gallery upload: returns a presigned URL so the browser can PUT
// the original straight to R2. Step 2 is POST /api/galleries/upload.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  const { slug, fileName, contentType, size } = body ?? {};

  if (
    typeof slug !== "string" ||
    !slug ||
    typeof fileName !== "string" ||
    !isUploadSize(size)
  ) {
    return error("Parámetros inválidos", 400);
  }

  // RLS: only the gallery owner gets a row back (also covers "not signed in")
  const gallery = await getOwnedGallery(slug);
  if (!gallery) return error("Galería no encontrada", 404);

  const type =
    typeof contentType === "string" && contentType ? contentType : "image/jpeg";
  const nameExt = /\.([a-z0-9]{1,10})$/i.exec(fileName)?.[1]?.toLowerCase();
  const ext = nameExt ?? MIME_TO_EXT[type] ?? "jpg";
  const baseName = fileName.replace(/\.[^.]+$/, "") || "foto";

  const id = crypto.randomUUID();
  const upload = await presignUpload({
    key: `${galleryPrefix(slug)}originals/${id}.${ext}`,
    contentType: type,
    size,
    // Originals are served as downloads (see putGalleryObject)
    contentDisposition: attachmentDisposition(`${baseName}.${ext}`),
    cacheControl: "public, max-age=31536000, immutable",
  });

  return NextResponse.json({ id, ext, ...upload });
}
