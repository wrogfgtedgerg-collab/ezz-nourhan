import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Heart, ListMusic, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Person, readPerson } from "./Index";
import "./chat.css";

type Song = { id: string; video_id: string; youtube_url: string; title: string; thumbnail_url: string; added_by: string; is_favorite: boolean; created_at: string };
const identity = (person: Person) => person === "Ezz" ? "ezz" : "nourhan";

function youtubeId(raw: string) {
  try {
    const url = new URL(raw.trim());
    if (url.hostname === "youtu.be") return url.pathname.slice(1).match(/^[\w-]{11}$/)?.[0] ?? null;
    if (!/(^|\.)youtube\.com$/.test(url.hostname)) return null;
    const id = url.searchParams.get("v") ?? url.pathname.match(/\/(?:embed|shorts)\/([\w-]{11})/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

export default function Playlist() {
  const person = readPerson();
  const [songs, setSongs] = useState<Song[]>([]);
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!person) return;
    let alive = true;
    const load = async () => {
      const { data, error: loadError } = await supabase.from("couple_playlist").select("id,video_id,youtube_url,title,thumbnail_url,added_by,is_favorite,created_at").order("is_favorite", { ascending: false }).order("created_at", { ascending: false });
      if (!alive) return;
      if (loadError) setError("The playlist couldn’t load. Check your connection.");
      else setSongs((data ?? []) as Song[]);
    };
    void load();
    const channel = supabase.channel("our-shared-playlist").on("postgres_changes", { event: "*", schema: "public", table: "couple_playlist" }, (payload) => {
      if (payload.eventType === "DELETE") setSongs((current) => current.filter((song) => song.id !== (payload.old as Song).id));
      else setSongs((current) => [...current.filter((song) => song.id !== (payload.new as Song).id), payload.new as Song].sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite) || b.created_at.localeCompare(a.created_at)));
    }).subscribe();
    return () => { alive = false; void supabase.removeChannel(channel); };
  }, [person]);
  if (!person) return <Navigate to="/" replace />;

  async function addSong(event: FormEvent) {
    event.preventDefault();
    const videoId = youtubeId(url);
    if (!videoId || adding) { if (!videoId) setError("Paste a valid YouTube video link."); return; }
    setAdding(true);
    setError("");
    let title = `YouTube video · ${videoId}`;
    try {
      const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`);
      if (response.ok) title = (await response.json() as { title: string }).title.slice(0, 180);
    } catch { /* the ID and thumbnail remain usable if YouTube metadata is unavailable */ }
    const { error: insertError } = await supabase.from("couple_playlist").insert({ video_id: videoId, youtube_url: `https://www.youtube.com/watch?v=${videoId}`, title, thumbnail_url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, added_by: identity(person) });
    if (insertError) setError(insertError.code === "23505" ? "That song is already in your playlist." : "Couldn’t add the song. Please try again.");
    else setUrl("");
    setAdding(false);
  }

  async function toggleFavorite(song: Song) {
    const { error: updateError } = await supabase.from("couple_playlist").update({ is_favorite: !song.is_favorite }).eq("id", song.id);
    if (updateError) setError("Couldn’t update the favorite.");
  }
  async function removeSong(song: Song) {
    if (song.added_by !== identity(person)) return;
    const { error: deleteError } = await supabase.from("couple_playlist").delete().eq("id", song.id);
    if (deleteError) setError("Couldn’t remove that song.");
  }

  return <main className="chat-page playlist-page"><header className="chat-topbar"><Link to="/" className="back-home"><ArrowLeft size={17} /> <span>Back home</span></Link><div className="chat-title"><span className="chat-title-icon"><ListMusic size={18} /></span><span><strong>Our Playlist</strong><small>a little soundtrack for us</small></span></div><span className="playlist-person">{person === "Ezz" ? "❤️" : "💗"} {person}</span></header>
    <section className="playlist-shell"><div className="playlist-intro"><span className="shared-eyebrow">Songs that feel like us</span><h1>Our Playlist <span>🎵</span></h1><p>A shared collection of little memories, one song at a time.</p></div>
      <form className="playlist-add" onSubmit={addSong}><input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Paste a YouTube link…" aria-label="YouTube link" /><button disabled={adding || !url.trim()}><Plus size={17} />{adding ? "Adding…" : "Add a song"}</button></form>
      {error && <p className="playlist-error" role="alert">{error}</p>}
      <div className="song-grid">{songs.map((song) => <article className={`song-card ${song.is_favorite ? "favorite-song" : ""}`} key={song.id}><div className="song-cover"><img src={song.thumbnail_url} alt="" loading="lazy" /><div className="song-cover-shade" />{song.is_favorite && <span className="favorite-badge"><Heart size={12} fill="currentColor" /> Our favorite</span>}<span className="song-added">Added by {song.added_by === "ezz" ? "Ezz ❤️" : "Nourhan 💗"}</span></div><div className="song-details"><div className="song-title-row"><h2>{song.title}</h2><button className={`favorite-toggle ${song.is_favorite ? "active" : ""}`} onClick={() => void toggleFavorite(song)} aria-label={song.is_favorite ? "Remove favorite" : "Mark favorite"}><Heart size={17} fill={song.is_favorite ? "currentColor" : "none"} /></button></div><details className="song-player"><summary>Play song</summary><iframe src={`https://www.youtube-nocookie.com/embed/${song.video_id}?rel=0`} title={song.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></details><div className="song-footer"><span>{new Date(song.created_at).toLocaleDateString()}</span>{song.added_by === identity(person) && <button onClick={() => void removeSong(song)} aria-label="Remove song"><Trash2 size={15} /> Remove</button>}</div></div></article>)}</div>
      {songs.length === 0 && <div className="playlist-empty"><span>🎶</span><h2>Let’s add our first song</h2><p>Paste a YouTube link above and keep a little memory here.</p></div>}
    </section>
  </main>;
}
