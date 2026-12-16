"use client";
import { useEffect, useMemo, useState } from "react";
import { Search, Play, Radio, CalendarDays, Clapperboard, LogIn, LogOut, RefreshCw, Sparkles, Ticket, ChevronRight, Menu, X } from "lucide-react";
import VideoPlayer from "@/components/VideoPlayer";
import RedeemForm from "@/components/RedeemForm";
import { supabaseBrowser } from "@/lib/supabase-browser";

type Show = {
  id: string;
  title: string;
  starts_at: string;
  ends_at?: string | null;
  location?: string | null;
  description?: string | null;
  designs?: any;
  external_id?: string | null;
};
type CardItem = { id?: string; title?: string; name?: string; date?: string; img?: string; image?: string; url?: string; video_url?: string; [key: string]: any };

const isUuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export default function Home() {
  const [shows, setShows] = useState<Show[]>([]);
  const [replays, setReplays] = useState<CardItem[]>([]);
  const [theaterApi, setTheaterApi] = useState<CardItem[]>([]);
  const [selectedShow, setSelectedShow] = useState<Show | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"live" | "schedule" | "replay">("live");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [playbackUrl, setPlaybackUrl] = useState("");
  const [playbackMessage, setPlaybackMessage] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [hasGrant, setHasGrant] = useState(false);
  const [theaterError, setTheaterError] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const client = supabaseBrowser();
      const [{ data: rows, error: showError }, theaterResult, replayResult] = await Promise.all([
        client.from("schedules").select("id,title,starts_at,ends_at,location,description,designs,external_id").order("starts_at", { ascending: false }).limit(30),
        fetch("/api/theater", { cache: "no-store" }).then(r => r.json()).catch(() => null),
        fetch("/api/replay", { cache: "no-store" }).then(r => r.json()).catch(() => null)
      ]);
      if (showError) throw showError;
      const items = (rows || []) as Show[];
      setShows(items);
      if (!selectedShow && items.length) setSelectedShow(items[0]);
      setTheaterError(theaterResult && !Array.isArray(theaterResult) && theaterResult.error ? String(theaterResult.error) : "");
      setTheaterApi(Array.isArray(theaterResult) ? theaterResult : Array.isArray(theaterResult?.data) ? theaterResult.data : []);
      setReplays(Array.isArray(replayResult) ? replayResult : Array.isArray(replayResult?.data) ? replayResult.data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    let client: ReturnType<typeof supabaseBrowser> | undefined;
    try {
      client = supabaseBrowser();
      client.auth.getSession().then(({ data }) => { setUser(data.session?.user.email ?? null); setUserId(data.session?.user.id ?? null); });
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        setUser(session?.user.email ?? null);
        setUserId(session?.user.id ?? null);
        if (!session) { setUnlocked(false); setPlaybackUrl(""); setAccessToken(""); }
      });
      return () => data.subscription.unsubscribe();
    } catch { return; }
  }, []);

  // User yang sudah pernah redeem tidak perlu memasukkan token lagi.
  useEffect(() => {
    setHasGrant(false);
    if (!userId || !selectedShow || !isUuid(selectedShow.id)) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabaseBrowser().from("show_access_grants").select("schedule_id").eq("user_id", userId).eq("schedule_id", selectedShow.id).maybeSingle();
        if (!cancelled) setHasGrant(Boolean(data));
      } catch { /* abaikan, form redeem tetap tersedia */ }
    })();
    return () => { cancelled = true; };
  }, [userId, selectedShow?.id]);

  const filteredShows = useMemo(() => shows.filter(s => `${s.title} ${s.location || ""}`.toLowerCase().includes(query.toLowerCase())), [shows, query]);
  const scheduleCards: any[] = shows.length ? shows : theaterApi;
  const selectedPoster = (selectedShow?.designs && (selectedShow.designs.poster || selectedShow.designs.image || selectedShow.designs.thumbnail)) || null;

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setAuthMessage("");
    try {
      const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
      setAuthMessage(error?.message || "Login berhasil.");
      if (!error) setLoginOpen(false);
    } catch (e) { setAuthMessage(e instanceof Error ? e.message : "Login gagal."); }
  }
  async function logout() {
    await supabaseBrowser().auth.signOut();
    setUser(null); setUserId(null); setHasGrant(false); setUnlocked(false); setPlaybackUrl(""); setAccessToken("");
  }
  async function openCurrent() {
    const { data } = await supabaseBrowser().auth.getSession();
    if (!data.session) { setPlaybackMessage("Login dahulu untuk menonton."); return; }
    await openPlayback(data.session.access_token);
  }
  async function openPlayback(token: string) {
    if (!selectedShow) return;
    setAccessToken(token);
    setPlaybackUrl("");
    setPlaybackMessage("Menghubungkan ke playback…");
    try {
      const response = await fetch(`/api/playback?showId=${encodeURIComponent(selectedShow.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Token valid tapi show belum live: tetap terbuka, user bisa coba lagi.
        setUnlocked(data.code === "NOT_LIVE" || data.code === "NO_URL" || data.code === "HOST_REJECTED" || data.code === "UPSTREAM");
        setPlaybackMessage(data.code === "NOT_LIVE" ? "Token valid. Show belum live — coba lagi saat show dimulai." : (data.error || "Playback belum tersedia."));
        return;
      }
      setPlaybackUrl(data.url);
      setUnlocked(true);
      setPlaybackMessage("Akses show aktif.");
    } catch {
      setUnlocked(true);
      setPlaybackMessage("Gagal menghubungi playback. Coba lagi.");
    }
  }

  return <main className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#"><span className="brand-icon">B</span><span>BAYZZ<span className="brand-pink">STREAM</span></span></a>
      <div className="side-label">MENU UTAMA</div>
      <button className={tab === "live" ? "side-link active" : "side-link"} onClick={() => setTab("live")}><Radio size={17}/> Live show <span className="side-live"/></button>
      <button className={tab === "schedule" ? "side-link active" : "side-link"} onClick={() => setTab("schedule")}><CalendarDays size={17}/> Jadwal teater</button>
      <button className={tab === "replay" ? "side-link active" : "side-link"} onClick={() => setTab("replay")}><Clapperboard size={17}/> Replay show</button>
      <div className="side-bottom"><div className="side-promo"><Sparkles size={17}/><b>Stay in the loop</b><p>Jangan sampai ketinggalan show favoritmu.</p></div><small>FAN STREAMING HUB</small></div>
    </aside>

    <div className="main-area">
      <header className="topbar">
        <div className="mobile-brand"><span className="brand-icon">B</span> BAYZZSTREAM</div>
        <div className="breadcrumb">DISCOVER <ChevronRight size={13}/> {tab === "live" ? "LIVE SHOW" : tab === "schedule" ? "THEATER SCHEDULE" : "REPLAY LIBRARY"}</div>
        <div className="top-actions">
          <button className="icon-button" onClick={loadData} aria-label="Refresh"><RefreshCw size={16}/></button>
          {user ? <button className="account-button" onClick={logout}><LogOut size={15}/> Keluar</button> : <button className="account-button" onClick={() => setLoginOpen(true)}><LogIn size={15}/> Login</button>}
        </div>
      </header>

      <section className="welcome">
        <div><div className="eyebrow"><span className="eyebrow-dot"/> YOUR DAILY IDOL UPDATE</div><h1>Find your next<br/><em>favorite show.</em></h1><p>Live stage, theater schedule, and replay collection — all in one place.</p></div>
        <div className="welcome-art"><div className="art-ring ring-a"/><div className="art-ring ring-b"/><div className="art-star">推し<span>!</span></div><div className="art-caption">BAYZZSTREAM ORIGINAL</div></div>
      </section>

      <section className="search-row">
        <div className="search-field"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cari show, theater, atau replay…"/></div>
        <div className="quick-filter"><span>EXPLORE</span><button className={tab==="live"?"chosen":""} onClick={()=>setTab("live")}>Live</button><button className={tab==="schedule"?"chosen":""} onClick={()=>setTab("schedule")}>Schedule</button><button className={tab==="replay"?"chosen":""} onClick={()=>setTab("replay")}>Replay</button></div>
      </section>

      {error && <div className="error-note">{error}. Pastikan konfigurasi Supabase sudah terisi.</div>}

      {tab === "live" && <section className="catalog-section">
        <div className="section-heading"><div><span className="section-kicker">ON AIR / FEATURED</span><h2>Live <em>show</em></h2></div><span className="count-label">{shows.length} SHOW TERSIMPAN</span></div>
        <div className="live-grid">
          <div className="player-panel">
            <div className="player-heading"><span className="live-badge"><i/> LIVE ACCESS</span><span className="tiny-muted">TOKEN REQUIRED</span></div>
            {unlocked && playbackUrl ? <VideoPlayer src={playbackUrl}/> : <div className="locked-player"><div className="lock-symbol"><Ticket size={25}/></div><b>{unlocked ? "Show access unlocked" : "Unlock this show"}</b><p>{playbackMessage || "Masukkan token redeem yang kamu miliki untuk membuka akses menonton."}</p>{unlocked && <button className="primary" onClick={openCurrent}>Coba muat lagi</button>}{!unlocked && selectedShow && hasGrant && <button className="primary" onClick={openCurrent}>Tonton sekarang</button>}{!unlocked && selectedShow && !hasGrant && (isUuid(selectedShow.id) ? <RedeemForm scheduleId={selectedShow.id} onSuccess={openPlayback}/> : <small>Show ini belum tersinkron ke Supabase, jadi belum bisa di-redeem.</small>)}</div>}
            <div className="player-footer"><div><b>{selectedShow?.title || "Pilih show untuk ditonton"}</b><small>{selectedShow ? new Date(selectedShow.starts_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}) : "Belum ada jadwal show di database."}</small></div><span className="hd-tag">HLS PLAYER</span></div>
          </div>
          <div className="show-list">
            <div className="list-title"><b>Available shows</b><span>{filteredShows.length} items</span></div>
            {loading ? <div className="empty-state">Memuat show…</div> : filteredShows.length ? filteredShows.slice(0,7).map(show=><button className={selectedShow?.id===show.id?"show-row selected":"show-row"} key={show.id} onClick={()=>{setSelectedShow(show);setUnlocked(false);setPlaybackUrl("");setPlaybackMessage("");}}><div className="show-thumb">{show.designs?.poster || show.designs?.image ? <img src={show.designs.poster || show.designs.image} alt=""/> : <span>48</span>}</div><div className="show-info"><b>{show.title}</b><small>{new Date(show.starts_at).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})}</small></div><ChevronRight size={15}/></button>) : <div className="empty-state">Belum ada show. Jadwal yang disinkronkan ke Supabase akan muncul di sini.</div>}
          </div>
        </div>
      </section>}

      {tab === "schedule" && <section className="catalog-section"><div className="section-heading"><div><span className="section-kicker">THEATER / CALENDAR</span><h2>Jadwal <em>teater</em></h2></div><span className="count-label">JKT48 CONNECT</span></div><div className="poster-grid">{(filteredShows.length ? filteredShows : scheduleCards).map((show:any,i:number)=>{const poster=show.designs?.poster || show.designs?.image || show.img || show.image; const date=show.starts_at ? new Date(show.starts_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}) : (show.date || show.datetime || "Jadwal teater"); return <button className="poster-card" key={show.id || show.external_id || i} onClick={()=>{if(isUuid(show.id)){setSelectedShow(show as Show);setTab("live");setUnlocked(false);setPlaybackUrl("");setPlaybackMessage("");}}}><div className="poster-art">{poster ? <img src={poster} alt=""/> : <div className="poster-fallback"><span>JKT48</span><b>THEATER SHOW</b></div>}</div><div className="poster-copy"><b>{show.title || show.name || show.show_name || "JKT48 Theater Show"}</b><small>{date}</small><span>{show.location || "JKT48 Theater"}</span></div></button>})}</div>{!scheduleCards.length && <div className="empty-state">{theaterError ? `Jadwal belum bisa dimuat: ${theaterError}` : "Jadwal belum tersedia dari API maupun Supabase."}</div>}</section>}

      {tab === "replay" && <section className="catalog-section"><div className="section-heading"><div><span className="section-kicker">ARCHIVE / WATCH AGAIN</span><h2>Replay <em>library</em></h2></div><span className="count-label">{replays.length} REPLAY</span></div><div className="poster-grid">{replays.map((item,i)=><article className="poster-card" key={item.schedule_id || item.id || i}><div className="poster-art">{item.designs?.poster || item.designs?.image ? <img src={item.designs.poster || item.designs.image} alt=""/> : <div className="poster-fallback"><Play size={25}/><b>REPLAY</b></div>}</div><div className="poster-copy"><b>{item.title || item.name || "JKT48 Show Replay"}</b><small>{item.starts_at ? new Date(item.starts_at).toLocaleDateString("id-ID") : (item.date || "")}</small><span>Replay tersedia · akses dengan kode replay</span></div></article>)}</div>{!replays.length && <div className="empty-state">Belum ada data replay dari API.</div>}</section>}

      <footer className="site-footer"><span>BAYZZSTREAM</span><span>Unofficial fan-made community project. Not affiliated with JKT48.</span><b>Copyright © {new Date().getFullYear()} BAYZZSTREAM</b></footer>
    </div>

    {loginOpen && <div className="modal-backdrop" onClick={()=>setLoginOpen(false)}><form className="login-modal" onSubmit={login} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setLoginOpen(false)}><X size={18}/></button><span className="section-kicker">MEMBER ACCESS</span><h2>Welcome back.</h2><p>Login menggunakan email dan password akun BAYZZSTREAM.</p><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="primary full" type="submit">Login sekarang</button>{authMessage && <small className="auth-message">{authMessage}</small>}</form></div>}
  </main>;
}