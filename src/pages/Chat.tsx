import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, Heart, MessageCircleHeart, Send, Smile, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import "./chat.css";

type Person = "Ezz" | "Nourhan";
type Message = { id: string; sender_id: "ezz" | "nourhan"; sender_name: Person; content: string; created_at: string; read_at: string | null };
type PeerState = { name: Person; typing: boolean };
const personKey = "ezz-nourhan-chat-person";
const idFor = (name: Person) => name === "Ezz" ? "ezz" : "nourhan";
const avatarFor = (name: Person) => name === "Ezz" ? "❤️" : "💗";

export default function Chat() {
  const navigate = useNavigate();
  const [person] = useState<Person | null>(() => {
    const saved = localStorage.getItem(personKey);
    return saved === "Ezz" || saved === "Nourhan" ? saved : null;
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [peer, setPeer] = useState<PeerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const current = person;
  const other: Person = current === "Ezz" ? "Nourhan" : "Ezz";

  const loadMessages = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("private_chat_messages").select("id,sender_id,sender_name,content,created_at,read_at").order("created_at", { ascending: true });
    if (loadError) setError(`Couldn’t load the conversation: ${loadError.message}`);
    else {
      setMessages((data ?? []) as Message[]);
      setError("");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!current) { navigate("/", { replace: true }); return; }
    void loadMessages();
    const channel = supabase.channel("ezz-nourhan-private-chat", { config: { presence: { key: idFor(current) } } });
    channelRef.current = channel;
    channel.on("postgres_changes", { event: "*", schema: "public", table: "private_chat_messages" }, (payload) => {
      if (payload.eventType === "INSERT") {
        const message = payload.new as Message;
        setMessages((prev) => prev.some((item) => item.id === message.id) ? prev : [...prev, message].sort((a, b) => a.created_at.localeCompare(b.created_at)));
        if (message.sender_id !== idFor(current) && typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(`${message.sender_name} sent a message`, { body: message.content, icon: "/favicon.ico" });
      } else if (payload.eventType === "DELETE") {
        const removed = payload.old as { id?: string };
        setMessages((prev) => prev.filter((item) => item.id !== removed.id));
      } else if (payload.eventType === "UPDATE") {
        const updated = payload.new as Message;
        setMessages((prev) => prev.map((item) => item.id === updated.id ? updated : item));
      }
    }).on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload.name !== current) setPeer((prev) => ({ name: payload.name as Person, typing: Boolean(payload.typing) }));
    }).on("presence", { event: "sync" }, () => {
      const states = channel.presenceState<PeerState>();
      const entry = Object.values(states).flat().find((state) => state.name !== current);
      setPeer(entry ? { name: entry.name, typing: entry.typing } : null);
    }).subscribe(async (status) => {
      setConnected(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") await channel.track({ name: current, typing: false });
    });
    return () => {
      window.clearTimeout(typingTimer.current);
      void supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [current, loadMessages, navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, peer?.typing]);

  useEffect(() => {
    if (!current || !messages.length) return;
    const unread = messages.filter((message) => message.sender_id !== idFor(current) && !message.read_at);
    if (unread.length) void supabase.from("private_chat_messages").update({ read_at: new Date().toISOString() }).in("id", unread.map((message) => message.id));
  }, [current, messages]);

  const announceTyping = (typing: boolean) => {
    if (!current) return;
    void channelRef.current?.track({ name: current, typing });
    void channelRef.current?.send({ type: "broadcast", event: "typing", payload: { name: current, typing } });
  };
  const onDraftChange = (value: string) => {
    setDraft(value);
    announceTyping(Boolean(value.trim()));
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => announceTyping(false), 1200);
  };
  const send = async () => {
    const content = draft.trim();
    if (!content || !current || sending) return;
    setSending(true); setError("");
    const { data, error: sendError } = await supabase.from("private_chat_messages").insert({ sender_id: idFor(current), sender_name: current, content }).select("id,sender_id,sender_name,content,created_at,read_at").single();
    if (sendError) setError(`Message not sent: ${sendError.message}`);
    else if (data) {
      const message = data as Message;
      setMessages((prev) => prev.some((item) => item.id === message.id) ? prev : [...prev, message].sort((a, b) => a.created_at.localeCompare(b.created_at)));
      setDraft(""); announceTyping(false);
    }
    setSending(false);
  };
  const remove = async (message: Message) => {
    if (!current || message.sender_id !== idFor(current)) return;
    const { error: deleteError } = await supabase.from("private_chat_messages").delete().eq("id", message.id).eq("sender_id", idFor(current));
    if (deleteError) setError(`Couldn’t delete that message: ${deleteError.message}`);
    else setMessages((prev) => prev.filter((item) => item.id !== message.id));
  };

  if (!current) return null;
  return (
    <main className="chat-page">
      <header className="chat-topbar"><Link to="/" className="chat-back"><ArrowLeft size={17} /><span>Back home</span></Link><div className="chat-top-title"><MessageCircleHeart size={18} /><span>Our Private Chat <span aria-hidden="true">❤️</span></span></div><button className="chat-switch" onClick={() => { localStorage.removeItem(personKey); navigate("/", { replace: true }); }}>Switch name</button></header>
      <section className="conversation-card">
        <div className="conversation-heading"><div className="conversation-pair"><div className="pair-avatar">💌</div><div><span className="eyebrow">just us, always</span><h1>Our little love notes</h1><p><span className={`status-dot ${peer ? "is-online" : ""}`} />{connected ? (peer ? `${other} is here` : "Waiting for your favorite person") : "Connecting…"}</p></div></div><div className="current-user"><span>{avatarFor(current)}</span><div><strong>{current}</strong><small>You’re chatting as</small></div></div></div>
        <div className="message-list" aria-live="polite">
          {loading ? <div className="chat-loading"><span className="loading-heart">♥</span><p>Opening your conversation…</p></div> : messages.length === 0 ? <div className="empty-chat"><div className="empty-art" aria-hidden="true"><span>💌</span><i>💗</i><b>❤️</b></div><h2>A little space for your words</h2><p>Your first message can make this place feel like yours.</p></div> : messages.map((message) => {
            const mine = message.sender_id === idFor(current);
            return <article key={message.id} className={`message-row ${mine ? "mine" : "theirs"}`}><span className="message-avatar" title={message.sender_name}>{avatarFor(message.sender_name)}</span><div className="message-stack"><span className="message-sender">{message.sender_name}</span><div className="message-bubble"><p>{message.content}</p>{mine && <button className="delete-message" onClick={() => void remove(message)} aria-label="Delete your message" title="Delete message"><Trash2 size={13} /></button>}</div><div className="message-meta"><time dateTime={message.created_at}>{new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(message.created_at))}</time>{mine && message.read_at && <span className="read-status" title="Read"><Check size={13} /><Check size={13} /></span>}</div></div></article>;
          })}
          {peer?.typing && <div className="typing-line"><span>{avatarFor(peer.name)}</span><span className="typing-dots"><i /><i /><i /></span><small>{peer.name} is writing…</small></div>}
          <div ref={bottomRef} />
        </div>
        {error && <p className="chat-error" role="alert">{error}</p>}
        <div className="composer"><div className="emoji-tray" aria-label="Quick emojis">{["❤️", "🥰", "😘", "💗", "✨"].map((emoji) => <button key={emoji} type="button" onClick={() => onDraftChange(draft + emoji)} aria-label={`Add ${emoji}`}>{emoji}</button>)}</div><form onSubmit={(event) => { event.preventDefault(); void send(); }} className="composer-form"><Smile size={19} className="composer-smile" /><input value={draft} onChange={(event) => onDraftChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} maxLength={4000} placeholder={`Write a little note to ${other}…`} aria-label="Message" /><button className="send-button" disabled={!draft.trim() || sending} aria-label="Send message">{sending ? <span className="sending-dot" /> : <Send size={18} />}</button></form><p className="composer-foot"><Heart size={11} fill="currentColor" /> Just between the two of you <span>·</span> {connected ? "Live" : "Reconnecting"}</p></div>
      </section>
      <p className="chat-privacy">Name-only entry is not identity verification. Anyone with access to this site can select either name and read, send, or impersonate messages.</p>
    </main>
  );
}
