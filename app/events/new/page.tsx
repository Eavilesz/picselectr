"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { EventType, EventLanguage } from "../types";
import { addStoredProduct } from "../store";
import SemanticSearchToggle from "@/components/SemanticSearchToggle";
import EventLanguagePicker from "@/components/EventLanguagePicker";
import { indexEventPhotos } from "../indexing";
import { postJson, uploadToR2Direct } from "@/lib/direct-upload";

const EVENT_OPTIONS: { value: EventType; label: string }[] = [
  { value: "wedding", label: "Boda" },
  { value: "quinceañera", label: "Quinceañera" },
  { value: "birthday", label: "Cumpleaños" },
  { value: "photobooth", label: "Sesión de fotos" },
  { value: "other", label: "Otro" },
];

function generateSlug(): string {
  return Math.random().toString(36).slice(2, 8);
}

export default function NewProductPage() {
  const [eventType, setEventType] = useState<EventType>("wedding");
  const [selectionMode, setSelectionMode] = useState<
    "digital" | "album" | "both"
  >("digital");
  const [name1, setName1] = useState("");
  const [name2, setName2] = useState("");
  const [deadline, setDeadline] = useState("");
  const [photoLimit, setPhotoLimit] = useState<number | "">(50);
  const [albumLimit, setAlbumLimit] = useState<number | "">(20);
  const [pin] = useState<string>(() =>
    typeof window === "undefined"
      ? ""
      : String(Math.floor(1000 + Math.random() * 9000)),
  );
  const [customEventLabel, setCustomEventLabel] = useState("");
  const [semanticSearchEnabled, setSemanticSearchEnabled] = useState(false);
  const [language, setLanguage] = useState<EventLanguage>("es");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const clientName =
    eventType === "wedding"
      ? [name1.trim(), name2.trim()].filter(Boolean).join(" & ")
      : name1.trim();

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!clientName) e.name = "El nombre es requerido.";
    if (!deadline) e.deadline = "La fecha límite es requerida.";
    if (eventType === "other" && !customEventLabel.trim())
      e.customEventLabel = "Escribe el nombre del evento.";
    if (selectedFiles.length === 0)
      e.files = "Debes agregar al menos una foto.";
    if (selectionMode !== "album") {
      if (!photoLimit || Number(photoLimit) < 1)
        e.photoLimit = "Ingresa un límite válido.";
    }
    if (selectionMode !== "digital") {
      if (!albumLimit || Number(albumLimit) < 1)
        e.albumLimit = "Ingresa un límite válido.";
      if (
        selectionMode === "both" &&
        albumLimit !== "" &&
        photoLimit !== "" &&
        Number(albumLimit) >= Number(photoLimit)
      )
        e.albumLimit = `Debe ser menor que ${photoLimit} (fotos digitales).`;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    setSelectedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      return [...prev, ...files.filter((f) => !existingNames.has(f.name))];
    });
    // reset input so the same files can be re-added after removal
    e.target.value = "";
  }

  async function uploadFilesToR2(slug: string): Promise<void> {
    const total = selectedFiles.length;
    for (let i = 0; i < total; i++) {
      const file = selectedFiles[i];
      setUploadProgress(`Subiendo foto ${i + 1} de ${total}...`);

      try {
        // The original goes straight to R2; only metadata reaches our API
        const { id, ext } = await uploadToR2Direct("/api/upload-url", file, {
          slug,
        });
        await postJson("/api/upload", {
          slug,
          id,
          ext,
          name: file.name,
          order: i,
        });
      } catch (err) {
        throw new Error(
          `Error subiendo "${file.name}": ${err instanceof Error ? err.message : "Error desconocido"}`,
        );
      }
    }
    setUploadProgress(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pin || !validate()) return;

    const slug = generateSlug();
    setSubmitting(true);
    try {
      // Create the event row FIRST so the upload route can find it
      await addStoredProduct({
        id: slug,
        slug,
        name: clientName,
        eventType,
        deadline: deadline || null,
        photoLimit: selectionMode !== "album" ? Number(photoLimit) : null,
        albumLimit: selectionMode !== "digital" ? Number(albumLimit) : null,
        isReady: false,
        selected: 0,
        pin,
        customEventLabel:
          eventType === "other" ? customEventLabel.trim() : null,
        semanticSearchEnabled,
        language,
      });
      if (selectedFiles.length > 0) {
        await uploadFilesToR2(slug);
      }
    } catch (err) {
      setSubmitting(false);
      setUploadProgress(null);
      setErrors({
        form:
          err instanceof Error
            ? err.message
            : "Error al crear el evento. Intenta de nuevo.",
      });
      return;
    }

    // The event already exists with its photos, so indexing problems don't
    // block creation: the event page shows what's left and can resume it.
    if (semanticSearchEnabled && selectedFiles.length > 0) {
      await indexEventPhotos(slug, (done, total, waiting) =>
        setUploadProgress(
          waiting
            ? `Esperando límite del servicio (${done} de ${total})...`
            : `Indexando fotos ${done} de ${total}...`,
        ),
      );
      setUploadProgress(null);
    }

    setSubmitting(false);
    window.location.href = `/events/${slug}`;
  }

  return (
    <div className="max-w-2xl mx-auto px-6 py-10">
      {/* Breadcrumb */}
      <div className="flex items-center gap-3 mb-8">
        <Link
          href="/events"
          className="text-xs text-neutral-500 hover:text-neutral-200 transition-colors"
        >
          ← Eventos
        </Link>
        <span className="text-white/15">/</span>
        <span className="text-xs text-neutral-300 font-medium">
          Nuevo evento
        </span>
      </div>

      <div className="mb-8">
        <p className="text-[10px] tracking-[0.3em] uppercase text-neutral-500 mb-1">
          Admin
        </p>
        <h1 className="text-2xl font-medium text-white">Nuevo evento</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Event type */}
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
            Tipo de evento
          </p>
          <div className="flex flex-wrap gap-2">
            {EVENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setEventType(opt.value)}
                className={`text-xs tracking-[0.15em] uppercase px-4 py-2 border transition-colors ${
                  eventType === opt.value
                    ? "border-white/40 bg-white/10 text-white"
                    : "border-white/10 text-neutral-500 hover:border-white/20 hover:text-neutral-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {eventType === "other" && (
            <div className="mt-3">
              <input
                type="text"
                value={customEventLabel}
                onChange={(e) => setCustomEventLabel(e.target.value)}
                placeholder="Ej: El bautizo, La graduación..."
                className="w-full bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-white/30"
              />
              {errors.customEventLabel && (
                <p className="mt-1.5 text-xs text-rose-400">
                  {errors.customEventLabel}
                </p>
              )}
            </div>
          )}
        </div>
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
            {eventType === "wedding" ? "Nombres" : "Nombre del cliente"}
          </p>
          {eventType === "wedding" ? (
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={name1}
                onChange={(e) => setName1(e.target.value)}
                placeholder="María"
                className="flex-1 bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-white/30"
              />
              <span className="text-neutral-500 text-sm">&</span>
              <input
                type="text"
                value={name2}
                onChange={(e) => setName2(e.target.value)}
                placeholder="Juan"
                className="flex-1 bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-white/30"
              />
            </div>
          ) : (
            <input
              type="text"
              value={name1}
              onChange={(e) => setName1(e.target.value)}
              placeholder="Nombre del cliente"
              className="w-full bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-white/30"
            />
          )}
          {errors.name && (
            <p className="mt-1.5 text-xs text-rose-400">{errors.name}</p>
          )}
        </div>

        {/* Selection mode */}
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
            Tipo de selección
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "digital", label: "Solo digital" },
                { value: "album", label: "Solo álbum" },
                { value: "both", label: "Digital + álbum" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectionMode(opt.value)}
                className={`text-xs tracking-[0.15em] uppercase px-4 py-2 border transition-colors ${
                  selectionMode === opt.value
                    ? "border-white/40 bg-white/10 text-white"
                    : "border-white/10 text-neutral-500 hover:border-white/20 hover:text-neutral-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Deadline */}
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
            Fecha límite
          </p>
          <input
            type="date"
            value={deadline}
            min={new Date().toISOString().split("T")[0]}
            onChange={(e) => setDeadline(e.target.value)}
            className="bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-white/30 scheme-dark"
          />
          {errors.deadline && (
            <p className="mt-1.5 text-xs text-rose-400">{errors.deadline}</p>
          )}
        </div>

        {/* Photo limit */}
        {selectionMode !== "album" && (
          <div>
            <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
              Límite de fotos digitales
            </p>
            <input
              type="number"
              min={1}
              value={photoLimit}
              onChange={(e) =>
                setPhotoLimit(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-28 bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-white/30 tabular-nums"
            />
            {errors.photoLimit && (
              <p className="mt-1.5 text-xs text-rose-400">
                {errors.photoLimit}
              </p>
            )}
          </div>
        )}

        {/* Album limit */}
        {selectionMode !== "digital" && (
          <div>
            <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
              Límite de fotos de álbum
            </p>
            <input
              type="number"
              min={1}
              value={albumLimit}
              onChange={(e) =>
                setAlbumLimit(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-28 bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-white/30 tabular-nums"
            />
            {selectionMode === "both" && photoLimit !== "" && (
              <p className="mt-1.5 text-xs text-neutral-600">
                Debe ser menor que {photoLimit}
              </p>
            )}
            {errors.albumLimit && (
              <p className="mt-1.5 text-xs text-rose-400">
                {errors.albumLimit}
              </p>
            )}
          </div>
        )}

        <SemanticSearchToggle
          enabled={semanticSearchEnabled}
          onChange={setSemanticSearchEnabled}
        />

        <EventLanguagePicker value={language} onChange={setLanguage} />

        {/* PIN */}
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
            PIN de acceso
          </p>
          <p
            suppressHydrationWarning
            className="text-2xl font-light text-white tabular-nums tracking-widest"
          >
            {pin || "····"}
          </p>
          <p className="mt-1.5 text-xs text-neutral-600">
            Generado automáticamente. El cliente necesitará este PIN para
            acceder.
          </p>
        </div>

        {/* Photo upload */}
        <div>
          <p className="text-[10px] tracking-[0.2em] uppercase text-neutral-500 mb-3">
            Fotos del evento
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs tracking-[0.15em] uppercase px-4 py-2 border border-white/10 text-neutral-500 hover:border-white/20 hover:text-neutral-300 transition-colors"
          >
            + Agregar fotos
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
          <p className="mt-2 text-xs text-neutral-600">
            {selectedFiles.length === 0
              ? "Sin fotos seleccionadas"
              : `${selectedFiles.length} foto${selectedFiles.length !== 1 ? "s" : ""} seleccionada${selectedFiles.length !== 1 ? "s" : ""}`}
          </p>
          {errors.files && (
            <p className="mt-1.5 text-xs text-rose-400">{errors.files}</p>
          )}
        </div>

        {/* Submit */}
        <div className="pt-2 flex items-center gap-4">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 bg-neutral-700 text-neutral-200 text-xs tracking-[0.15em] uppercase px-6 py-3 hover:bg-neutral-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting && (
              <svg
                className="w-3.5 h-3.5 animate-spin"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v8H4z"
                />
              </svg>
            )}
            {uploadProgress ?? (submitting ? "Creando..." : "Crear evento")}
          </button>
          {!submitting && (
            <Link
              href="/events"
              className="text-xs text-neutral-500 hover:text-neutral-300 transition-colors"
            >
              Cancelar
            </Link>
          )}
          {errors.form && (
            <p className="text-xs text-rose-400">{errors.form}</p>
          )}
        </div>
      </form>
    </div>
  );
}
