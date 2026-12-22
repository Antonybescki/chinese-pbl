// Instagram MCP server: check the linked account and publish a Reel with a caption.
// Uses the Instagram Graph API (Business or Creator account linked to a Facebook Page).
// Auth: set IG_ACCESS_TOKEN (local use), or leave it unset when a proxy injects the credential.
// Needed: IG_USER_ID (the Instagram professional account id).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";

const API = "https://graph.facebook.com/v21.0";
const TOKEN = process.env.IG_ACCESS_TOKEN || "";
const IG_USER_ID = process.env.IG_USER_ID || "";

const auth = () => (TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {});
const text = (t) => ({ content: [{ type: "text", text: typeof t === "string" ? t : JSON.stringify(t, null, 2) }] });
const fail = (t) => ({ isError: true, ...text(t) });

async function gget(path) {
  const r = await fetch(`${API}${path}`, { headers: auth() });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}
async function gpost(path, params = {}) {
  const r = await fetch(`${API}${path}`, { method: "POST", headers: { ...auth(), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}

const server = new McpServer({ name: "instagram-publisher", version: "0.1.0" });

server.tool("instagram_check_account", "Check that the token works and show the linked Instagram account (username, followers).", {}, async () => {
  if (!IG_USER_ID) return fail("Set IG_USER_ID first.");
  const r = await gget(`/${IG_USER_ID}?fields=username,name,followers_count,media_count`);
  return r.ok ? text(r.body) : fail(r.body);
});

server.tool(
  "instagram_post_reel",
  "Publish a local MP4 as an Instagram Reel with a caption. Without confirm=true it only shows a preview and posts nothing.",
  {
    video_path: z.string().describe("Absolute path of the MP4 on this machine"),
    caption: z.string().max(2200).describe("Caption including hashtags (max 2200 characters)"),
    share_to_feed: z.boolean().default(true),
    confirm: z.boolean().default(false).describe("Must be true to actually publish"),
  },
  async ({ video_path, caption, share_to_feed, confirm }) => {
    if (!IG_USER_ID) return fail("Set IG_USER_ID first.");
    if (!fs.existsSync(video_path)) return fail(`File not found: ${video_path}`);
    const size = fs.statSync(video_path).size;
    if (!confirm) return text({ preview: true, video_path, size_mb: +(size / 1e6).toFixed(1), caption, share_to_feed, note: "Nothing posted. Call again with confirm=true to publish." });

    // 1) create a resumable-upload container
    const c = await gpost(`/${IG_USER_ID}/media`, { media_type: "REELS", upload_type: "resumable", caption, share_to_feed: String(share_to_feed) });
    if (!c.ok) return fail({ step: "create container", error: c.body });
    const { id, uri } = c.body;
    const uploadUrl = uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${id}`;

    // 2) upload the bytes
    const bytes = fs.readFileSync(video_path);
    const up = await fetch(uploadUrl, {
      method: "POST",
      headers: { ...(TOKEN ? { Authorization: `OAuth ${TOKEN}` } : {}), offset: "0", file_size: String(size) },
      body: bytes,
    });
    const upBody = await up.json().catch(() => ({}));
    if (!up.ok) return fail({ step: "upload", status: up.status, error: upBody });

    // 3) wait until Instagram has processed it
    let status = "IN_PROGRESS";
    for (let i = 0; i < 60 && status !== "FINISHED"; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      const s = await gget(`/${id}?fields=status_code,status`);
      status = s.body.status_code || "UNKNOWN";
      if (status === "ERROR" || status === "EXPIRED") return fail({ step: "processing", error: s.body });
    }
    if (status !== "FINISHED") return fail({ step: "processing", error: "Timed out waiting for Instagram to process the video", container_id: id });

    // 4) publish
    const p = await gpost(`/${IG_USER_ID}/media_publish`, { creation_id: id });
    if (!p.ok) return fail({ step: "publish", error: p.body });
    const link = await gget(`/${p.body.id}?fields=permalink`);
    return text({ published: true, media_id: p.body.id, permalink: link.body.permalink });
  }
);

await server.connect(new StdioServerTransport());
