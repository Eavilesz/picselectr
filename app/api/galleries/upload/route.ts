import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import {
  deleteGalleryObjects,
  galleryPrefix,
  getOwnedGallery,
  putGalleryObject,
} from "@/lib/galleries";
import { getObjectBuffer, isUploadExt, isUploadId } from "@/lib/r2-direct";

sharp.cache(false);

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const DISPLAY_SIZE = 2048; // lightbox, long edge
const THUMBNAIL_WIDTH = 1000; // grid (sharp on 2x screens at ~450px columns)

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

// Step 2 of a gallery upload, after the browser PUT the original to R2 with
// the URL from /api/galleries/upload-url. Only a small JSON body arrives here:
// the original is read from R2, so it never counts as Fast Origin Transfer.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  const { slug, id, ext, fileName, order: orderRaw } = body ?? {};

  if (
    typeof slug !== "string" ||
    !slug ||
    !isUploadId(id) ||
    !isUploadExt(ext)
  ) {
    return error("Parámetros inválidos", 400);
  }

  // RLS: only the gallery owner gets a row back (also covers "not signed in")
  const gallery = await getOwnedGallery(slug);
  if (!gallery) return error("Galería no encontrada", 404);

  const order = typeof orderRaw === "number" ? Math.trunc(orderRaw) : 0;
  const name = typeof fileName === "string" ? fileName : "";
  const baseName = name.replace(/\.[^.]+$/, "") || `foto-${order + 1}`;
  const finalName = `${baseName}.${ext}`;

  const prefix = galleryPrefix(slug);
  const originalKey = `${prefix}originals/${id}.${ext}`;
  const displayKey = `${prefix}display/${id}.webp`;
  const thumbnailKey = `${prefix}thumbnails/${id}.webp`;

  const originalBuffer = await getObjectBuffer(originalKey);
  if (!originalBuffer) return error(`No se encontró "${finalName}"`, 404);

  // .rotate() applies EXIF orientation so derived images match the original
  let display: { data: Buffer; info: sharp.OutputInfo };
  let thumbnail: Buffer;
  try {
    const base = sharp(originalBuffer, { failOn: "none" }).rotate();
    [display, thumbnail] = await Promise.all([
      base
        .clone()
        .resize({
          width: DISPLAY_SIZE,
          height: DISPLAY_SIZE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true }),
      base
        .clone()
        .resize({ width: THUMBNAIL_WIDTH, withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer(),
    ]);
  } catch {
    await deleteGalleryObjects([originalKey]).catch(() => {});
    return error(`No se pudo procesar "${finalName}"`, 422);
  }

  try {
    await Promise.all([
      putGalleryObject(displayKey, display.data, "image/webp"),
      putGalleryObject(thumbnailKey, thumbnail, "image/webp"),
    ]);
  } catch {
    await deleteGalleryObjects([originalKey, displayKey, thumbnailKey]).catch(
      () => {},
    );
    return error("Error al subir la imagen", 502);
  }

  const supabase = await createClient();
  const { error: insertError } = await supabase.from("gallery_photos").insert({
    id,
    gallery_id: gallery.id,
    original_key: originalKey,
    display_key: displayKey,
    thumbnail_key: thumbnailKey,
    file_name: finalName,
    width: display.info.width,
    height: display.info.height,
    display_order: order,
    original_size: originalBuffer.length,
    display_size: display.data.length,
    thumbnail_size: thumbnail.length,
  });

  if (insertError) {
    await deleteGalleryObjects([originalKey, displayKey, thumbnailKey]).catch(
      () => {},
    );
    return error("Error al guardar la foto", 500);
  }

  return NextResponse.json({ id });
}
