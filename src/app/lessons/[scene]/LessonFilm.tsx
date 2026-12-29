"use client";
import { useEffect, useRef, useState } from "react";

/** The animation with its spoken explanation. A phone may refuse to start a film with sound: then it plays silently, with a button that turns the voice on. */
export function LessonFilm({ src, title }: { src: string; title: string }) {
  const film = useRef<HTMLVideoElement>(null);
  const [silent, setSilent] = useState(false);

  useEffect(() => {
    const v = film.current;
    if (!v) return;
    v.muted = false;
    v.play().catch((e: unknown) => {
      if (!(e instanceof DOMException) || e.name !== "NotAllowedError") return; // left the page, or the file did not load
      v.muted = true;
      setSilent(true);
      v.play().catch(() => undefined);
    });
  }, []);

  function speak() {
    const v = film.current;
    if (!v) return;
    v.muted = false;
    v.currentTime = 0;
    setSilent(false);
    v.play().catch(() => undefined);
  }

  return (
    <>
      <video ref={film} className="lesson-film" src={src} aria-label={`המחשה: ${title}`} playsInline controls onVolumeChange={(e) => setSilent(e.currentTarget.muted)} />
      {silent && <button type="button" className="btn" onClick={speak}>להפעיל את ההסבר בקול</button>}
    </>
  );
}
