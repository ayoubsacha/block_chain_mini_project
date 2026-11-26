import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import ffmpeg from "ffmpeg-static";
import { output, screenshots, viewport } from "./paths.mjs";
import { run } from "./processes.mjs";

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const jpegUrl = (bytes) => "data:image/jpeg;base64," + bytes.toString("base64");
const mediaName = "CivicLedger-Demonstration";
const evidenceCss = `
  * { box-sizing: border-box }
  body { margin: 0; padding: 46px 64px; background: #f4f7fc; color: #11233e; font-family: 'Segoe UI', sans-serif }
  h1 { margin: 0 0 12px; font-size: 39px } p { font-size: 23px; margin: 0 0 24px }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #11233e; color: #f6f8fd; margin: 0;
    border-radius: 12px; padding: 26px 32px; font: 23px/1.45 Consolas, monospace }
`;
const screencastInterval = 75;

function timestamp(milliseconds) {
  const whole = Math.round(milliseconds);
  const hours = Math.floor(whole / 3_600_000);
  const minutes = Math.floor(whole / 60000) % 60;
  const seconds = Math.floor(whole / 1000) % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":") + "," + String(whole % 1000).padStart(3, "0");
}

export async function createPresentation(browser, directory, enabled) {
  await mkdir(screenshots, { recursive: true });
  const stage = await browser.context.newPage();
  const app = browser.app;
  await app.bringToFront();
  const frames = [];
  const cues = [];
  const directoryFrames = join(directory, "frames");
  const session = enabled ? await browser.context.newCDPSession(app) : null;
  let source = "app";
  let epoch = 0;
  let readingTime = 0;
  let lastFrame;
  let title = "";
  let cue;
  let recording = false;
  const elapsed = () => performance.now() - epoch + readingTime;

  function writeFrame(buffer, force = false) {
    if (!recording) return;
    const time = elapsed();
    const last = frames.at(-1);
    if (!force && last && (time - last.time < screencastInterval || buffer.equals(lastFrame))) return;
    lastFrame = buffer;
    const name = "frame-" + String(frames.length).padStart(6, "0") + ".jpg";
    writeFileSync(join(directoryFrames, name), buffer);
    frames.push({ name, time: last ? Math.max(last.time + 1, time) : 0 });
  }

  const screencast = ({ sessionId, data }) => {
    void session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (source === "app") writeFrame(Buffer.from(data, "base64"));
  };

  async function begin() {
    if (!enabled) return;
    await mkdir(directoryFrames, { recursive: true });
    await app.evaluate(() => {
      const cursor = document.createElement("div");
      cursor.style.cssText = "position:fixed;inset:0 auto auto 0;width:16px;height:16px;border:2px solid #2563eb;border-radius:50%;background:#ffffffd9;box-shadow:0 0 0 1px #20345866;pointer-events:none;z-index:1000;visibility:hidden";
      document.body.append(cursor);
      document.addEventListener("pointermove", (event) => {
        cursor.style.visibility = "visible";
        cursor.style.transform = "translate(" + (event.clientX - 8) + "px," + (event.clientY - 8) + "px)";
      }, { passive: true });
    });
    recording = true;
    epoch = performance.now();
    session.on("Page.screencastFrame", screencast);
    await session.send("Page.startScreencast", { format: "jpeg", quality: 87, maxWidth: viewport.width, maxHeight: viewport.height, everyNthFrame: 1 });
    writeFrame(await app.screenshot({ type: "jpeg", quality: 92, animations: "disabled" }), true);
  }

  function caption(text) {
    if (!recording) return;
    const at = elapsed();
    if (cue && at - cue.start > 500) cues.push({ ...cue, end: at });
    cue = { start: at, text: title ? title + "\n" + text : text };
  }

  async function hold(seconds, text) {
    if (text) caption(text);
    if (!enabled) return;
    const start = performance.now();
    await delay(Math.min(800, seconds * 1000));
    if (source === "app") writeFrame(await app.screenshot({ type: "jpeg", quality: 92, animations: "disabled" }), true);
    // Hold the authentically captured screen while the caption is read.
    readingTime += Math.max(0, seconds * 1000 - (performance.now() - start));
  }

  async function chapter(label, text, seconds = 7) {
    console.log(label + " · " + text);
    title = label;
    await hold(seconds, text);
  }

  async function backToApp() {
    if (!enabled || source === "app") return;
    source = "app";
    await app.bringToFront();
    writeFrame(await app.screenshot({ type: "jpeg", quality: 92, animations: "disabled" }), true);
  }

  async function showWallet(wallet, label, seconds, notification = true) {
    if (!enabled) return;
    const base = lastFrame ?? await app.screenshot({ type: "jpeg", quality: 92 });
    const originalViewport = wallet.viewportSize();
    let popup;
    try {
      await wallet.setViewportSize({ width: 480, height: notification ? 782 : 760 });
      popup = await wallet.screenshot({ type: "jpeg", quality: 96, animations: "disabled", timeout: 12_000 });
    } finally {
      if (!notification && originalViewport && !wallet.isClosed()) await wallet.setViewportSize(originalViewport);
    }
    source = "wallet";
    await stage.setContent(`<!doctype html><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;background:#11233e} img{display:block}
      .app{position:fixed;inset:0;width:100%;height:100%;object-fit:contain}
      .veil{position:fixed;inset:0;background:#11233e30}
      .popup{position:fixed;top:75px;right:92px;border:1px solid #7086a2;border-radius:12px;
        overflow:hidden;box-shadow:0 18px 60px #0b1a3d96;background:white}
      .popup img{width:480px;height:auto}
      .popup header{font:600 20px/1.4 'Segoe UI',sans-serif;color:#11233e;background:#f0f4fa;
        padding:10px 16px;border-bottom:1px solid #dbe4ef}
      </style><img class="app" src="${jpegUrl(base)}"><div class="veil"></div>
      <div class="popup"><header>MetaMask · ${notification ? "fenêtre de demande" : "compte de démonstration"}</header><img src="${jpegUrl(popup)}"></div>`);
    await stage.evaluate(() => Promise.all(Array.from(document.images, (image) => image.decode())));
    writeFrame(await stage.screenshot({ type: "jpeg", quality: 95 }), true);
    await hold(seconds, label);
  }

  async function capture(name, page = app) {
    await page.evaluate(() => document.fonts.ready);
    const path = join(screenshots, "demo-" + name + ".png");
    await page.screenshot({ path, animations: "disabled" });
    return path;
  }

  async function evidence(heading, subtitle, rawOutput, target) {
    source = "evidence";
    await stage.setContent(`<!doctype html><html lang="fr"><meta charset="utf-8"><style>${evidenceCss}</style>
      <h1>${escapeHtml(heading)}</h1><p>${escapeHtml(subtitle)}</p><pre>${escapeHtml(rawOutput)}</pre></html>`);
    await stage.evaluate(() => document.fonts.ready);
    if (enabled) writeFrame(await stage.screenshot({ type: "jpeg", quality: 95 }), true);
    if (target) await capture(target, stage);
  }

  async function stopRecording() {
    if (!recording) return;
    recording = false;
    session.off("Page.screencastFrame", screencast);
    await session.send("Page.stopScreencast").catch(() => {});
  }

  async function exportVideo() {
    const end = elapsed();
    await stopRecording();
    if (cue) cues.push({ ...cue, end });
    if (frames.length < 12) throw new Error("Enregistrement incomplet.");
    const ratio = end > 570_000 ? 570_000 / end : 1;
    const concat = ["ffconcat version 1.0"];
    for (const [index, frame] of frames.entries()) {
      const duration = ((frames[index + 1]?.time ?? end) - frame.time) * ratio / 1000;
      concat.push("file " + frame.name, "duration " + Math.max(0.001, duration).toFixed(3));
    }
    concat.push("file " + frames.at(-1).name);
    const subtitles = cues.map((item, index) => [
      index + 1, timestamp(item.start * ratio) + " --> " + timestamp(item.end * ratio), item.text, "",
    ].join("\n")).join("\n");
    await Promise.all([
      writeFile(join(directoryFrames, "timeline.ffconcat"), concat.join("\n") + "\n"),
      writeFile(join(directoryFrames, "captions.srt"), subtitles + "\n"),
    ]);
    const file = join(directoryFrames, mediaName + ".mp4");
    console.log("Encodage MP4 Full HD à 30 images/s…");
    await run(ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-y", "-safe", "1", "-f", "concat", "-i", "timeline.ffconcat",
      "-vf", "fps=30,scale=1844:960:flags=lanczos,pad=1920:1080:38:0:0x11233e,subtitles=captions.srt:force_style='FontName=Arial,FontSize=9,Outline=0,Shadow=0,MarginV=8'",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", basename(file),
    ], { cwd: directoryFrames });
    const inspection = await run(ffmpeg, ["-hide_banner", "-nostats", "-xerror", "-i", file, "-map", "0:v:0", "-f", "null", "-"]);
    const duration = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(inspection);
    const durationSeconds = duration ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]) : NaN;
    if (!/Video: h264[^\n]+1920x1080[^\n]+30 fps/.test(inspection) || !(durationSeconds >= 360 && durationSeconds <= 600) ||
      (await stat(file)).size < 100_000) {
      throw new Error("Vidéo à contrôler · " + (durationSeconds || "?") + " s. Source conservée dans " + directoryFrames);
    }
    await mkdir(output, { recursive: true });
    const published = join(output, mediaName + ".mp4");
    await rename(file, published);
    await writeFile(join(output, mediaName + ".srt"), subtitles + "\n");
    console.log("Vidéo vérifiée · " + durationSeconds + " s · 1920 × 1080 · 30 i/s");
    return { file: published, durationSeconds, resolution: "1920x1080", fps: 30 };
  }

  async function close() {
    await stopRecording();
    if (session) await session.detach().catch(() => {});
    if (!stage.isClosed()) await stage.close();
  }

  return { enabled, begin, chapter, hold, backToApp, showWallet, evidence, capture, exportVideo, close };
}

