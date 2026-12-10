"use client";

import { useEffect, useRef, useState } from "react";
import { CameraIcon, RefreshIcon } from "./icons";
import { useFormState } from "./form";

/**
 * Captures a live selfie from the camera (no file upload, so it cannot be an
 * old photo from the gallery) and puts it in a hidden form field. The image
 * goes to the verification provider and is not stored by PaySplit.
 */
export function SelfieCapture({ name, onCapture }: { name: string; onCapture?: (captured: boolean) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<"idle" | "live" | "captured">("idle");
  const [image, setImage] = useState("");
  const [problem, setProblem] = useState("");
  const fieldError = useFormState().state.fieldErrors?.[name];

  const stop = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };
  useEffect(() => stop, []);
  /** The blurred backdrop shows the same stream. */
  const attach = (el: HTMLVideoElement | null) => {
    if (el && streamRef.current && el.srcObject !== streamRef.current) el.srcObject = streamRef.current;
  };

  async function start() {
    setProblem("");
    onCapture?.(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      streamRef.current = stream;
      setPhase("live");
      // The <video> mounts on this render; attach on the next frame.
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    } catch {
      setProblem("We could not access your camera. Allow camera access for this site in your browser, then try again.");
    }
  }

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const scale = Math.min(1, 640 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    setImage(canvas.toDataURL("image/jpeg", 0.85));
    setPhase("captured");
    onCapture?.(true);
    stop();
  }

  return (
    <fieldset>
      <legend className="sr-only">Selfie (liveness check)</legend>
      <input type="hidden" name={name} value={image} />
      <div className="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-md bg-[linear-gradient(135deg,#f4f6f8,#e9edf1)]">
        {phase === "live" && <video ref={attach} autoPlay playsInline muted className="absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-40 blur-sm" aria-hidden />}
        {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL, not a remote image */}
        {phase === "captured" && <img src={image} alt="" aria-hidden className="absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-40 blur-sm" />}

        {/* The oval guide: the sharp image shows only inside it. */}
        <div className={`relative flex h-52 w-40 items-center justify-center overflow-hidden rounded-[50%] border-4 bg-white/60 ${phase === "captured" ? "border-[#0f9523]" : "border-brand-500"}`}>
          {phase === "idle" && (
            <span className="flex flex-col items-center gap-2 px-4 text-center text-xs text-muted">
              <CameraIcon size={28} />
              Face the camera in good light, without glasses or a hat.
            </span>
          )}
          {phase === "live" && <video ref={videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" aria-label="Camera preview" />}
          {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL, not a remote image */}
          {phase === "captured" && <img src={image} alt="Your captured selfie" className="h-full w-full -scale-x-100 object-cover" />}
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-ink">{phase === "captured" ? "Looks good. Retake it if your face is not clear." : "Position your face inside the oval"}</p>
      <div className="mt-3 flex justify-center">
        {phase === "idle" && <button type="button" className="btn btn-secondary h-10" onClick={start}><CameraIcon size={16} /> Turn on camera</button>}
        {phase === "live" && <button type="button" className="btn btn-primary h-10 w-full" onClick={capture}>Take shot</button>}
        {phase === "captured" && <button type="button" className="btn btn-secondary h-10" onClick={start}><RefreshIcon size={14} /> Retake</button>}
      </div>
      <p className="mt-1 text-center text-xs font-medium text-red-700" role="alert">
        {problem || fieldError}
      </p>
    </fieldset>
  );
}
