import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isUploadSize, MIME_TO_EXT, presignUpload } from "@/lib/r2-direct";

export const dynamic = "force-dynamic";

// Step 1 of an event photo upload: returns a presigned URL so the browser can
// PUT the original straight to R2. Step 2 is POST /api/upload.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createClient();

  // Require authenticated session (JWT verified locally, no Auth server call)
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const { slug, contentType, size } = body ?? {};

  if (typeof slug !== "string" || !slug || !isUploadSize(size)) {
    return NextResponse.json(
      { error: "Parámetros inválidos" },
      { status: 400 },
    );
  }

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

  const type =
    typeof contentType === "string" && contentType ? contentType : "image/jpeg";
  const ext = MIME_TO_EXT[type] ?? "jpg";
  const id = crypto.randomUUID();

  const upload = await presignUpload({
    key: `events/${slug}/originals/${id}.${ext}`,
    contentType: type,
    size,
  });

  return NextResponse.json({ id, ext, ...upload });
}
