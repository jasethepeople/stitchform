import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, LoaderCircle, RotateCw, X } from "lucide-react";
import { cameraErrorMessage, cameraVideoConstraints, stopMediaStream, type CameraChoice } from "@/lib/camera";

type CameraDialogProps = {
  onCapture: (file: File) => void;
  onClose: () => void;
};

type CameraOption = { deviceId: string; label: string };

export default function CameraDialog({ onCapture, onClose }: CameraDialogProps) {
  const [choice, setChoice] = useState<CameraChoice>("environment");
  const [devices, setDevices] = useState<CameraOption[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<"idle" | "starting" | "ready" | "error">("idle");
  const [message, setMessage] = useState("");
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const requestNumber = useRef(0);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  async function startCamera(nextChoice: CameraChoice) {
    const request = ++requestNumber.current;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setStatus("starting");
    setMessage("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setMessage("Camera access is unavailable in this browser. Choose a saved photo, or use your phone's camera button below.");
      return;
    }

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: cameraVideoConstraints(nextChoice) });
      if (request !== requestNumber.current) {
        stopMediaStream(nextStream);
        return;
      }
      streamRef.current = nextStream;
      setStream(nextStream);
      setStatus("ready");
      try {
        const found = await navigator.mediaDevices.enumerateDevices();
        if (request === requestNumber.current) {
          setDevices(found
            .filter((device) => device.kind === "videoinput")
            .map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Camera ${index + 1}` })));
        }
      } catch {
        setDevices([]);
      }
    } catch (error) {
      if (request !== requestNumber.current) return;
      setStatus("error");
      setMessage(cameraErrorMessage(error));
    }
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      requestNumber.current += 1;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!stream || !videoRef.current) return;
    const video = videoRef.current;
    video.srcObject = stream;
    void video.play().catch(() => setMessage("If the preview stays blank, tap Start camera again."));
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  async function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
      setMessage("The camera is still starting. Wait for the preview, then take the photo.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setMessage("This browser could not prepare the photo. Use the phone camera button or choose a saved photo instead.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setMessage("This browser could not prepare the photo. Use the phone camera button or choose a saved photo instead.");
        return;
      }
      onCapture(new File([blob], `stitchform-${Date.now()}.jpg`, { type: "image/jpeg" }));
      onClose();
    }, "image/jpeg", 0.92);
  }

  function chooseFallback(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) {
      onCapture(file);
      onClose();
    }
  }

  return (
    <div className="camera-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="camera-dialog" role="dialog" aria-modal="true" aria-labelledby="camera-title">
        <div className="camera-dialog-header">
          <div><p className="eyebrow">Camera access is only used for this photo</p><h2 id="camera-title">Take a photo</h2></div>
          <button className="button button-icon camera-close" aria-label="Close camera" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="camera-stage">
          {stream ? <video ref={videoRef} autoPlay muted playsInline /> : <div className="camera-placeholder"><Camera size={30} /><span>{status === "starting" ? "Waiting for camera permission…" : "The camera preview will appear here"}</span></div>}
          {status === "starting" ? <div className="camera-status"><LoaderCircle className="spin" size={17} /> Allow camera access if your browser asks.</div> : null}
          {message ? <p className="camera-message" role={status === "error" ? "alert" : "status"}>{message}</p> : null}
        </div>
        <div className="camera-controls">
          <label className="camera-choice-label" htmlFor="camera-choice">Camera</label>
          <select id="camera-choice" value={choice} onChange={(event) => {
            const nextChoice = event.currentTarget.value as CameraChoice;
            setChoice(nextChoice);
            void startCamera(nextChoice);
          }}>
            <option value="environment">Back camera</option>
            <option value="user">Front camera</option>
            {devices.map((device) => <option key={device.deviceId} value={`device:${device.deviceId}`}>{device.label}</option>)}
          </select>
          <button className="button button-outline" onClick={() => void startCamera(choice)} disabled={status === "starting"}>
            <RotateCw size={16} /> {status === "idle" ? "Start camera" : "Restart camera"}
          </button>
          <button className="button button-primary camera-capture" onClick={() => void capturePhoto()} disabled={status !== "ready"}>
            <Camera size={16} /> Use this photo
          </button>
          <label className="button button-soft camera-fallback">
            <input type="file" accept="image/*" capture="environment" onChange={chooseFallback} />
            Choose a photo or use the phone camera
          </label>
        </div>
      </section>
    </div>
  );
}
