import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, CheckCheck, Heart, LockKeyhole, MessageCircleHeart, Send, Trash2, Wifi, WifiOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SharedFeatures from "@/components/SharedFeatures";
import VoiceRecorder from "@/components/VoiceRecorder";
import { Person, readPerson } from "./Index";
import "./chat.css";

type Message = { id: string; sender_id: "ezz" | "nourhan"; sender_name: Person; content: string; created_at: string; read_at: string | null; audio_path: string | null; duration_seconds: number | null; audio_url?: string };
const idOf = (name: Person) => name === "Ezz" ? "ezz" : "nourhan";
const timeOf = (value: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));

async function hydrateMessage(row: Omit<Message, "audio_url">): Promise<Message> {
  if (!row.audio_path) return row;
  const { data } = await supabase.storage.from("couple-voice-notes").createSignedUrl(row.audio_path, 60 * 60 * 24 * 7);
  return { ...row, audio_url: data?.signedUrl };
}

function VoiceMessage({ url, duration }: { url?: string; duration: number | null }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [speed, setSpeed] = useState(1);
  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = speed; }, [speed, url]);
  return <div className="voice-message-player"><div className="voice-wave" aria-hidden="true">{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ height: `${8 + ((index * 17 + 7) % 20)}px` }} />)}</div><audio ref={audioRef} controls preload="metadata" src={url} /><div className="voice-message-meta"><span>{duration ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}` : "Voice note"}</span><select aria-label="Playback speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value={1}>1×</option><option value={1.25}>1.25×</option><option value={1.5}>1.5×</option><option value={2}>2×</option></select></div></div>;
}

export default function Chat() {
  const person = readPerson();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [otherOnline, setOtherOnline] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState("");
  const [notifications, setNotifications] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const updateOnline = () => setIsOffline(!navigator.onLine);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => { window.removeEventListener("online", updateOnline); window.removeEventListener("offline", updateOnline); };
  }, []);

  useEffect(() => {
    if (!person) return;
    let alive = true;
    const ownId = idOf(person);
    const otherId = ownId === "ezz" ? "nourhan" : "ezz";
    const channel = supabase.channel("ezz-nourhan-room", { config: { presence: { key: ownId }, broadcast: { self: false } } });
    channelRef.current = channel;
    const syncPresence = () => setOtherOnline(Boolean(channel.presenceState()[otherId]?.length));
    supabase.from("private_chat_messages").select("id,sender_id,sender_name,content,created_at,read_at,audio_path,duration_seconds").order("created_at", { ascending: true }).limit(500).then(async ({ data, error: loadError }) => {
      if (!alive) return;
      if (loadError) setError("Couldn’t load the conversation. Check your connection and try again.");
      else {
        const hydrated = await Promise.all(((data ?? []) as Omit<Message, "audio_url">[]).map(hydrateMessage));
        if (!alive) return;
        setMessages(hydrated);
        const unread = (data ?? []).filter((message) => message.sender_id !== ownId && !message.read_at).map((message) => message.id);
        if (unread.length) void supabase.from("private_chat_messages").update({ read_at: new Date().toISOString() }).in("id", unread);
      }
      setLoading(false);
    });

    channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "private_chat_messages" }, async (payload) => {
      const incoming = await hydrateMessage(payload.new as Omit<Message, "audio_url">);
      setMessages((current) => current.some((message) => message.id === incoming.id) ? current : [...current, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at)));
      if (incoming.sender_id !== ownId) {
        void supabase.from("private_chat_messages").update({ read_at: new Date().toISOString() }).eq("id", incoming.id).is("read_at", null);
        if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") new Notification(`${incoming.sender_name} sent a message`, { body: incoming.audio_path ? "A voice note" : incoming.content });
      }
    }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "private_chat_messages" }, (payload) => {
      setMessages((current) => current.map((message) => message.id === (payload.new as Message).id ? { ...message, ...(payload.new as Message) } : message));
    }).on("postgres_changes", { event: "DELETE", schema: "public", table: "private_chat_messages" }, (payload) => {
      setMessages((current) => current.filter((message) => message.id !== (payload.old as Message).id));
    }).on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload.sender !== ownId) {
        setTyping(Boolean(payload.active));
        if (typingTimeout.current) clearTimeout(typingTimeout.current);
        if (payload.active) typingTimeout.current = setTimeout(() => setTyping(false), 2200);
      }
    }).on("presence", { event: "sync" }, syncPresence).subscribe(async (status) => {
      setConnected(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") { await channel.track({ name: person, online_at: new Date().toISOString() }); syncPresence(); }
    });
    return () => { alive = false; if (typingTimeout.current) clearTimeout(typingTimeout.current); channelRef.current = null; void supabase.removeChannel(channel); };
  }, [person]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, typing]);
  if (!person) return <Navigate to="/" replace />;
  const ownId = idOf(person);

  async function insertMessage(content: string, audioPath: string | null = null, duration: number | null = null) {
    const { data, error: insertError } = await supabase.from("private_chat_messages").insert({ sender_id: ownId, sender_name: person, content, audio_path: audioPath, duration_seconds: duration }).select("id,sender_id,sender_name,content,created_at,read_at,audio_path,duration_seconds").single();
    if (insertError || !data) return false;
    const hydrated = await hydrateMessage(data as Omit<Message, "audio_url">);
    setMessages((current) => current.some((message) => message.id === hydrated.id) ? current : [...current, hydrated]);
    return true;
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sending || content.length > 4000 || !connected || isOffline) return;
    setSending(true);
    setError("");
    const success = await insertMessage(content);
    if (success) { setDraft(""); void channelRef.current?.send({ type: "broadcast", event: "typing", payload: { sender: ownId, active: false } }); }
    else setError("Your message couldn’t be sent. Please try again.");
    setSending(false);
  }

  async function sendVoice(blob: Blob, duration: number) {
    if (!connected || isOffline) { setError("Connect to the internet before sending a voice note."); return false; }
    const path = `${ownId}/${crypto.randomUUID()}.${blob.type.includes("mp4") ? "m4a" : "webm"}`;
    const { error: uploadError } = await supabase.storage.from("couple-voice-notes").upload(path, blob, { contentType: blob.type, upsert: false });
    if (uploadError) { setError("The voice note couldn’t upload. Please try again."); return false; }
    const saved = await insertMessage("Voice message", path, duration);
    if (!saved) { await supabase.storage.from("couple-voice-notes").remove([path]); setError("The voice note couldn’t be saved. Please retry."); return false; }
    setError("");
    return true;
  }

  function updateDraft(value: string) {
    setDraft(value.slice(0, 4000));
    void channelRef.current?.send({ type: "broadcast", event: "typing", payload: { sender: ownId, active: Boolean(value.trim()) } });
  }

  async function deleteMessage(message: Message) {
    if (message.sender_id !== ownId) return;
    const { error: deleteError } = await supabase.from("private_chat_messages").delete().eq("id", message.id);
    if (deleteError) setError("That message couldn’t be deleted.");
    else {
      setMessages((current) => current.filter((item) => item.id !== message.id));
      if (message.audio_path) void supabase.storage.from("couple-voice-notes").remove([message.audio_path]);
    }
  }

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    setNotifications(permission === "granted");
  }

  return <main className="chat-page">
    <header className="chat-topbar"><Link to="/" className="back-home"><ArrowLeft size={17} /> <span>Back home</span></Link><div className="chat-title"><span className="chat-title-icon"><MessageCircleHeart size={18} /></span><span><strong>Our Private Chat</strong><small>just us, in our little corner</small></span></div><button className="notify-button" onClick={enableNotifications} title="Enable message notifications"><Heart size={16} fill={notifications ? "currentColor" : "none"} /><span>{notifications ? "On" : "Notify me"}</span></button></header>
    <SharedFeatures person={person} />
    <section className="conversation-card">
      <div className="conversation-heading"><div className="couple-avatars"><span className="avatar ezz-avatar">❤️</span><span className="avatar nourhan-avatar">💗</span></div><div className="conversation-names"><strong>Ezz <i>×</i> Nourhan</strong><span className="presence-line"><b className={otherOnline ? "presence-dot online" : "presence-dot"} />{connected ? otherOnline ? "They’re here now" : "Here whenever you are" : "Connecting…"}</span></div><div className="connection-label">{connected ? <><Wifi size={14} /> Connected</> : <><WifiOff size={14} /> Reconnecting</>}</div></div>
      {isOffline && <div className="offline-banner" role="status"><WifiOff size={14} /> You are offline. Messages aren’t saved or sent until your connection returns.</div>}
      <div className="message-list">
        {loading ? <div className="chat-loading"><span className="loader-heart">♥</span><p>Opening your little conversation…</p></div> : messages.length === 0 ? <div className="empty-chat"><div className="empty-art"><span className="heart-left">❤️</span><span className="letter">💌</span><span className="heart-right">💗</span></div><h2>Your story starts here</h2><p>Send the first little note to make this space yours.</p></div> : messages.map((message) => {
          const mine = message.sender_id === ownId;
          return <article key={message.id} className={`message-row ${mine ? "mine" : "theirs"}`}><span className="message-avatar">{message.sender_id === "ezz" ? "❤️" : "💗"}</span><div className="message-content"><span className="sender-label">{message.sender_name}</span><div className="message-bubble">{message.audio_path ? <VoiceMessage url={message.audio_url} duration={message.duration_seconds} /> : <p>{message.content}</p>}<button className="delete-message" onClick={() => void deleteMessage(message)} aria-label="Delete your message"><Trash2 size={13} /></button></div><span className="message-meta">{timeOf(message.created_at)}{mine && message.read_at && <CheckCheck size={14} className="read-check" aria-label="Read" />}</span></div></article>;
        })}
        {typing && <div className="typing-line"><span className="typing-dots"><i /><i /><i /></span> Your person is writing…</div>}
        <div ref={bottomRef} />
      </div>
      {error && <div className="chat-error" role="alert">{error}</div>}
      <form className="composer" onSubmit={sendMessage}><div className="composer-inner"><textarea value={draft} onChange={(event) => updateDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(event); } }} placeholder="Write a little something…" maxLength={4000} rows={1} aria-label="Write a message" /><span className="emoji-hint">♡</span><button className="send-button" type="submit" disabled={!draft.trim() || sending || !connected || isOffline} aria-label="Send message">{sending ? <span className="send-spinner" /> : <Send size={17} />}</button></div><div className="composer-foot"><span>Enter to send <span>·</span> Shift + Enter for a new line</span><span>{draft.length}/4000</span></div><VoiceRecorder onSend={sendVoice} /></form>
    </section>
    <p className="privacy-foot"><LockKeyhole size={13} /> Name-only access isn’t identity verification; either visitor can act as either person.</p>
  </main>;
}
