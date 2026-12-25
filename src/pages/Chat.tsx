import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, CheckCheck, Heart, LockKeyhole, MessageCircleHeart, Send, Trash2, Wifi, WifiOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SharedStreakCompanion from "@/components/SharedStreakCompanion";
import VoiceNoteComposer, { VoiceMessagePlayer } from "@/components/VoiceMessages";
import { Person, readPerson } from "./Index";
import "./chat.css";
import "@/components/streak.css";
import "@/components/streak-celebrate.css";
import "@/components/voice.css";

type Message = { id: string; sender_id: "ezz" | "nourhan"; sender_name: Person; content: string; created_at: string; read_at: string | null; audio_path: string | null; duration_seconds: number | null };
const idOf = (name: Person) => name === "Ezz" ? "ezz" : "nourhan";
const timeOf = (value: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));

export default function Chat() {
  const person = readPerson();
  const [messages, setMessages] = useState<Message[]>([]);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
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
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!person) return;
    const personId = idOf(person);
    const channel = supabase.channel("couple-pulse-room", { config: { presence: { key: personId } } });
    const heartbeat = () => void supabase.from("couple_presence").upsert({ person_id: personId, last_seen: new Date().toISOString() }, { onConflict: "person_id" });
    channel.subscribe((status) => { if (status === "SUBSCRIBED") { void channel.track({ name: person, at: new Date().toISOString() }); heartbeat(); } });
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") heartbeat(); }, 45000);
    const onPageHide = () => heartbeat();
    window.addEventListener("pagehide", onPageHide);
    return () => { window.clearInterval(timer); window.removeEventListener("pagehide", onPageHide); heartbeat(); void supabase.removeChannel(channel); };
  }, [person]);

  useEffect(() => {
    if (!person) return;
    let alive = true;
    const ownId = idOf(person);
    const otherId = ownId === "ezz" ? "nourhan" : "ezz";
    const channel = supabase.channel("ezz-nourhan-room", { config: { presence: { key: ownId }, broadcast: { self: false } } });
    channelRef.current = channel;
    const syncPresence = () => {
      const states = channel.presenceState();
      setOtherOnline(Boolean(states[otherId]?.length));
    };

    supabase.from("private_chat_messages").select("id,sender_id,sender_name,content,created_at,read_at,audio_path,duration_seconds").order("created_at", { ascending: true }).limit(500).then(async ({ data, error: loadError }) => {
      if (!alive) return;
      if (loadError) setError("Couldn’t load the conversation. Check your connection and try again.");
      else {
        const rows = (data ?? []) as Message[];
        setMessages(rows);
        const audioRows = rows.filter((message) => message.audio_path);
        const signed = await Promise.all(audioRows.map(async (message) => {
          const result = await supabase.storage.from("couple-voice").createSignedUrl(message.audio_path!, 60 * 60 * 24 * 7);
          return result.data ? [message.id, result.data.signedUrl] as const : null;
        }));
        if (alive) setAudioUrls(Object.fromEntries(signed.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))));
        const unread = rows.filter((message) => message.sender_id !== ownId && !message.read_at).map((message) => message.id);
        if (unread.length) void supabase.from("private_chat_messages").update({ read_at: new Date().toISOString() }).in("id", unread);
      }
      if (alive) setLoading(false);
    });

    channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "private_chat_messages" }, (payload) => {
      const incoming = payload.new as Message;
      setMessages((current) => current.some((m) => m.id === incoming.id) ? current : [...current, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at)));
      if (incoming.audio_path) void supabase.storage.from("couple-voice").createSignedUrl(incoming.audio_path, 60 * 60 * 24 * 7).then(({ data }) => { if (data) setAudioUrls((current) => ({ ...current, [incoming.id]: data.signedUrl })); });
      if (incoming.sender_id !== ownId) {
        void supabase.from("private_chat_messages").update({ read_at: new Date().toISOString() }).eq("id", incoming.id).is("read_at", null);
        if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") new Notification(`${incoming.sender_name} sent a message`, { body: incoming.content });
      }
    }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "private_chat_messages" }, (payload) => {
      setMessages((current) => current.map((m) => m.id === (payload.new as Message).id ? payload.new as Message : m));
    }).on("postgres_changes", { event: "DELETE", schema: "public", table: "private_chat_messages" }, (payload) => {
      const id = (payload.old as Message).id;
      setMessages((current) => current.filter((m) => m.id !== id));
      setAudioUrls((current) => { const next = { ...current }; delete next[id]; return next; });
    }).on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload.sender !== ownId) {
        setTyping(Boolean(payload.active));
        if (typingTimeout.current) clearTimeout(typingTimeout.current);
        if (payload.active) typingTimeout.current = setTimeout(() => setTyping(false), 2200);
      }
    }).on("presence", { event: "sync" }, syncPresence).subscribe(async (status) => {
      setConnected(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") {
        await channel.track({ name: person, online_at: new Date().toISOString() });
        syncPresence();
      }
    });
    return () => { alive = false; if (typingTimeout.current) clearTimeout(typingTimeout.current); channelRef.current = null; void supabase.removeChannel(channel); };
  }, [person]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, typing]);
  if (!person) return <Navigate to="/" replace />;
  const ownId = idOf(person);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sending || content.length > 4000) return;
    setSending(true);
    setError("");
    const { data, error: sendError } = await supabase.from("private_chat_messages").insert({ sender_id: ownId, sender_name: person, content }).select("id,sender_id,sender_name,content,created_at,read_at").single();
    if (sendError) setError("Your message couldn’t be sent. Please try again.");
    else {
      setDraft("");
      setMessages((current) => current.some((m) => m.id === data.id) ? current : [...current, data as Message]);
      void channelRef.current?.send({ type: "broadcast", event: "typing", payload: { sender: ownId, active: false } });
    }
    setSending(false);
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
      setMessages((current) => current.filter((m) => m.id !== message.id));
      if (message.audio_path) void supabase.storage.from("couple-voice").remove([message.audio_path]);
    }
  }

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    setNotifications(permission === "granted");
  }

  return <main className="chat-page">
    <header className="chat-topbar"><Link to="/" className="back-home"><ArrowLeft size={17} /> <span>Back home</span></Link><div className="chat-title"><span className="chat-title-icon"><MessageCircleHeart size={18} /></span><span><strong>Our Private Chat</strong><small>just us, in our little corner</small></span></div><button className="notify-button" onClick={enableNotifications} title="Enable message notifications"><Heart size={16} fill={notifications ? "currentColor" : "none"} /><span>{notifications ? "On" : "Notify me"}</span></button></header>
    <section className="conversation-card">
      <div className="conversation-heading"><div className="couple-avatars"><span className="avatar ezz-avatar">❤️</span><span className="avatar nourhan-avatar">💗</span></div><div className="conversation-names"><strong>Ezz <i>×</i> Nourhan</strong><span className="presence-line"><b className={otherOnline ? "presence-dot online" : "presence-dot"} />{connected ? otherOnline ? "They’re here now" : "Here whenever you are" : "Connecting…"}</span></div><div className="connection-label">{connected ? <><Wifi size={14} /> Connected</> : <><WifiOff size={14} /> Reconnecting</>}</div></div>
      <SharedStreakCompanion />
      {isOffline && <div className="offline-banner" role="status"><WifiOff size={14} /> You are offline. Messages aren’t saved or sent until your connection returns.</div>}
      <div className="message-list">
        {loading ? <div className="chat-loading"><span className="loader-heart">♥</span><p>Opening your little conversation…</p></div> : messages.length === 0 ? <div className="empty-chat"><div className="empty-art"><span className="heart-left">❤️</span><span className="letter">💌</span><span className="heart-right">💗</span></div><h2>Your story starts here</h2><p>Send the first little note to make this space yours.</p></div> : messages.map((message) => {
          const mine = message.sender_id === ownId;
          return <article key={message.id} className={`message-row ${mine ? "mine" : "theirs"}`}><span className="message-avatar">{message.sender_id === "ezz" ? "❤️" : "💗"}</span><div className="message-content"><span className="sender-label">{message.sender_name}</span><div className="message-bubble">{message.audio_path ? audioUrls[message.id] ? <VoiceMessagePlayer src={audioUrls[message.id]} duration={message.duration_seconds ?? 0} /> : <p>Opening voice note…</p> : <p>{message.content}</p>}{mine && <button className="delete-message" onClick={() => deleteMessage(message)} aria-label="Delete your message"><Trash2 size={13} /></button>}</div><span className="message-meta">{timeOf(message.created_at)}{mine && message.read_at && <CheckCheck size={14} className="read-check" aria-label="Read" />}</span></div></article>;
        })}
        {typing && <div className="typing-line"><span className="typing-dots"><i /><i /><i /></span> Your person is writing…</div>}
        <div ref={bottomRef} />
      </div>
      {error && <div className="chat-error" role="alert">{error}</div>}
      <form className="composer" onSubmit={sendMessage}><div className="composer-inner"><VoiceNoteComposer person={person} onSent={(message, url) => { setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]); setAudioUrls((current) => ({ ...current, [message.id]: url })); }} /><textarea value={draft} onChange={(event) => updateDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(event); } }} placeholder="Write a little something…" maxLength={4000} rows={1} aria-label="Write a message" /><span className="emoji-hint">♡</span><button className="send-button" type="submit" disabled={!draft.trim() || sending || !connected} aria-label="Send message">{sending ? <span className="send-spinner" /> : <Send size={17} />}</button></div><div className="composer-foot"><span>Enter to send <span>·</span> Shift + Enter for a new line</span><span>{draft.length}/4000</span></div></form>
    </section>
    <p className="privacy-foot"><LockKeyhole size={13} /> A gentle reminder: name-only access isn’t identity verification. Anyone with this site’s URL can read or send as either person.</p>
  </main>;
}
