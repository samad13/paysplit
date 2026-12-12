"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { initialFormState, type FormState } from "@/lib/form";

type PhotoAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Longest side sent to the server. The server crops and resizes again; this only keeps uploads small. */
const UPLOAD_EDGE = 1024;

/**
 * Shrinks a photo in the browser before upload, so phone photos fit the
 * server-action size limit. Anything the browser cannot decode (HEIC on some
 * browsers, say) is sent as it is, and the server explains if it cannot read it.
 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, UPLOAD_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    return blob ?? file;
  } catch {
    return file;
  }
}

/**
 * "Change profile photo" on a settings profile card, with "Remove photo" once
 * one is set. The actions decide whose photo it is (customer or admin).
 */
export function PhotoUpload({ hasPhoto, uploadAction, removeAction }: { hasPhoto: boolean; uploadAction: PhotoAction; removeAction: PhotoAction }) {
  const input = useRef<HTMLInputElement>(null);
  const [uploaded, upload, uploading] = useActionState(uploadAction, initialFormState);
  const [removed, remove, removing] = useActionState(removeAction, initialFormState);
  const [last, setLast] = useState<"upload" | "remove">("upload");
  const busy = uploading || removing;
  const result = last === "remove" ? removed : uploaded;

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // choosing the same file again should still upload
    if (!file) return;
    const data = new FormData();
    data.set("photo", await shrink(file), "photo.jpg");
    setLast("upload");
    startTransition(() => upload(data));
  }

  return (
    <div className="mt-4">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={onChange} />
      <button type="button" className="btn btn-outline h-11 w-full" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
        {uploading ? "Uploading..." : "Change profile photo"}
      </button>
      <div className="mt-2 flex min-h-5 items-center justify-between gap-2 text-xs">
        <span role={result.error ? "alert" : "status"} className={result.error ? "text-red-700" : "text-brand-700"}>
          {result.error ?? result.message}
        </span>
        {hasPhoto && (
          <button type="button" className="link shrink-0 cursor-pointer disabled:opacity-50" disabled={busy} onClick={() => {
              setLast("remove");
              startTransition(() => remove(new FormData()));
            }}>
            {removing ? "Removing..." : "Remove photo"}
          </button>
        )}
      </div>
    </div>
  );
}
