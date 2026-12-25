import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Crown, Glasses, Heart, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readPerson } from "@/pages/Index";

type StreakMessage = { id: string; sender_id: "ezz" | "nourhan"; created_at: string };
type Companion = { id: boolean; name: string; coat: string; hat: string; glasses: boolean; accessory: string; updated_at: string; longest_streak: number };
const cairoDay = (value: string | Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
};
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86400000;
const streakFrom = (messages: StreakMessage[], now: number) => {
  const peopleByDay = new Map<string, Set<string>>();
  for (const message of messages) {
    const day = cairoDay(message.created_at);
    const people = peopleByDay.get(day) ?? new Set<string>();
    people.add(message.sender_id);
    peopleByDay.set(day, people);
  }
  const sharedDays = [...peopleByDay.entries()].filter(([, people]) => people.has("ezz") && people.has("nourhan")).map(([day]) => day).sort();
  let longest = 0;
  let run = 0;
  let previous = -2;
  for (const day of sharedDays) {
    const number = dayNumber(day);
    run = number === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = number;
  }
  const today = cairoDay(new Date(now));
  const latest = sharedDays.at(-1);
  let current = 0;
  if (latest && dayNumber(today) - dayNumber(latest) <= 1) {
    current = 1;
    let currentNumber = dayNumber(latest);
    for (let index = sharedDays.length - 2; index >= 0; index--) {
      const number = dayNumber(sharedDays[index]);
      if (number !== currentNumber - 1) break;
      current++;
      currentNumber = number;
    }
  }
  return { current, longest, didToday: sharedDays.includes(today), sharedDays };
};

export default function SharedStreakCompanion() {
  const person = readPerson();
  const [messages, setMessages] = useState<StreakMessage[]>([]);
  const [companion, setCompanion] = useState<Companion | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [newRecord, setNewRecord] = useState(false);
  const [happy, setHappy] = useState(false);
  const previousStreak = useRef<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const streak = useMemo(() => streakFrom(messages, now), [messages, now]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (previousStreak.current === null) { previousStreak.current = streak.current; return; }
    if (streak.current > previousStreak.current) {
      setHappy(true);
      const timer = window.setTimeout(() => setHappy(false), 1800);
      previousStreak.current = streak.current;
      return () => window.clearTimeout(timer);
    }
    previousStreak.current = streak.current;
  }, [streak.current]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [messageResult, companionResult] = await Promise.all([
        supabase.from("private_chat_messages").select("id,sender_id,created_at").order("created_at", { ascending: true }),
        supabase.from("couple_companion").select("id,name,coat,hat,glasses,accessory,updated_at,longest_streak").eq("id", true).maybeSingle(),
      ]);
      if (!alive) return;
      if (messageResult.data) setMessages(messageResult.data as StreakMessage[]);
      if (companionResult.data) {
        const state = companionResult.data as Companion;
        setCompanion(state);
        setNameDraft(state.name);
      }
    };
    void load();
    const channel = supabase.channel("shared-streak-companion").on("postgres_changes", { event: "*", schema: "public", table: "private_chat_messages" }, (payload) => {
      if (payload.eventType === "DELETE") setMessages((current) => current.filter((message) => message.id !== (payload.old as StreakMessage).id));
      else if (payload.eventType === "UPDATE") setMessages((current) => current.map((message) => message.id === (payload.new as StreakMessage).id ? payload.new as StreakMessage : message));
      else setMessages((current) => current.some((message) => message.id === (payload.new as StreakMessage).id) ? current : [...current, payload.new as StreakMessage]);
    }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "couple_companion" }, (payload) => {
      const next = payload.new as Companion;
      setCompanion(next);
      setNameDraft(next.name);
    }).subscribe();
    return () => { alive = false; void supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    if (!companion || streak.longest <= companion.longest_streak) return;
    setNewRecord(true);
    toast.success("A new shared streak record! 🔥", { description: `${streak.longest} days together. Your little hamster is cheering.` });
    void supabase.from("couple_companion").update({ longest_streak: streak.longest, updated_at: new Date().toISOString() }).eq("id", true);
  }, [companion, streak.longest]);

  async function saveName(event: FormEvent) {
    event.preventDefault();
    if (!companion || !nameDraft.trim() || nameDraft.trim() === companion.name) return;
    setSaving(true);
    const { data, error } = await supabase.from("couple_companion").update({ name: nameDraft.trim().slice(0, 32), updated_at: new Date().toISOString() }).eq("id", true).select("id,name,coat,hat,glasses,accessory,updated_at,longest_streak").single();
    if (error) toast.error("Couldn’t save the hamster’s name");
    else if (data) { setCompanion(data as Companion); toast("A new name for your little one 🐹"); }
    setSaving(false);
  }

  async function updateCosmetic(patch: Partial<Pick<Companion, "coat" | "hat" | "glasses" | "accessory">>) {
    if (!companion) return;
    const next = { ...companion, ...patch, updated_at: new Date().toISOString() };
    setCompanion(next);
    const { error } = await supabase.from("couple_companion").update({ ...patch, updated_at: next.updated_at }).eq("id", true);
    if (error) toast.error("Couldn’t save that hamster look");
  }

  const best = Math.max(companion?.longest_streak ?? 0, streak.longest);
  const unlocked = best > 0;
  const isLateCairo = new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo", hour: "numeric", hour12: false });
  const hour = Number(isLateCairo);
  const showReminder = !streak.didToday && hour >= 18;
  const unlockedHats = best >= 7;
  const unlockedAccessories = best >= 14;

  return <section className="streak-companion" aria-label="Shared chat streak">
    <div className="streak-topline"><div className="streak-flame">🔥</div><div className="streak-count"><span>Shared chat streak</span><strong>{streak.current} <small>day{streak.current === 1 ? "" : "s"}</small></strong></div><div className="streak-record"><span>Longest together</span><strong>{best} days</strong></div><button className="streak-settings" onClick={() => setShowCustom((open) => !open)} disabled={!unlocked}>{unlocked ? "Makeover" : "Pet unlocks after your first shared streak"}<Sparkles size={14} /></button></div>
    {showReminder && <div className="streak-reminder"><Heart size={13} fill="currentColor" /> Your flame is waiting for both of you today—send a message each before midnight in Cairo to keep it alive.</div>}
    {newRecord && <div className="record-toast">A new little record, made together ✨</div>}
    {unlocked && companion && <div className="hamster-row"><div className={`hamster-stage hamster-${companion.coat} ${(happy ? "hamster-celebrate" : "")}`}><svg className="hamster-svg" viewBox="0 0 180 142" role="img" aria-label={`${companion.name}, your shared hamster`}><ellipse cx="91" cy="125" rx="57" ry="8" fill="#76454c" opacity=".13"/><ellipse className="hamster-body" cx="91" cy="87" rx="53" ry="41" fill="currentColor"/><circle cx="49" cy="55" r="21" fill="#e9b99b"/><circle cx="49" cy="55" r="11" fill="#f5d6ca"/><circle cx="133" cy="55" r="21" fill="#e9b99b"/><circle cx="133" cy="55" r="11" fill="#f5d6ca"/><ellipse cx="91" cy="72" rx="47" ry="42" fill="#d99a78"/><ellipse cx="91" cy="85" rx="34" ry="29" fill="#fff0d9"/><ellipse className="hamster-blink" cx="73" cy="73" rx="4" ry="5" fill="#44313a"/><ellipse className="hamster-blink" cx="109" cy="73" rx="4" ry="5" fill="#44313a"/><ellipse cx="91" cy="86" rx="6" ry="4" fill="#bd6f74"/><path d="M85 94q6 6 12 0" fill="none" stroke="#6d4143" strokeWidth="2" strokeLinecap="round"/>{companion.glasses && <g className="hamster-glasses" fill="none" stroke="#624044" strokeWidth="3"><circle cx="73" cy="73" r="10"/><circle cx="109" cy="73" r="10"/><path d="M83 73h16M63 71l-8-2m64 2 8-2"/></g>}{companion.hat === "crown" ? <g><path d="M57 38l5-22 15 14 14-21 14 21 15-14 5 22Z" fill="#e8bd66" stroke="#b98346" strokeWidth="2"/><circle cx="91" cy="20" r="3" fill="#fff1c5"/></g> : companion.hat === "bow" ? <path d="M77 37q-23-22-25-3 1 12 22 8m17-5q23-22 25-3-1 12-22 8" fill="#d87f91" stroke="#b85b70" strokeWidth="2"/> : companion.hat === "beanie" ? <><path d="M55 43q3-27 36-28 33 1 36 28Z" fill="#aa6978"/><circle cx="91" cy="12" r="7" fill="#f4c8ce"/></> : null}{companion.accessory === "flower" && <g><circle cx="140" cy="93" r="5" fill="#f3b5c0"/><circle cx="147" cy="87" r="5" fill="#f3b5c0"/><circle cx="154" cy="93" r="5" fill="#f3b5c0"/><circle cx="147" cy="99" r="5" fill="#f3b5c0"/><circle cx="147" cy="93" r="3" fill="#e7bb64"/></g>}<path d="M67 113q-7 9-13 2m62-2q7 9 13 2" fill="none" stroke="#d99a78" strokeWidth="8" strokeLinecap="round"/></svg><span className="hamster-spark">✦</span></div><div className="hamster-copy"><span className="hamster-unlocked"><Heart size={12} fill="currentColor" /> Your shared companion</span><h3>{companion.name || "Our little one"} <span>🐹</span></h3><form className="hamster-name-form" onSubmit={saveName}><input aria-label="Hamster name" maxLength={32} value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} placeholder="Give your hamster a name" /><button disabled={saving || !nameDraft.trim()}>Save</button></form><p>Stays with you, even if a streak takes a pause.</p></div></div>}
    {unlocked && companion && showCustom && <div className="hamster-customizer"><div className="cosmetic-group"><span>Coat</span>{[["honey", "Honey"], ["cream", "Cream"], ["rose", "Rose"], ["cocoa", "Cocoa"]].map(([value, label]) => <button key={value} className={`coat-swatch coat-${value} ${companion.coat === value ? "selected" : ""}`} onClick={() => void updateCosmetic({ coat: value })} aria-label={`${label} coat`} title={`${label} coat`} />)}</div><div className="cosmetic-group"><span>Hat</span>{["none", "bow", ...(unlockedHats ? ["crown", "beanie"] : [])].map((hat) => <button key={hat} className={companion.hat === hat ? "cosmetic-selected" : ""} onClick={() => void updateCosmetic({ hat })}>{hat === "none" ? "No hat" : hat === "bow" ? "Bow" : hat === "crown" ? <><Crown size={13} /> Crown</> : "Beanie"}</button>)}</div><div className="cosmetic-group"><span>Little extras</span><button className={companion.glasses ? "cosmetic-selected" : ""} onClick={() => void updateCosmetic({ glasses: !companion.glasses })}><Glasses size={13} /> Glasses</button>{unlockedAccessories && <button className={companion.accessory === "flower" ? "cosmetic-selected" : ""} onClick={() => void updateCosmetic({ accessory: companion.accessory === "flower" ? "none" : "flower" })}>🌼 Flower</button>}</div><small className="cosmetic-unlock-note">Crown and beanie unlock at 7 days; extra accessories unlock at 14.</small></div>}
  </section>;
}
