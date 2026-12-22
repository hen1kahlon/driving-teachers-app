import { END_CARD_SECONDS, type Segment } from "./words";

/** ffmpeg arguments: cut the kept parts, join them, add the end card, burn in the subtitles. 1080x1920, 30 fps. */
export function renderArgs(input: string, assPath: string, segs: Segment[], output: string, fontsDir: string): string[] {
  const parts = segs
    .map((s, i) => `[0:v]trim=start=${s.from.toFixed(3)}:end=${s.to.toFixed(3)},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=start=${s.from.toFixed(3)}:end=${s.to.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`)
    .join(";");
  const join = segs.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${segs.length}:v=1:a=1[cv][ca]`;
  const filter = [
    parts,
    join,
    `[cv]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,fps=30,setsar=1,tpad=stop_mode=clone:stop_duration=${END_CARD_SECONDS},ass=${assPath}:fontsdir=${fontsDir}[outv]`,
    `[ca]apad=pad_dur=${END_CARD_SECONDS}[outa]`,
  ].join(";");
  return ["-y", "-i", input, "-filter_complex", filter, "-map", "[outv]", "-map", "[outa]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output];
}
