import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, Heart, Music2, Plus, Trash2, Youtube } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readPerson } from "./Index";
import "./playlist.css";

type Song = { id: string; video_id: string; youtube_url: string; title: string; thumbnail_url: string; added_by: "ezz" | "nourhan"; is_favorite: boolean; created_at: string };
const firstSongId = "nZscnUakuJw";
function youtubeId(value: string) {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.replace(/^www\./, "");
    const id = host === "youtu.be" ? url.pathname.slice(1) : host === "youtube.com" || host === "m.youtube.com" ? url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1] : null;
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

export default function Playlist() {
  const person = readPerson();
  const [songs, setSongs] = useState<Song[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [playing, setPlaying] = useState<Song | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    supabase.from("couple_playlist").select("id,video_id,youtube_url,title,thumbnail_url,added_by,is_favorite,created_at").order("created_at", { ascending: true }).then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setError("The shared playlist couldn’t load. Please check your connection.");
      else setSongs((data ?? []) as Song[]);
      setLoading(false);
    });
    const channel = supabase.channel("our-shared-playlist").on("postgres_changes", { event: "INSERT", schema: "public", table: "couple_playlist" }, (payload) => {
      setSongs((current) => current.some((song) => song.id === (payload.new as Song).id) ? current : [...current, payload.new as Song].sort((a, b) => a.created_at.localeCompare(b.created_at)));
    }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "couple_playlist" }, (payload) => {
      setSongs((current) => current.map((song) => song.id === (payload.new as Song).id ? payload.new as Song : song));
    }).on("postgres_changes", { event: "DELETE", schema: "public", table: "couple_playlist" }, (payload) => {
      setSongs((current) => current.filter((song) => song.id !== (payload.old as Song).id));
    }).subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, []);

  if (!person) return <Navigate to="/" replace />;

  async function addSong(event: FormEvent) {
    event.preventDefault();
    const id = youtubeId(videoUrl);
    if (!id) { toast.error("Add a valid YouTube video link."); return; }
    if (songs.some((song) => song.video_id === id)) { toast("That song is already in your playlist."); return; }
    if (adding || !person) return;
    setAdding(true);
    setError("");
    const cleanUrl = `https://www.youtube.com/watch?v=${id}`;
    let title = "YouTube video";
    try {
      const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`);
      if (response.ok) {
        const metadata = await response.json() as { title?: string };
        if (metadata.title) title = metadata.title.slice(0, 180);
      }
    } catch { /* Keep a safe video-title fallback when YouTube metadata is unavailable. */ }
    const thumbnail_url = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    const { data, error: insertError } = await supabase.from("couple_playlist").insert({ video_id: id, youtube_url: cleanUrl, title, thumbnail_url, added_by: person === "Ezz" ? "ezz" : "nourhan", is_favorite: false }).select("id,video_id,youtube_url,title,thumbnail_url,added_by,is_favorite,created_at").single();
    if (insertError) toast.error("Couldn’t add that song. Try again.");
    else if (data) { setSongs((current) => current.some((song) => song.id === data.id) ? current : [...current, data as Song]); setVideoUrl(""); toast.success("Added to your shared playlist 🎵"); }
    setAdding(false);
  }

  async function toggleFavorite(song: Song) {
    const { error: updateError } = await supabase.from("couple_playlist").update({ is_favorite: !song.is_favorite }).eq("id", song.id);
    if (updateError) toast.error("Couldn’t update the favorite right now.");
  }

  async function removeSong(song: Song) {
    if (!person || song.added_by !== (person === "Ezz" ? "ezz" : "nourhan")) return;
    const { error: removeError } = await supabase.from("couple_playlist").delete().eq("id", song.id);
    if (removeError) toast.error("Couldn’t remove that song.");
    else if (playing?.id === song.id) setPlaying(null);
  }

  return <main className="playlist-page"><header className="playlist-top"><Link to="/" className="back-home"><ArrowLeft size={17} /> Back home</Link><div className="playlist-brand"><span><Music2 size={17} /></span><div><strong>Our Playlist</strong><small>songs that feel like us</small></div></div><span className="playlist-count">{songs.length} {songs.length === 1 ? "song" : "songs"}</span></header><div className="playlist-content"><section className="playlist-intro"><div className="playlist-intro-icon"><Music2 size={24} /></div><span className="eyebrow">Our little soundtrack</span><h1>Our Playlist</h1><p>A shared collection of the songs that find their way into our story.</p></section>
    {error && <div className="playlist-error" role="alert">{error}</div>}
    {playing && <section className="song-player-card"><div><span className="eyebrow">Now playing</span><h2>{playing.title}</h2><p>Added by {playing.added_by === "ezz" ? "Ezz" : "Nourhan"}</p></div><iframe title={`Play ${playing.title} on YouTube`} src={`https://www.youtube-nocookie.com/embed/${playing.video_id}?autoplay=1&rel=0&playsinline=1`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></section>}
    <section className="playlist-grid" aria-label="Shared songs">{loading ? <div className="playlist-empty">Opening your songbook…</div> : songs.length === 0 ? <div className="playlist-empty"><span>♫</span><h2>Your songbook is waiting</h2><p>Add the first song that makes you think of each other.</p></div> : songs.map((song) => <article className={`song-card ${song.video_id === firstSongId ? "song-first" : ""}`} key={song.id}><button className="song-cover" onClick={() => setPlaying(song)} aria-label={`Play ${song.title}`}><img src={song.thumbnail_url} alt="" loading="lazy" /><span><Youtube size={20} fill="currentColor" /></span></button><div className="song-card-body"><div className="song-card-top"><div><small>{song.video_id === firstSongId ? "OUR FIRST SONG" : `ADDED BY ${song.added_by.toUpperCase()}`}</small><h2>{song.title}</h2></div><button className={`favorite-song ${song.is_favorite ? "is-favorite" : ""}`} onClick={() => void toggleFavorite(song)} aria-label={song.is_favorite ? "Remove from favorites" : "Add to favorites"}><Heart size={16} fill={song.is_favorite ? "currentColor" : "none"} /></button></div><div className="song-card-actions"><button onClick={() => setPlaying(song)}><Youtube size={14} /> Play on YouTube</button>{song.added_by === (person === "Ezz" ? "ezz" : "nourhan") && <button className="remove-song" onClick={() => void removeSong(song)} aria-label={`Remove ${song.title}`}><Trash2 size={14} /></button>}</div></div></article>)}</section>
    <form className="add-song-form" onSubmit={(event) => void addSong(event)}><div className="add-song-copy"><span className="add-song-icon"><Plus size={17} /></span><div><strong>Add a song to us</strong><small>Paste any YouTube video link</small></div></div><div className="add-song-input"><input value={videoUrl} onChange={(event) => setVideoUrl(event.target.value)} placeholder="https://youtube.com/watch?v=…" aria-label="YouTube video link" type="url" /><button disabled={adding || !videoUrl.trim()}>{adding ? "Adding…" : "Add song"}</button></div></form>
    </div></main>;
}
