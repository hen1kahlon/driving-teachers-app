import { END_CARD_SECONDS, type Segment } from "./words";

/** An illustration placed over the video for a few seconds. `file` is a PNG (sign) or an MP4 (animation). */
export type Overlay = { file: string; start: number; end: number; kind: "image" | "clip" };

/** The illustration ends here, just above the subtitles: over the chest and not over the face of a teacher who films a selfie. */
const OVERLAY_BOTTOM = 1340;

/** A file path inside a filter: ffmpeg reads \ ' and : there as its own signs (a Windows path has two of them). Escaped for the option, then for the filter chain. */
export const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/[':]/g, "\\$&").replace(/[\\'[\],;]/g, "\\$&");

/** ffmpeg arguments: cut the kept parts, join them, add the end card, illustrations and burned-in subtitles. 1080x1920, 30 fps. */
export function renderArgs(input: string, assPath: string, segs: Segment[], output: string, fontsDir: string, overlays: Overlay[] = [], contentLength = 0): string[] {
  const parts = segs
    .map((s, i) => `[0:v]trim=start=${s.from.toFixed(3)}:end=${s.to.toFixed(3)},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=start=${s.from.toFixed(3)}:end=${s.to.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`)
    .join(";");
  const join = segs.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${segs.length}:v=1:a=1[cv][ca]`;
  const chain: string[] = [
    parts,
    join,
    `[cv]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,fps=30,setsar=1,tpad=stop_mode=clone:stop_duration=${END_CARD_SECONDS}[base]`,
  ];
  const extra: string[] = [];
  let last = "base";
  overlays.forEach((o, i) => {
    const idx = i + 1; // input 0 is the video
    const s = o.start.toFixed(3), e = o.end.toFixed(3);
    if (o.kind === "image") {
      extra.push("-loop", "1", "-framerate", "30", "-t", (contentLength + END_CARD_SECONDS).toFixed(2), "-i", o.file);
      chain.push(`[${idx}:v]scale=380:-1,format=rgba[o${i}]`);
    } else {
      extra.push("-i", o.file);
      chain.push(`[${idx}:v]setpts=PTS-STARTPTS+${s}/TB,scale=480:-1,format=rgba[o${i}]`);
    }
    chain.push(`[${last}][o${i}]overlay=x=(W-w)/2:y=${OVERLAY_BOTTOM}-h:enable='between(t,${s},${e})':eof_action=pass[ov${i}]`);
    last = `ov${i}`;
  });
  chain.push(`[${last}]ass=${filterPath(assPath)}:fontsdir=${filterPath(fontsDir)}[outv]`, `[ca]apad=pad_dur=${END_CARD_SECONDS}[outa]`);
  return ["-y", "-i", input, ...extra, "-filter_complex", chain.join(";"), "-map", "[outv]", "-map", "[outa]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output];
}
