# R2 CORS for direct uploads

Photos are uploaded from the browser straight to R2 with presigned URLs
(`/api/upload-url`, `/api/galleries/upload-url`), so the originals never pass
through a Vercel Function (which would count as Fast Origin Transfer). For the
browser to be allowed to `PUT` to the bucket, the bucket needs a CORS policy.

Cloudflare dashboard → R2 → your bucket → **Settings** → **CORS Policy** → Add:

```json
[
  {
    "AllowedOrigins": [
      "https://YOUR-PRODUCTION-DOMAIN",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type", "Content-Disposition", "Cache-Control"],
    "MaxAgeSeconds": 3600
  }
]
```

Add every origin you upload from (production domain, `*.vercel.app` preview
URLs you use, localhost). Without this, uploads fail with
"No se pudo conectar con el almacenamiento".
