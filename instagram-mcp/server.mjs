// Social publisher MCP server: Instagram Reels + YouTube Shorts.
// Safe by default: every posting tool only previews until confirm=true.
//
// Instagram (Graph API, Professional account linked to a Facebook Page):
//   IG_USER_ID, IG_ACCESS_TOKEN (or a proxy-injected credential)
// YouTube (Data API v3, OAuth):
//   YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN  (or YT_ACCESS_TOKEN for a quick test)
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";

const env = process.env;
const IG_API = "https://graph.facebook.com/v21.0";
const text = (t) => ({ content: [{ type: "text", text: typeof t === "string" ? t : JSON.stringify(t, null, 2) }] });
const fail = (t) => ({ isError: true, ...text(t) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Instagram ---------------- */
const igAuth = () => (env.IG_ACCESS_TOKEN ? { Authorization: `Bearer ${env.IG_ACCESS_TOKEN}` } : {});
async function igGet(path) {
  const r = await fetch(`${IG_API}${path}`, { headers: igAuth() });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}
async function igPost(path, params = {}) {
  const r = await fetch(`${IG_API}${path}`, { method: "POST", headers: { ...igAuth(), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}
async function igPostReel({ video_path, caption, share_to_feed }) {
  const uid = env.IG_USER_ID;
  if (!uid) return { error: "Set IG_USER_ID first." };
  const size = fs.statSync(video_path).size;
  const c = await igPost(`/${uid}/media`, { media_type: "REELS", upload_type: "resumable", caption, share_to_feed: String(share_to_feed) });
  if (!c.ok) return { step: "create container", error: c.body };
  const { id, uri } = c.body;
  const up = await fetch(uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${id}`, {
    method: "POST",
    headers: { ...(env.IG_ACCESS_TOKEN ? { Authorization: `OAuth ${env.IG_ACCESS_TOKEN}` } : {}), offset: "0", file_size: String(size) },
    body: fs.readFileSync(video_path),
  });
  if (!up.ok) return { step: "upload", status: up.status, error: await up.json().catch(() => ({})) };
  let status = "IN_PROGRESS";
  for (let i = 0; i < 60 && status !== "FINISHED"; i++) {
    await sleep(5000);
    const s = await igGet(`/${id}?fields=status_code,status`);
    status = s.body.status_code || "UNKNOWN";
    if (status === "ERROR" || status === "EXPIRED") return { step: "processing", error: s.body };
  }
  if (status !== "FINISHED") return { step: "processing", error: "Timed out", container_id: id };
  const p = await igPost(`/${uid}/media_publish`, { creation_id: id });
  if (!p.ok) return { step: "publish", error: p.body };
  const link = await igGet(`/${p.body.id}?fields=permalink`);
  return { published: true, media_id: p.body.id, permalink: link.body.permalink };
}

/* ---------------- YouTube ---------------- */
let ytCache = { token: "", exp: 0 };
async function ytToken() {
  if (env.YT_ACCESS_TOKEN) return env.YT_ACCESS_TOKEN;
  if (ytCache.token && Date.now() < ytCache.exp) return ytCache.token;
  if (!env.YT_CLIENT_ID || !env.YT_CLIENT_SECRET || !env.YT_REFRESH_TOKEN) throw new Error("Set YT_CLIENT_ID, YT_CLIENT_SECRET and YT_REFRESH_TOKEN.");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET, refresh_token: env.YT_REFRESH_TOKEN, grant_type: "refresh_token" }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Token refresh failed: ${JSON.stringify(j)}`);
  ytCache = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return ytCache.token;
}
async function ytUploadShort({ video_path, title, description, tags, privacy }) {
  const token = await ytToken();
  const size = fs.statSync(video_path).size;
  const meta = {
    snippet: { title: title.slice(0, 100), description, tags, categoryId: "17" },
    status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
  };
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(size) },
    body: JSON.stringify(meta),
  });
  if (!init.ok) return { step: "start upload", status: init.status, error: await init.text() };
  const url = init.headers.get("location");
  const up = await fetch(url, { method: "PUT", headers: { "Content-Type": "video/mp4", "Content-Length": String(size) }, body: fs.readFileSync(video_path) });
  const j = await up.json().catch(() => ({}));
  if (!up.ok) return { step: "upload", status: up.status, error: j };
  return { uploaded: true, video_id: j.id, url: `https://youtube.com/shorts/${j.id}`, privacy: j.status?.privacyStatus };
}

/* ---------------- MCP tools ---------------- */
const server = new McpServer({ name: "social-publisher", version: "0.2.0" });
const checkFile = (p) => (fs.existsSync(p) ? null : `File not found: ${p}`);

server.tool("instagram_check_account", "Check the Instagram token and show the linked account.", {}, async () => {
  if (!env.IG_USER_ID) return fail("Set IG_USER_ID first.");
  const r = await igGet(`/${env.IG_USER_ID}?fields=username,name,followers_count,media_count`);
  return r.ok ? text(r.body) : fail(r.body);
});

server.tool("youtube_check_channel", "Check the YouTube login and show the channel.", {}, async () => {
  try {
    const token = await ytToken();
    const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true", { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json();
    return r.ok ? text(j.items?.map((c) => ({ id: c.id, title: c.snippet.title, subscribers: c.statistics.subscriberCount })) ?? j) : fail(j);
  } catch (e) { return fail(String(e.message || e)); }
});

const confirmField = z.boolean().default(false).describe("Must be true to actually publish");

server.tool(
  "instagram_post_reel",
  "Publish a local MP4 as an Instagram Reel with a caption. Previews only unless confirm=true.",
  { video_path: z.string(), caption: z.string().max(2200), share_to_feed: z.boolean().default(true), confirm: confirmField },
  async (a) => {
    const e = checkFile(a.video_path); if (e) return fail(e);
    if (!a.confirm) return text({ preview: true, platform: "instagram", ...a, note: "Nothing posted. Call again with confirm=true." });
    const r = await igPostReel(a);
    return r.published ? text(r) : fail(r);
  }
);

server.tool(
  "youtube_upload_short",
  "Upload a local vertical MP4 (under 3 minutes) as a YouTube Short. Default privacy is private. Previews only unless confirm=true.",
  {
    video_path: z.string(),
    title: z.string().max(100),
    description: z.string().max(5000).describe("Include #Shorts"),
    tags: z.array(z.string()).default([]),
    privacy: z.enum(["private", "unlisted", "public"]).default("private"),
    confirm: confirmField,
  },
  async (a) => {
    const e = checkFile(a.video_path); if (e) return fail(e);
    if (!a.confirm) return text({ preview: true, platform: "youtube", ...a, note: "Nothing uploaded. Call again with confirm=true." });
    try { const r = await ytUploadShort(a); return r.uploaded ? text(r) : fail(r); } catch (err) { return fail(String(err.message || err)); }
  }
);

server.tool(
  "publish_everywhere",
  "Post one video to Instagram (Reel) and YouTube (Short) with a separate caption for each. Previews only unless confirm=true.",
  {
    video_path: z.string(),
    instagram_caption: z.string().max(2200),
    youtube_title: z.string().max(100),
    youtube_description: z.string().max(5000),
    youtube_tags: z.array(z.string()).default([]),
    youtube_privacy: z.enum(["private", "unlisted", "public"]).default("private"),
    confirm: confirmField,
  },
  async (a) => {
    const e = checkFile(a.video_path); if (e) return fail(e);
    if (!a.confirm) return text({ preview: true, ...a, note: "Nothing posted anywhere. Call again with confirm=true." });
    const out = {};
    out.instagram = await igPostReel({ video_path: a.video_path, caption: a.instagram_caption, share_to_feed: true });
    try { out.youtube = await ytUploadShort({ video_path: a.video_path, title: a.youtube_title, description: a.youtube_description, tags: a.youtube_tags, privacy: a.youtube_privacy }); }
    catch (err) { out.youtube = { error: String(err.message || err) }; }
    return text(out);
  }
);

await server.connect(new StdioServerTransport());
