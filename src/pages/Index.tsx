import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Heart, LockKeyhole, MessageCircleHeart, Music2, Sparkles } from "lucide-react";
import InstallAppButton from "@/components/InstallAppButton";
import "./chat.css";
import "./upgrade.css";

export type Person = "Ezz" | "Nourhan";
export const PERSON_KEY = "ezz-nourhan-chat-person";
export const readPerson = (): Person | null => {
  const saved = localStorage.getItem(PERSON_KEY);
  return saved === "Ezz" || saved === "Nourhan" ? saved : null;
};
type EntryStep = "letter" | "characters";

export default function Index() {
  const [person, setPerson] = useState<Person | null>(readPerson);
  const [step, setStep] = useState<EntryStep>(() => sessionStorage.getItem("ezz-nourhan-welcome-seen") === "yes" ? "characters" : "letter");
  useEffect(() => {
    if (person || step !== "letter") return;
    const timer = window.setTimeout(() => { sessionStorage.setItem("ezz-nourhan-welcome-seen", "yes"); setStep("characters"); }, 6400);
    return () => window.clearTimeout(timer);
  }, [person, step]);

  function choose(name: Person) {
    localStorage.setItem(PERSON_KEY, name);
    sessionStorage.setItem("ezz-nourhan-welcome-seen", "yes");
    setPerson(name);
  }
  function switchAccount() {
    localStorage.removeItem(PERSON_KEY);
    setPerson(null);
    setStep("characters");
  }

  if (!person && step === "letter") return <main className="love-letter-screen"><div className="letter-glow" /><span className="floating-heart heart-a">♡</span><span className="floating-heart heart-b">♡</span><span className="floating-heart heart-c">♡</span><article className="love-letter-card"><span className="letter-overline"><Sparkles size={13} /> A note from Ezz</span><h1>To My Sweety,<br /><em>Nourhan</em> <span>❤️</span></h1><div className="letter-divider"><i /><Heart size={15} fill="currentColor" /><i /></div><p>I made this little world just for you.<br />Every detail, every color, and every little moment here reminds me of you.<br />Welcome to our own little world, my Queen.<br /><strong>I love you endlessly.</strong></p><div className="signature">Always yours <span>— Ezz</span></div><button className="letter-continue" onClick={() => { sessionStorage.setItem("ezz-nourhan-welcome-seen", "yes"); setStep("characters"); }}>Step into our world <ArrowRight size={16} /></button></article></main>;

  if (!person) return <main className="welcome-screen character-screen"><section className="welcome-card character-card"><div className="welcome-mark"><Heart fill="currentColor" size={24} /></div><span className="eyebrow">Our little world</span><h1>Who’s here, love?</h1><p className="welcome-copy">Choose your character to step inside.</p><div className="character-options"><button className="character-choice ezz-character" onClick={() => choose("Ezz")}><span className="character-avatar">❤️</span><span className="character-name">Ezz</span><span className="character-subtitle">Man Who Loves The Queen ❤️</span><ArrowUpRight size={18} /></button><button className="character-choice nourhan-character" onClick={() => choose("Nourhan")}><span className="character-avatar">💗</span><span className="character-name">Nourhan</span><span className="character-subtitle">The Queen 👑</span><ArrowUpRight size={18} /></button></div><div className="welcome-install"><InstallAppButton /></div><p className="privacy-note"><LockKeyhole size={14} /> This is name-only selection, not authentication. Either visitor can choose either character and access the shared features.</p></section></main>;

  return <main className="home-dashboard"><header className="site-toolbar"><a className="site-brand" href="/"><Heart size={17} fill="currentColor" /> our little world</a><div className="site-actions"><span className="signed-in-pill"><span>{person === "Ezz" ? "❤️" : "💗"}</span>{person}</span><Link className="chat-nav-link" to="/chat"><MessageCircleHeart size={17} /> Our Private Chat ❤️</Link><Link className="playlist-nav-link" to="/playlist"><Music2 size={16} /> Our Playlist</Link><InstallAppButton /><button className="switch-button" onClick={switchAccount}>Switch character</button></div></header><section className="home-welcome"><span className="shared-eyebrow">A place made for the two of you</span><h1>Welcome home, {person === "Ezz" ? "Ezz" : "Nourhan"} <span>{person === "Ezz" ? "❤️" : "💗"}</span></h1><p>Little notes, shared moments, and the songs that feel like us.</p><div className="home-links"><Link className="home-feature-card chat-feature" to="/chat"><span className="feature-icon"><MessageCircleHeart size={22} /></span><span className="feature-copy"><strong>Our Private Chat</strong><small>Messages, moods, streaks & our tiny hamster</small></span><ArrowRight size={17} /></Link><Link className="home-feature-card playlist-feature" to="/playlist"><span className="feature-icon"><Music2 size={22} /></span><span className="feature-copy"><strong>Our Playlist</strong><small>Little memories, one song at a time</small></span><ArrowRight size={17} /></Link></div><p className="home-privacy"><LockKeyhole size={13} /> Name selection is not identity verification. Anyone with access can act as either character.</p></section></main>;
}
