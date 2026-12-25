import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Heart, LockKeyhole, MessageCircleHeart } from "lucide-react";
import InstallAppButton from "@/components/InstallAppButton";
import "./chat.css";

export type Person = "Ezz" | "Nourhan";
export const PERSON_KEY = "ezz-nourhan-chat-person";
export const readPerson = (): Person | null => {
  const saved = localStorage.getItem(PERSON_KEY);
  return saved === "Ezz" || saved === "Nourhan" ? saved : null;
};

export default function Index() {
  const [person, setPerson] = useState<Person | null>(readPerson);
  const choose = (name: Person) => {
    localStorage.setItem(PERSON_KEY, name);
    setPerson(name);
  };
  const switchAccount = () => {
    localStorage.removeItem(PERSON_KEY);
    setPerson(null);
  };

  if (!person) return (
    <main className="welcome-screen">
      <section className="welcome-card">
        <div className="welcome-mark"><Heart fill="currentColor" size={24} /></div>
        <span className="eyebrow">A little place for us</span>
        <h1>Who’s here, love?</h1>
        <p className="welcome-copy">Choose your name to step into your shared little world.</p>
        <div className="name-options">
          <button className="name-choice ezz-choice" onClick={() => choose("Ezz")}><span className="person-emoji">❤️</span><span><strong>Ezz</strong><small>Come on in</small></span><ArrowUpRight size={18} /></button>
          <button className="name-choice nourhan-choice" onClick={() => choose("Nourhan")}><span className="person-emoji">💗</span><span><strong>Nourhan</strong><small>Your place is here</small></span><ArrowUpRight size={18} /></button>
        </div>
        <div className="welcome-install"><InstallAppButton /></div>
        <p className="privacy-note"><LockKeyhole size={14} /> Name selection is remembered on this device, but it does not verify identity or protect chat privacy. Anyone who can open this site can choose either name and view or send messages.</p>
      </section>
    </main>
  );

  return (
    <main className="site-shell">
      <header className="site-toolbar">
        <a className="site-brand" href="/ana-w-el-nona.html"><Heart size={17} fill="currentColor" /> ana w el nona</a>
        <div className="site-actions"><span className="signed-in-pill"><span>{person === "Ezz" ? "❤️" : "💗"}</span>{person}</span><Link className="chat-nav-link" to="/chat"><MessageCircleHeart size={17} /> Our Private Chat ❤️</Link><InstallAppButton /><button className="switch-button" onClick={switchAccount}>Switch name</button></div>
      </header>
      <iframe title="ana w el nona — Ezz & Nourhan" src="/ana-w-el-nona.html" className="original-site-frame" />
    </main>
  );
}
