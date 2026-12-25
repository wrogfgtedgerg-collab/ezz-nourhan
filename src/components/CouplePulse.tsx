import { useEffect, useState } from "react";
import { Clock3, Heart, HeartHandshake, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Person } from "@/pages/Index";

type MoodName = "Happy" | "Lovey" | "Sleepy" | "Sad" | "Angry" | "Need a Hug" | "Calm" | "Great";
type MoodRow = { person_id: "ezz" | "nourhan"; mood: MoodName; updated_at: string };
type PresenceRow = { person_id: "ezz" | "nourhan"; last_seen: string };
type MissEvent = { id: string; sender_id: "ezz" | "nourhan"; created_at: string };
const moods: { name: MoodName; emoji: string }[] = [
  { name: "Happy", emoji: "🥰" }, { name: "Lovey", emoji: "😘" }, { name: "Sleepy", emoji: "😴" }, { name: "Sad", emoji: "😔" },
  { name: "Angry", emoji: "😡" }, { name: "Need a Hug", emoji: "🥺" }, { name: "Calm", emoji: "🤍" }, { name: "Great", emoji: "😎" },
];
const personId = (person: Person): "ezz" | "nourhan" => person === "Ezz" ? "ezz" : "nourhan";
const personName = (id: string) => id === "ezz" ? "Ezz" : "Nourhan";
const since = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function CouplePulse({ person }: { person: Person }) {
  const ownId = personId(person);
  const otherId = ownId === "ezz" ? "nourhan" : "ezz";
  const [moodRows, setMoodRows] = useState<MoodRow[]>([]);
  const [presenceRows, setPresenceRows] = useState<PresenceRow[]>([]);
  const [online, setOnline] = useState(false);
  const [lastMiss, setLastMiss] = useState<MissEvent | null>(null);
  const [sendingMiss, setSendingMiss] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [pulsing, setPulsing] = useState(false);
  const [busyMood, setBusyMood] = useState(false);

  useEffect(() => {
    let alive = true;
    const channel = supabase.channel("couple-pulse-room", { config: { presence: { key: ownId } } });
    let heartbeatTimer: number | undefined;
    const heartbeat = async () => {
      const last_seen = new Date().toISOString();
      await supabase.from("couple_presence").upsert({ person_id: ownId, last_seen }, { onConflict: "person_id" });
    };
    const onPageHide = () => { void heartbeat(); };
    const syncPresence = () => setOnline(Boolean(channel.presenceState()[otherId]?.length));
    window.addEventListener("pagehide", onPageHide);
    void Promise.all([
      supabase.from("couple_moods").select("person_id,mood,updated_at"),
      supabase.from("couple_presence").select("person_id,last_seen"),
      supabase.from("couple_miss_you_events").select("id,sender_id,created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]).then(([moodsResult, presenceResult, missResult]) => {
      if (!alive) return;
      if (moodsResult.data) setMoodRows(moodsResult.data as MoodRow[]);
      if (presenceResult.data) setPresenceRows(presenceResult.data as PresenceRow[]);
      if (missResult.data) setLastMiss(missResult.data as MissEvent);
    });
    channel.on("presence", { event: "sync" }, syncPresence)
      .on("postgres_changes", { event: "*", schema: "public", table: "couple_moods" }, (payload) => {
        if (payload.eventType === "DELETE") setMoodRows((rows) => rows.filter((row) => row.person_id !== (payload.old as MoodRow).person_id));
        else setMoodRows((rows) => [...rows.filter((row) => row.person_id !== (payload.new as MoodRow).person_id), payload.new as MoodRow]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "couple_presence" }, (payload) => {
        if (payload.eventType === "DELETE") setPresenceRows((rows) => rows.filter((row) => row.person_id !== (payload.old as PresenceRow).person_id));
        else setPresenceRows((rows) => [...rows.filter((row) => row.person_id !== (payload.new as PresenceRow).person_id), payload.new as PresenceRow]);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "couple_miss_you_events" }, (payload) => {
        const event = payload.new as MissEvent;
        setLastMiss(event);
        if (event.sender_id !== ownId) {
          toast(`${personName(event.sender_id)} misses you 🥺`, { description: since(event.created_at) });
          if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") new Notification(`${personName(event.sender_id)} misses you 🥺`);
        }
      }).subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ name: person, at: new Date().toISOString() });
          syncPresence();
          void heartbeat();
          if (heartbeatTimer === undefined) heartbeatTimer = window.setInterval(() => { if (document.visibilityState === "visible") void heartbeat(); }, 45000);
        }
      });
    return () => {
      alive = false;
      if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer);
      window.removeEventListener("pagehide", onPageHide);
      void supabase.removeChannel(channel);
    };
  }, [ownId, otherId, person]);

  async function chooseMood(mood: MoodName) {
    if (busyMood) return;
    setBusyMood(true);
    const updated_at = new Date().toISOString();
    const { data, error } = await supabase.from("couple_moods").upsert({ person_id: ownId, mood, updated_at }, { onConflict: "person_id" }).select("person_id,mood,updated_at").single();
    if (error) toast.error("Couldn’t update your mood", { description: "Please try again when you’re connected." });
    else if (data) setMoodRows((rows) => [...rows.filter((row) => row.person_id !== ownId), data as MoodRow]);
    setBusyMood(false);
  }

  async function sendMissYou() {
    if (sendingMiss || Date.now() < cooldownUntil) return;
    setSendingMiss(true);
    setPulsing(true);
    window.setTimeout(() => setPulsing(false), 900);
    const { data, error } = await supabase.from("couple_miss_you_events").insert({ sender_id: ownId }).select("id,sender_id,created_at").single();
    if (error) toast.error("Your little signal didn’t send", { description: "Try again in a moment." });
    else if (data) {
      setLastMiss(data as MissEvent);
      setCooldownUntil(Date.now() + 12000);
      window.setTimeout(() => setCooldownUntil(0), 12000);
      toast("A little love is on its way 💌");
    }
    setSendingMiss(false);
  }

  const ownMood = moodRows.find((row) => row.person_id === ownId);
  const theirMood = moodRows.find((row) => row.person_id === otherId);
  const otherPresence = presenceRows.find((row) => row.person_id === otherId);
  const otherLastSeen = otherPresence?.last_seen;
  const onlineNow = online || Boolean(otherLastSeen && Date.now() - new Date(otherLastSeen).getTime() < 70000);
  const moodEmoji = (mood?: MoodName) => moods.find((item) => item.name === mood)?.emoji ?? "♡";

  return <section className="couple-pulse" aria-label="Your shared daily check-in">
    <div className="pulse-card mood-card">
      <div className="pulse-card-title"><span className="pulse-icon"><Sparkles size={16} /></span><div><strong>Today’s mood</strong><small>A little check-in, just for us</small></div></div>
      <div className="mood-summary-grid">
        {[{ id: ownId, label: "You", row: ownMood }, { id: otherId, label: personName(otherId), row: theirMood }].map(({ id, label, row }) => <div className="mood-person" key={id}><span className="mood-person-name">{label}</span><span className="mood-current">{moodEmoji(row?.mood)} <b>{row?.mood ?? "No mood yet"}</b></span>{row && <span className="mood-updated">Updated {since(row.updated_at)}</span>}</div>)}
      </div>
      <label className="mood-select-label" htmlFor="mood-select">Let them know how you feel</label>
      <select id="mood-select" className="mood-select" value={ownMood?.mood ?? ""} disabled={busyMood} onChange={(event) => { if (event.target.value) void chooseMood(event.target.value as MoodName); }}>
        <option value="" disabled>Choose your mood…</option>{moods.map((mood) => <option key={mood.name} value={mood.name}>{mood.emoji} {mood.name}</option>)}
      </select>
    </div>
    <div className="pulse-card pulse-side-card">
      <div className="pulse-card-title"><span className="pulse-icon"><HeartHandshake size={16} /></span><div><strong>Here for each other</strong><small>Always a little closer</small></div></div>
      <div className="presence-status"><span className={`presence-indicator ${onlineNow ? "is-online" : ""}`} /><span><b>{onlineNow ? "Online now" : "Last seen"}</b><small>{onlineNow ? "Here with you" : otherLastSeen ? since(otherLastSeen) : "Not seen yet"}</small></span></div>
      <button className={`miss-you-button ${pulsing ? "miss-pulse" : ""}`} onClick={() => void sendMissYou()} disabled={sendingMiss || Date.now() < cooldownUntil}><Heart size={17} fill="currentColor" /> I Miss You 🥺</button>
      {lastMiss && <p className="last-miss-note"><Clock3 size={12} /> {personName(lastMiss.sender_id)} sent a little miss-you · {since(lastMiss.created_at)}</p>}
    </div>
  </section>;
}
