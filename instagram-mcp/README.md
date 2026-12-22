# Instagram MCP (publish a Reel with a caption)

Two tools:
- `instagram_check_account`: confirms the token works and shows the account.
- `instagram_post_reel`: uploads a local MP4 as a Reel. Without `confirm=true` it only previews and posts nothing.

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
