"use client";
import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { Maximize, Minimize } from "lucide-react";

type Level = { index: number; label: string };

export default function VideoPlayer({ src }: { src?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [message, setMessage] = useState("Menunggu sumber playback…");
  const [levels, setLevels] = useState<Level[]>([]);
  const [quality, setQuality] = useState(-1); // -1 = Auto
  const [full, setFull] = useState(false);

  useEffect(() => {
    const el = video.current;
    setLevels([]); setQuality(-1);
    if (!el || !src) return;
    if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(src); hls.attachMedia(el);
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        const seen = new Set<number>();
        const list = data.levels
          .map((l, index) => ({ index, height: l.height || 0 }))
          .filter(l => l.height && !seen.has(l.height) && seen.add(l.height))
          .sort((a, b) => b.height - a.height)
          .map(l => ({ index: l.index, label: `${l.height}p` }));
        setLevels(list);
        setMessage("Stream siap diputar.");
      });
      hls.on(Hls.Events.ERROR, (_e, data) => { if (data.fatal) setMessage("Stream gagal dimuat. Coba muat ulang."); });
      return () => { hls.destroy(); hlsRef.current = null; };
    }
    if (el.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari/iOS: pemutar bawaan, pilihan resolusi diatur otomatis oleh sistem.
      el.src = src; setMessage("Stream siap diputar.");
      return () => { el.removeAttribute("src"); el.load(); };
    }
    setMessage("Browser ini tidak mendukung HLS.");
  }, [src]);

  useEffect(() => {
    const onChange = () => {
      const active = Boolean(document.fullscreenElement);
      setFull(active);
      if (!active) { try { (screen.orientation as any)?.unlock?.(); } catch { /* abaikan */ } }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function chooseQuality(value: number) {
    setQuality(value);
    if (hlsRef.current) hlsRef.current.currentLevel = value; // -1 = auto
  }

  async function toggleFull() {
    const box = wrap.current;
    const el = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!box || !el) return;
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    if (box.requestFullscreen) {
      await box.requestFullscreen().catch(() => {});
      try { await (screen.orientation as any)?.lock?.("landscape"); } catch { /* iOS/desktop tidak mendukung kunci orientasi */ }
    } else if (el.webkitEnterFullscreen) {
      el.webkitEnterFullscreen(); // iPhone: layar penuh bawaan, otomatis lanskap
    }
  }

  return <div className="video-wrap" ref={wrap}>
    {src ? <>
      <video ref={video} controls playsInline controlsList="nofullscreen" />
      <div className="player-tools">
        {levels.length > 0 && <select aria-label="Resolusi" value={quality} onChange={e => chooseQuality(Number(e.target.value))}>
          <option value={-1}>Auto</option>
          {levels.map(l => <option key={l.index} value={l.index}>{l.label}</option>)}
        </select>}
        <button type="button" aria-label="Layar penuh lanskap" onClick={toggleFull}>{full ? <Minimize size={16}/> : <Maximize size={16}/>}</button>
      </div>
      <small className="player-note">{message}</small>
    </> : <div className="video-empty"><span className="pulse" />{message}</div>}
  </div>;
}
