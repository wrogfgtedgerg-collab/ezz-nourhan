import { FormEvent, useEffect, useRef, useState } from "react";
import { Heart, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Person } from "@/pages/Index";

type Mood = "Happy" | "Lovey" | "Sleepy" | "Sad" | "Angry" | "Need a Hug" | "Calm" | "Great";
type MoodRow = { person_id: string; mood: Mood; updated_at: string };
type PresenceRow = { person_id: string; last_seen: string };
type Companion = { name: string; coat: string; hat: string; glasses: boolean; longest_streak: number };
type MessageRow = { sender_id: string; created_at: string };
const moods: { mood: Mood; emoji: string }[] = [{ mood: "Happy", emoji: "🥰" }, { mood: "Lovey", emoji: "😘" }, { mood: "Sleepy", emoji: "😴" }, { mood: "Sad", emoji: "😔" }, { mood: "Angry", emoji: "😡" }, { mood: "Need a Hug", emoji: "🥺" }, { mood: "Calm", emoji: "🤍" }, { mood: "Great", emoji: "😎" }];
const badge = (mood?: Mood) => moods.find((item) => item.mood === mood)?.emoji ?? "♡";
const who = (id: string) => id === "ezz" ? "Ezz" : "Nourhan";
const idOf = (name: Person) => name === "Ezz" ? "ezz" : "nourhan";
const cairoDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};
const priorDay = (key: string) => { const date = new Date(`${key}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - 1); return date.toISOString().slice(0, 10); };
const timeLabel = (value: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));

export default function SharedFeatures({ person }: { person: Person }) {
  const ownId = idOf(person);
  const otherId = ownId === "ezz" ? "nourhan" : "ezz";
  const [moodRows, setMoodRows] = useState<MoodRow[]>([]);
  const [presenceRows, setPresenceRows] = useState<PresenceRow[]>([]);
  const [companion, setCompanion] = useState<Companion | null>(null);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [longestStreak, setLongestStreak] = useState(0);
  const [todayComplete, setTodayComplete] = useState(false);
  const [missEvent, setMissEvent] = useState<{ sender_id: string; created_at: string } | null>(null);
  const [moodBusy, setMoodBusy] = useState(false);
  const [missBusy, setMissBusy] = useState(false);
  const [featureError, setFeatureError] = useState("");
  const missLocked = useRef(false);

  useEffect(() => {
    let alive = true;
    const loadShared = async () => {
      const [moodResult, presenceResult, companionResult, missResult, messageResult] = await Promise.all([
        supabase.from("couple_moods").select("person_id,mood,updated_at"),
        supabase.from("couple_presence").select("person_id,last_seen"),
        supabase.from("couple_companion").select("name,coat,hat,glasses,longest_streak").eq("id", true).maybeSingle(),
        supabase.from("couple_miss_you_events").select("sender_id,created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("private_chat_messages").select("sender_id,created_at").order("created_at", { ascending: true }).limit(10000),
      ]);
      if (!alive) return;
      const failure = moodResult.error || presenceResult.error || companionResult.error || messageResult.error;
      if (failure) setFeatureError("Some shared features couldn’t load. Check the connection and retry.");
      setMoodRows((moodResult.data ?? []) as MoodRow[]);
      setPresenceRows((presenceResult.data ?? []) as PresenceRow[]);
      if (companionResult.data) setCompanion(companionResult.data as Companion);
      if (missResult.data) setMissEvent(missResult.data as { sender_id: string; created_at: string });

      const byDate = new Map<string, Set<string>>();
      for (const message of (messageResult.data ?? []) as MessageRow[]) {
        const date = cairoDate(new Date(message.created_at));
        if (!byDate.has(date)) byDate.set(date, new Set());
        byDate.get(date)?.add(message.sender_id);
      }
      const completeDays = [...byDate].filter(([, senders]) => senders.has("ezz") && senders.has("nourhan")).map(([date]) => date).sort();
      let longest = 0;
      let run = 0;
      let previous = "";
      for (const date of completeDays) {
        run = previous && priorDay(date) === previous ? run + 1 : 1;
        longest = Math.max(longest, run);
        previous = date;
      }
      const today = cairoDate(new Date());
      const todayIsComplete = byDate.get(today)?.has("ezz") && byDate.get(today)?.has("nourhan") ? true : false;
      const latestComplete = todayIsComplete ? today : priorDay(today);
      let current = 0;
      if (completeDays.includes(latestComplete)) {
        current = 1;
        let date = latestComplete;
        while (completeDays.includes(priorDay(date))) { date = priorDay(date); current += 1; }
      }
      setCurrentStreak(current);
      setTodayComplete(todayIsComplete);
      const savedLongest = Math.max(longest, Number(companionResult.data?.longest_streak ?? 0));
      setLongestStreak(savedLongest);
      if (companionResult.data && savedLongest > Number(companionResult.data.longest_streak ?? 0)) {
        await supabase.from("couple_companion").update({ longest_streak: savedLongest, updated_at: new Date().toISOString() }).eq("id", true);
      }
    };
    void loadShared();
    const channel = supabase.channel("shared-couple-state").on("postgres_changes", { event: "*", schema: "public", table: "couple_moods" }, (payload) => {
      if (payload.eventType === "DELETE") setMoodRows((rows) => rows.filter((row) => row.person_id !== (payload.old as MoodRow).person_id));
      else setMoodRows((rows) => [...rows.filter((row) => row.person_id !== (payload.new as MoodRow).person_id), payload.new as MoodRow]);
    }).on("postgres_changes", { event: "*", schema: "public", table: "couple_presence" }, (payload) => {
      if (payload.eventType === "DELETE") setPresenceRows((rows) => rows.filter((row) => row.person_id !== (payload.old as PresenceRow).person_id));
      else setPresenceRows((rows) => [...rows.filter((row) => row.person_id !== (payload.new as PresenceRow).person_id), payload.new as PresenceRow]);
    }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "couple_companion" }, (payload) => setCompanion(payload.new as Companion)).on("postgres_changes", { event: "INSERT", schema: "public", table: "couple_miss_you_events" }, (payload) => {
      const event = payload.new as { sender_id: string; created_at: string };
      setMissEvent(event);
      if (event.sender_id !== ownId && "Notification" in window && Notification.permission === "granted") new Notification("A little message from your person", { body: `${who(event.sender_id)} misses you 🥺` });
    }).on("postgres_changes", { event: "INSERT", schema: "public", table: "private_chat_messages" }, () => { void loadShared(); }).subscribe();
    const heartbeat = () => {
      void supabase.from("couple_presence").upsert({ person_id: ownId, last_seen: new Date().toISOString() });
    };
    heartbeat();
    const heartbeatId = window.setInterval(() => { if (document.visibilityState === "visible") heartbeat(); }, 30000);
    const visibilityHeartbeat = () => { if (document.visibilityState === "visible") heartbeat(); };
    document.addEventListener("visibilitychange", visibilityHeartbeat);
    const refreshId = window.setInterval(() => { void loadShared(); }, 60000);
    return () => { alive = false; window.clearInterval(heartbeatId); window.clearInterval(refreshId); document.removeEventListener("visibilitychange", visibilityHeartbeat); void supabase.removeChannel(channel); };
  }, [ownId]);

  async function setMood(mood: Mood) {
    setMoodBusy(true);
    setFeatureError("");
    const { error } = await supabase.from("couple_moods").upsert({ person_id: ownId, mood, updated_at: new Date().toISOString() });
    if (error) setFeatureError("Couldn’t update your mood. Please try again.");
    else setMoodRows((rows) => [...rows.filter((row) => row.person_id !== ownId), { person_id: ownId, mood, updated_at: new Date().toISOString() }]);
    setMoodBusy(false);
  }

  async function missYou() {
    if (missLocked.current) return;
    missLocked.current = true;
    setMissBusy(true);
    setFeatureError("");
    const { error } = await supabase.from("couple_miss_you_events").insert({ sender_id: ownId });
    if (error) setFeatureError("Your little note didn’t go through. Try again in a moment.");
    window.setTimeout(() => { missLocked.current = false; setMissBusy(false); }, 4500);
  }

  async function saveCompanion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companion) return;
    const form = new FormData(event.currentTarget);
    const next = { name: String(form.get("name") ?? "").trim().slice(0, 28) || "Our little one", coat: String(form.get("coat")), hat: String(form.get("hat")), glasses: form.get("glasses") === "on", updated_at: new Date().toISOString() };
    const { error } = await supabase.from("couple_companion").update(next).eq("id", true);
    if (error) setFeatureError("Couldn’t save the hamster’s look.");
  }

  const ownMood = moodRows.find((row) => row.person_id === ownId);
  const otherMood = moodRows.find((row) => row.person_id === otherId);
  const ownPresence = presenceRows.find((row) => row.person_id === ownId);
  const otherPresence = presenceRows.find((row) => row.person_id === otherId);
  const lastSeen = otherPresence ? new Date(otherPresence.last_seen) : null;
  const isOtherOnline = Boolean(lastSeen && Date.now() - lastSeen.getTime() < 75000);
  const dayHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const streakReminder = !todayComplete && dayHour >= 20;

  return <section className="shared-dashboard" aria-label="Shared little moments">
    <div className="shared-status-grid">
      <article className="shared-card mood-card"><div className="shared-card-heading"><div><span className="shared-eyebrow">A little check-in</span><h2>Today’s mood</h2></div><span className="mood-heart">♡</span></div>
        <div className="mood-couple"><div className="mood-person"><span className="mood-avatar">❤️</span><div><strong>Ezz</strong><span>{moodRows.find((row) => row.person_id === "ezz") ? `${badge(moodRows.find((row) => row.person_id === "ezz")?.mood)} ${moodRows.find((row) => row.person_id === "ezz")?.mood}` : "No mood yet"}</span><small>{moodRows.find((row) => row.person_id === "ezz") ? timeLabel(moodRows.find((row) => row.person_id === "ezz")!.updated_at) : "Whenever you feel like it"}</small></div></div><div className="mood-person"><span className="mood-avatar">💗</span><div><strong>Nourhan</strong><span>{moodRows.find((row) => row.person_id === "nourhan") ? `${badge(moodRows.find((row) => row.person_id === "nourhan")?.mood)} ${moodRows.find((row) => row.person_id === "nourhan")?.mood}` : "No mood yet"}</span><small>{moodRows.find((row) => row.person_id === "nourhan") ? timeLabel(moodRows.find((row) => row.person_id === "nourhan")!.updated_at) : "Whenever you feel like it"}</small></div></div></div>
        <label className="mood-picker-label" htmlFor="mood-picker">Your mood right now</label><select id="mood-picker" value={ownMood?.mood ?? ""} disabled={moodBusy} onChange={(event) => { if (event.target.value) void setMood(event.target.value as Mood); }}><option value="" disabled>Choose how you’re feeling…</option>{moods.map((item) => <option key={item.mood} value={item.mood}>{item.emoji} {item.mood}</option>)}</select>
      </article>
      <article className="shared-card presence-card"><span className="shared-eyebrow">Little signals</span><h2>Here for you</h2><div className="presence-person"><span className={`live-dot ${ownPresence && Date.now() - new Date(ownPresence.last_seen).getTime() < 75000 ? "live" : ""}`} /><div><strong>You · {person}</strong><small>{ownPresence ? `Last active ${timeLabel(ownPresence.last_seen)}` : "Checking in…"}</small></div><span className="presence-word">{ownPresence && Date.now() - new Date(ownPresence.last_seen).getTime() < 75000 ? "Online now" : "Offline"}</span></div><div className="presence-person"><span className={`live-dot ${isOtherOnline ? "live" : ""}`} /><div><strong>{who(otherId)}</strong><small>{lastSeen ? isOtherOnline ? "Here with you now" : `Last seen ${timeLabel(lastSeen.toISOString())}` : "Not seen yet"}</small></div><span className="presence-word">{isOtherOnline ? "Online now" : "Away"}</span></div><button className="miss-you-button" disabled={missBusy} onClick={() => void missYou()}><Heart size={16} fill="currentColor" /> {missBusy ? "Sending a little love…" : "I Miss You 🥺"}</button>{missEvent && <p className="last-miss"><Heart size={12} fill="currentColor" /> {who(missEvent.sender_id)} missed you · {timeLabel(missEvent.created_at)}</p>}</article>
    </div>
    <article className="shared-card streak-card"><div className="streak-copy"><span className="shared-eyebrow">A little ritual, together</span><h2>Our chat streak</h2><p>Both of you send a message each Cairo day to keep the flame alive.</p></div><div className="streak-numbers"><div className="streak-flame" aria-hidden="true">🔥</div><strong>{currentStreak}</strong><span>day{currentStreak === 1 ? "" : "s"} in a row</span><div className="record-pill"><Sparkles size={13} /> Best {longestStreak} day{longestStreak === 1 ? "" : "s"}</div></div>{streakReminder && <div className="streak-reminder">A gentle nudge: there’s still time for today’s shared message 💌</div>}</article>
    {longestStreak > 0 && companion && <article className={`shared-card hamster-card coat-${companion.coat}`}><div className="hamster-illustration" aria-label={`Hamster named ${companion.name}`}><span className="hamster-ear left" /><span className="hamster-ear right" /><span className="hamster-body"><span className="hamster-patch" /><span className="hamster-eye left" /><span className="hamster-eye right" /><span className="hamster-nose" /><span className="hamster-cheek left" /><span className="hamster-cheek right" />{companion.glasses && <span className="hamster-glasses">◉◉</span>}</span>{companion.hat !== "none" && <span className={`hamster-hat hat-${companion.hat}`}>{companion.hat === "crown" ? "👑" : companion.hat === "bow" ? "🎀" : "🧢"}</span>}<span className="hamster-paws">🐾</span></div><div className="hamster-copy"><span className="shared-eyebrow">Your streak companion</span><h2>{companion.name} 🐹</h2><p>Unlocked together on your first shared streak. Still here, even on the quiet days.</p><form className="hamster-customize" onSubmit={(event) => void saveCompanion(event)}><input name="name" defaultValue={companion.name} maxLength={28} aria-label="Hamster name" /><select name="coat" defaultValue={companion.coat} aria-label="Hamster color"><option value="honey">Honey</option><option value="cream">Cream</option><option value="rose">Rose</option><option value="choco">Cocoa</option></select><select name="hat" defaultValue={companion.hat} aria-label="Hamster hat"><option value="none">No hat</option><option value="crown">Tiny crown</option><option value="bow">Bow</option><option value="cap">Cap</option></select><label><input type="checkbox" name="glasses" defaultChecked={companion.glasses} /> Glasses</label><button type="submit">Save together</button></form></div></article>}
    {featureError && <p className="shared-error" role="alert">{featureError}</p>}
  </section>;
}
