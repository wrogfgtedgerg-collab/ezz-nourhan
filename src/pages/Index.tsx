import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Crown, Heart, LockKeyhole, MessageCircleHeart, Sparkles } from "lucide-react";
import InstallAppButton from "@/components/InstallAppButton";
import CouplePulse from "@/components/CouplePulse";
import "./chat.css";

export type Person = "Ezz" | "Nourhan";
export const PERSON_KEY = "ezz-nourhan-chat-person";
export const readPerson = (): Person | null => {
  const saved = localStorage.getItem(PERSON_KEY);
  return saved === "Ezz" || saved === "Nourhan" ? saved : null;
};

export default function Index() {
  const [person, setPerson] = useState<Person | null>(readPerson);
  const [step, setStep] = useState<"welcome" | "select" | "home">("welcome");
  useEffect(() => {
    if (step !== "welcome") return;
    const timer = window.setTimeout(() => setStep("select"), 6500);
    return () => window.clearTimeout(timer);
  }, [step]);

  const choose = (name: Person) => {
    localStorage.setItem(PERSON_KEY, name);
    setPerson(name);
    setStep("home");
  };
  const switchAccount = () => {
    localStorage.removeItem(PERSON_KEY);
    setPerson(null);
    setStep("select");
  };

  if (step === "welcome") return (
    <main className="love-intro">
      <div className="intro-glow" aria-hidden="true" />
      <span className="intro-spark intro-spark-one">✦</span><span className="intro-spark intro-spark-two">✧</span>
      <section className="intro-letter">
        <span className="intro-kicker"><Heart size={14} fill="currentColor" /> A note from Ezz</span>
        <h1>To My Sweety,<br /><span>Nourhan</span> <span className="intro-heart">❤️</span></h1>
        <p className="intro-copy">I made this little world just for you.<br />Every detail, every color, and every little moment here reminds me of you.<br />Welcome to our own little world, my Queen.<br /><em>I love you endlessly.</em></p>
        <div className="intro-signature"><span />Always yours, Ezz</div>
        <button className="intro-continue" onClick={() => setStep("select")}>Step into our world <ArrowRight size={16} /></button>
      </section>
      <div className="intro-hearts" aria-hidden="true"><span>♡</span><span>♡</span><span>♡</span><span>♡</span><span>♡</span></div>
    </main>
  );

  if (step === "select" || !person) return (
    <main className="welcome-screen character-screen">
      <section className="welcome-card character-card">
        <div className="welcome-mark"><Sparkles size={22} /></div>
        <span className="eyebrow">The two hearts in this story</span>
        <h1>Who’s stepping in?</h1>
        <p className="welcome-copy">Choose your character and come home to our little world.</p>
        <div className="character-options">
          <button className="character-choice ezz-character" onClick={() => choose("Ezz")}><span className="character-art ezz-art"><span>❤️</span><i>✦</i></span><span className="character-copy"><strong>Ezz</strong><small>Man Who Loves The Queen ❤️</small></span><ArrowUpRight className="character-arrow" size={19} /></button>
          <button className="character-choice nourhan-character" onClick={() => choose("Nourhan")}><span className="character-art nourhan-art"><span>💗</span><i><Crown size={13} /></i></span><span className="character-copy"><strong>Nourhan</strong><small>The Queen 👑</small></span><ArrowUpRight className="character-arrow" size={19} /></button>
        </div>
        <InstallAppButton />
        <p className="privacy-note"><LockKeyhole size={14} /> Name-only selection is not identity verification. Anyone with the website link can choose either character and access shared content.</p>
      </section>
    </main>
  );

  return (
    <main className="site-shell">
      <header className="site-toolbar">
        <a className="site-brand" href="/ana-w-el-nona.html"><Heart size={17} fill="currentColor" /> ana w el nona</a>
        <div className="site-actions"><span className="signed-in-pill"><span>{person === "Ezz" ? "❤️" : "💗"}</span>{person}</span><Link className="chat-nav-link" to="/chat"><MessageCircleHeart size={17} /> Our Private Chat ❤️</Link><Link className="playlist-nav-link" to="/playlist">Our Playlist ♡</Link><InstallAppButton /><button className="switch-button" onClick={switchAccount}>Switch character</button></div>
      </header>
      <CouplePulse person={person} />
      <iframe title="ana w el nona — Ezz & Nourhan" src="/ana-w-el-nona.html" className="original-site-frame" />
    </main>
  );
}
