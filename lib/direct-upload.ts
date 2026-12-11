// Client-side: uploads a file straight to R2 with a presigned URL, so the
// photo never passes through a Vercel Function. See lib/r2-direct.ts.

export interface PresignedUpload {
  id: string;
  ext: string;
  url: string;
  headers: Record<string, string>;
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? res.statusText);
  return data as T;
}

// Asks `presignEndpoint` for an upload URL, then PUTs the file to R2.
export async function uploadToR2Direct(
  presignEndpoint: string,
  file: File,
  params: Record<string, unknown>,
): Promise<PresignedUpload> {
  const upload = await postJson<PresignedUpload>(presignEndpoint, {
    ...params,
    fileName: file.name,
    contentType: file.type,
    size: file.size,
  });

  let res: Response;
  try {
    res = await fetch(upload.url, {
      method: "PUT",
      headers: upload.headers,
      body: file,
    });
  } catch {
    // Network error, or the bucket's CORS policy blocked the request
    throw new Error("No se pudo conectar con el almacenamiento");
  }
  if (!res.ok) throw new Error(`El almacenamiento rechazó la subida (${res.status})`);
  return upload;
}
