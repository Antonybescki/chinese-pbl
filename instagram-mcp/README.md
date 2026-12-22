# Social publisher MCP (Instagram Reels + YouTube Shorts)

Tools (every posting tool only previews until `confirm=true`):
- `instagram_check_account`, `instagram_post_reel`
- `youtube_check_channel`, `youtube_upload_short` (default privacy: private)
- `publish_everywhere`: one video, separate caption for Instagram and YouTube

## One-time setup (you)
1. Make the Instagram account **Professional** (Creator or Business) and link it to a **Facebook Page**.
2. Go to developers.facebook.com, create an app (type: Business), add **Instagram Graph API**.
3. In Graph API Explorer, make a token with `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`. Exchange it for a **long-lived token** (about 60 days).
4. Find your **Instagram account ID**: `GET /me/accounts`, then `GET /{page-id}?fields=instagram_business_account`.

## Connect
Add to `.mcp.json` (or `claude mcp add`):
```json
{ "mcpServers": { "instagram": { "command": "node", "args": ["instagram-mcp/server.mjs"], "env": { "IG_USER_ID": "<your id>", "IG_ACCESS_TOKEN": "<token, local use only>" } } } }
```
In a cloud session, leave `IG_ACCESS_TOKEN` out and save the token with the secure credential form for `graph.facebook.com` and `rupload.facebook.com`.

## Limits
Reels up to 90 seconds (Graph API), 9:16 MP4 (H.264 + AAC). The upload step is untested until a real token is available.

## YouTube setup (you, once)
1. console.cloud.google.com: create a project, enable **YouTube Data API v3**.
2. OAuth consent screen: External, add your own Google account as a **test user**.
3. Credentials: **Create OAuth client ID**, type **Desktop app**. Copy the client id and secret.
4. On your computer run: `node get-youtube-token.mjs <client_id> <client_secret>`, open the link, allow access. Copy the printed `YT_REFRESH_TOKEN`.
5. Put `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` in the `env` of the MCP config above.

Important: YouTube locks videos uploaded by an API project that has not passed Google's API audit to **private**. Until the audit is done, publish them by hand in YouTube Studio (one click), or keep privacy private/unlisted.

## Where to run it
Run it on your own computer (Claude Code desktop) so tokens stay local and the video file is already there. In a cloud session, YouTube's short-lived tokens and secrets are hard to keep safely.
