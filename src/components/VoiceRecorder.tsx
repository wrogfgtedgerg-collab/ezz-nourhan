import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Send, Square, Trash2 } from "lucide-react";

type Props = { onSend: (blob: Blob, seconds: number) => Promise<boolean> };
type RecorderState = "idle" | "recording" | "paused" | "preview";

export default function VoiceRecorder({ onSend }: Props) {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const startRef = useRef(0);
  const accumulatedRef = useRef(0);
  const tickRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function reset() {
    recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
    blobRef.current = null;
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setSeconds(0);
    setState("idle");
    setError("");
  }

  async function start() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("Voice recording isn’t supported by this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      accumulatedRef.current = 0;
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        blobRef.current = blob;
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
        setState("preview");
        stream.getTracks().forEach((track) => track.stop());
        if (tickRef.current) window.clearInterval(tickRef.current);
        tickRef.current = null;
      };
      recorder.start();
      startRef.current = Date.now();
      setState("recording");
      tickRef.current = window.setInterval(() => setSeconds(accumulatedRef.current + Math.floor((Date.now() - startRef.current) / 1000)), 250);
    } catch {
      setError("Microphone access was denied or unavailable. Allow microphone access and try again.");
    }
  }

  function pause() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "recording") return;
    accumulatedRef.current += Math.floor((Date.now() - startRef.current) / 1000);
    recorder.pause();
    setSeconds(accumulatedRef.current);
    setState("paused");
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = null;
  }

  function resume() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "paused") return;
    recorder.resume();
    startRef.current = Date.now();
    setState("recording");
    tickRef.current = window.setInterval(() => setSeconds(accumulatedRef.current + Math.floor((Date.now() - startRef.current) / 1000)), 250);
  }

  function stop() {
    const recorder = recorderRef.current;
    if (!recorder || (recorder.state !== "recording" && recorder.state !== "paused")) return;
    if (recorder.state === "recording") accumulatedRef.current += Math.floor((Date.now() - startRef.current) / 1000);
    setSeconds(accumulatedRef.current);
    recorder.stop();
  }

  async function send() {
    if (!blobRef.current || sending) return;
    setSending(true);
    const success = await onSend(blobRef.current, Math.max(1, seconds));
    setSending(false);
    if (success) reset();
    else setError("Couldn’t send the voice note. It’s still here to retry.");
  }

  const formatted = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return <div className="voice-recorder">
    {state === "idle" ? <button type="button" className="voice-trigger" onClick={() => void start()} aria-label="Record voice message"><Mic size={17} /><span>Voice note</span></button> : <div className="voice-controls">
      {state === "recording" && <span className="recording-dot" />}
      <span className="voice-duration">{formatted}</span>
      {state === "recording" && <button type="button" onClick={pause} aria-label="Pause recording"><Pause size={16} /></button>}
      {state === "paused" && <button type="button" onClick={resume} aria-label="Resume recording"><Play size={16} /></button>}
      {(state === "recording" || state === "paused") && <button type="button" onClick={stop} aria-label="Stop recording"><Square size={15} /></button>}
      {state === "preview" && <audio src={previewUrl} controls preload="metadata" />}
      {state === "preview" && <button type="button" onClick={reset} aria-label="Cancel recording"><Trash2 size={16} /></button>}
      {state === "preview" && <button type="button" onClick={() => void send()} disabled={sending} aria-label="Send voice note"><Send size={16} /></button>}
    </div>}
    {error && <span className="voice-error" role="alert">{error}</span>}
  </div>;
}
