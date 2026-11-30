export type CameraChoice = "user" | "environment" | `device:${string}`;

type Track = { stop: () => void };

type StreamLike = { getTracks: () => Track[] } | null | undefined;

export function cameraVideoConstraints(choice: CameraChoice): MediaTrackConstraints {
  const device = choice.startsWith("device:") ? choice.slice(7) : "";
  return {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    ...(device ? { deviceId: { exact: device } } : { facingMode: { ideal: choice } }),
  };
}

export function stopMediaStream(stream: StreamLike) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function cameraErrorMessage(error: unknown) {
  const name = typeof error === "object" && error !== null && "name" in error ? String((error as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera access was blocked. Allow camera access in your browser, then try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found. You can still choose a saved photo.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is busy. Close any other app using it, then try again.";
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return "That camera is not available. Choose another camera and try again.";
  }
  if (name === "SecurityError") {
    return "Camera access requires a secure page. Open Stitchform over HTTPS, or choose a saved photo.";
  }
  if (name === "AbortError") return "The camera stopped before it could start. Try again.";
  return "The camera could not start. Check your browser permission and try again.";
}
