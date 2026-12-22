// Run on YOUR computer once: node get-youtube-token.mjs <client_id> <client_secret>
// Opens a Google sign-in link, catches the answer on localhost, prints the refresh token.
import http from "node:http";
const [clientId, clientSecret] = process.argv.slice(2);
if (!clientId || !clientSecret) { console.log("Usage: node get-youtube-token.mjs <client_id> <client_secret>"); process.exit(1); }
const PORT = 8765, redirect = `http://127.0.0.1:${PORT}`;
const scope = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";
const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope, access_type: "offline", prompt: "consent" });
console.log("Open this link in your browser and allow access:\n\n" + url + "\n");
http.createServer(async (req, res) => {
  const code = new URL(req.url, redirect).searchParams.get("code");
  if (!code) { res.end("Waiting..."); return; }
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: "authorization_code" }) });
  const j = await r.json();
  res.end("Done. You can close this tab and go back to the terminal.");
  console.log(j.refresh_token ? "\nYT_REFRESH_TOKEN=" + j.refresh_token : "\nNo refresh token returned: " + JSON.stringify(j));
  process.exit(0);
}).listen(PORT);
