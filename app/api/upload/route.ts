import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import { deleteR2Object, uploadToR2 } from "@/lib/r2";
import { getObjectBuffer, isUploadExt, isUploadId } from "@/lib/r2-direct";

sharp.cache(false);

export const maxDuration = 60;

export const dynamic = "force-dynamic";

// Step 2 of an event photo upload, after the browser PUT the original to R2
// with the URL from /api/upload-url. Only a small JSON body arrives here: the
// original is read from R2, so it never counts as Fast Origin Transfer.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createClient();

  // Require authenticated session (JWT verified locally, no Auth server call)
  const { data: auth } = await supabase.auth.getClaims();

  if (!auth?.claims) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const { slug, id, ext, name, order: orderRaw } = body ?? {};

  if (
    typeof slug !== "string" ||
    !slug ||
    !isUploadId(id) ||
    !isUploadExt(ext)
  ) {
    return NextResponse.json(
      { error: "Parámetros inválidos" },
      { status: 400 },
    );
  }

  const order = typeof orderRaw === "number" ? Math.trunc(orderRaw) : 0;

  // Original filename without extension
  const originalName =
    typeof name === "string" && name ? name.replace(/\.[^.]+$/, "") : null;

  // Validate slug belongs to an existing event (prevents unauthorized uploads)
  const { data: eventRow, error: eventError } = await supabase
    .from("events")
    .select("slug")
    .eq("slug", slug)
    .single();

  if (eventError || !eventRow) {
    return NextResponse.json(
      { error: "Evento no encontrado" },
      { status: 404 },
    );
  }

  const originalKey = `events/${slug}/originals/${id}.${ext}`;
  const thumbnailKey = `events/${slug}/thumbnails/${id}.webp`;

  const originalBuffer = await getObjectBuffer(originalKey);
  if (!originalBuffer) {
    return NextResponse.json(
      { error: "No se encontró la imagen subida" },
      { status: 404 },
    );
  }

  // Generate thumbnail with Sharp (600px wide, WebP, quality 80)
  let thumbnailBuffer: Buffer;
  try {
    thumbnailBuffer = await sharp(originalBuffer)
      .resize({ width: 600, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    await deleteR2Object(originalKey).catch(() => {});
    return NextResponse.json(
      { error: "Error al procesar la imagen" },
      { status: 422 },
    );
  }

  // The original is already in R2; upload the thumbnail
  try {
    await uploadToR2(thumbnailKey, thumbnailBuffer, "image/webp");
  } catch {
    return NextResponse.json(
      { error: "Error al subir la imagen" },
      { status: 502 },
    );
  }

  // Insert record into Supabase photos table
  const { data: photoRow, error: insertError } = await supabase
    .from("photos")
    .insert({
      id,
      event_slug: slug,
      original_key: originalKey,
      thumbnail_key: thumbnailKey,
      display_order: order,
      name: originalName,
      original_size: originalBuffer.length,
      thumbnail_size: thumbnailBuffer.length,
    })
    .select("id, original_key, thumbnail_key, display_order")
    .single();

  if (insertError) {
    return NextResponse.json(
      { error: "Error al guardar la foto" },
      { status: 500 },
    );
  }

  const publicUrl = process.env.R2_PUBLIC_URL!;
  return NextResponse.json({
    id: photoRow.id,
    originalUrl: `${publicUrl}/${photoRow.original_key}`,
    thumbnailUrl: `${publicUrl}/${photoRow.thumbnail_key}`,
    alt: `Foto ${order + 1}`,
  });
}
