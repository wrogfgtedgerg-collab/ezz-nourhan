import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, RotateCcw, Send, Square, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Person } from "@/pages/Index";

type VoiceRow = { id: string; sender_id: "ezz" | "nourhan"; sender_name: Person; content: string; created_at: string; read_at: string | null; audio_path: string | null; duration_seconds: number | null };
const secondsLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const waveform = [5, 9, 13, 7, 17, 10, 20, 12, 6, 15, 22, 11, 8, 18, 10, 6, 16, 12, 20, 7, 14, 9, 18, 6, 12, 16, 8, 20, 10, 6, 13, 17, 8, 14, 5, 11];

export function VoiceMessagePlayer({ src, duration }: { src: string; duration: number }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setProgress(audio.currentTime);
    const onEnd = () => { setPlaying(false); setProgress(0); };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnd);
    return () => { audio.removeEventListener("timeupdate", onTime); audio.removeEventListener("ended", onEnd); };
  }, []);
  async function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) { try { await audio.play(); setPlaying(true); } catch { toast.error("This voice note couldn’t play right now."); } }
    else { audio.pause(); setPlaying(false); }
  }
  function setRate() {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }
  return <div className="voice-player"><audio ref={audioRef} src={src} preload="metadata" /><button className="voice-play" onClick={() => void toggle()} aria-label={playing ? "Pause voice message" : "Play voice message"}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button><input className="voice-progress" type="range" min="0" max={duration || 1} value={Math.min(progress, duration || 0)} onChange={(event) => { const time = Number(event.target.value); if (audioRef.current) audioRef.current.currentTime = time; setProgress(time); }} aria-label="Seek voice message"/><div className="voice-wave" aria-hidden="true">{waveform.map((height, index) => <i key={index} style={{ height: `${height}px`, opacity: index < progress / Math.max(1, duration) * waveform.length ? 1 : .5 }} />)}</div><span className="voice-time">{secondsLabel(Math.round(progress || duration))}</span><button className="voice-speed" onClick={setRate}>{speed}×</button></div>;
}

export default function VoiceNoteComposer({ person, onSent }: { person: Person; onSent: (message: VoiceRow, signedUrl: string) => void }) {
  const [mode, setMode] = useState<"idle" | "recording" | "paused" | "review" | "uploading">("idle");
  const [seconds, setSeconds] = useState(0);
  const [previewUrl, setPreviewUrl] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    if (timerRef.current !== undefined) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function runClock() {
    if (timerRef.current !== undefined) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => setSeconds((current) => current + 1), 1000);
  }
  function stopClock() {
    if (timerRef.current !== undefined) window.clearInterval(timerRef.current);
    timerRef.current = undefined;
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast.error("Voice recording isn’t supported by this browser."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelRef.current = false;
      setSeconds(0);
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (!cancelRef.current) {
          const recorded = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
          setBlob(recorded);
          setPreviewUrl(URL.createObjectURL(recorded));
          setMode("review");
        }
      };
      recorder.start();
      setMode("recording");
      runClock();
    } catch {
      toast.error("Microphone permission is needed to record a voice message.");
    }
  }
  function pauseOrResume() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.state === "recording") { recorder.pause(); stopClock(); setMode("paused"); }
    else if (recorder.state === "paused") { recorder.resume(); runClock(); setMode("recording"); }
  }
  function stop() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopClock();
  }
  function cancel() {
    cancelRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopClock();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(""); setBlob(null); setMode("idle"); setSeconds(0);
  }
  async function upload() {
    if (!blob || mode === "uploading") return;
    if (blob.size > 20 * 1024 * 1024) { toast.error("That recording is too large. Please keep it under 20 MB."); return; }
    setMode("uploading");
    const senderId = person === "Ezz" ? "ezz" : "nourhan";
    const type = blob.type.split(";")[0] || "audio/webm";
    const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("mpeg") ? "mp3" : "webm";
    const path = `${senderId}/${crypto.randomUUID()}.${extension}`;
    const uploaded = await supabase.storage.from("couple-voice").upload(path, blob, { contentType: type, upsert: false });
    if (uploaded.error) { toast.error("The voice message couldn’t upload. Check your connection and try again."); setMode("review"); return; }
    const inserted = await supabase.from("private_chat_messages").insert({ sender_id: senderId, sender_name: person, content: "Voice message", audio_path: path, duration_seconds: seconds }).select("id,sender_id,sender_name,content,created_at,read_at,audio_path,duration_seconds").single();
    if (inserted.error || !inserted.data) {
      await supabase.storage.from("couple-voice").remove([path]);
      toast.error("The voice message couldn’t be saved."); setMode("review"); return;
    }
    const signed = await supabase.storage.from("couple-voice").createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signed.error || !signed.data) toast.error("The message was saved, but its preview link couldn’t be opened.");
    else onSent(inserted.data as VoiceRow, signed.data.signedUrl);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(""); setBlob(null); setMode("idle"); setSeconds(0);
  }

  if (mode === "idle") return <button type="button" className="record-voice-button" onClick={() => void start()} aria-label="Record a voice message"><Mic size={16} /></button>;
  return <div className="voice-recorder-panel"><div className="recorder-status"><span className={`record-dot ${mode === "recording" ? "recording" : ""}`} />{mode === "recording" ? "Recording" : mode === "paused" ? "Paused" : mode === "review" ? "Preview before sending" : "Uploading voice note…"}<b>{secondsLabel(seconds)}</b></div>{previewUrl ? <audio className="voice-preview" controls src={previewUrl} /> : <div className="recorder-wave" aria-hidden="true">{waveform.slice(0, 26).map((height, index) => <i key={index} style={{ height: `${Math.max(5, height - 3)}px` }} />)}</div>}<div className="recorder-actions">{(mode === "recording" || mode === "paused") && <><button type="button" onClick={pauseOrResume}>{mode === "recording" ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Resume</>}</button><button type="button" onClick={stop}><Square size={13} fill="currentColor" /> Stop</button></>}{mode === "review" && <button type="button" className="send-voice-button" onClick={() => void upload()}><Send size={14} /> Send voice note</button>}{mode !== "uploading" && <button type="button" onClick={cancel} aria-label="Cancel voice message">{mode === "review" ? <><RotateCcw size={14} /> Record again</> : <><X size={14} /> Cancel</>}</button>}</div></div>;
}
