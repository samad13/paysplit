"use client";

import { useEffect, useRef, useState } from "react";
import { useFormState } from "./form";

/**
 * Captures a live selfie from the camera (no file upload, so it cannot be an
 * old photo from the gallery) and puts it in a hidden form field. The image
 * goes to the verification provider and is not stored by PaySplit.
 */
export function SelfieCapture({ name }: { name: string }) {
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

  async function start() {
    setProblem("");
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
    stop();
  }

  return (
    <fieldset>
      <legend className="label">Selfie (liveness check)</legend>
      <input type="hidden" name={name} value={image} />
      <div className="flex aspect-[4/3] w-full max-w-sm items-center justify-center overflow-hidden rounded-lg border border-line bg-canvas">
        {phase === "idle" && <p className="px-6 text-center text-sm text-muted">Face the camera in good light, without glasses or a hat.</p>}
        {phase === "live" && <video ref={videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" aria-label="Camera preview" />}
        {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL, not a remote image */}
        {phase === "captured" && <img src={image} alt="Your captured selfie" className="h-full w-full -scale-x-100 object-cover" />}
      </div>
      <div className="mt-2 flex gap-2">
        {phase === "idle" && <button type="button" className="btn btn-secondary btn-sm" onClick={start}>Turn on camera</button>}
        {phase === "live" && <button type="button" className="btn btn-primary btn-sm" onClick={capture}>Take selfie</button>}
        {phase === "captured" && <button type="button" className="btn btn-secondary btn-sm" onClick={start}>Retake</button>}
      </div>
      <p className="mt-1 text-xs font-medium text-red-700" role="alert">
        {problem || fieldError}
      </p>
    </fieldset>
  );
}
