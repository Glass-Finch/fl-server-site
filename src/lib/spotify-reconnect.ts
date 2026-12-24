/**
 * Spotify Reconnect (Issue #218)
 *
 * Replaces a revoked refresh token without a terminal. The owner approves the
 * app on Spotify, pastes back what Spotify hands over, and the server trades
 * it for tokens with the app's own credentials.
 */

export const SPOTIFY_AUTHORIZE_URL = "https://accounts.spotify.com/authorize";

// Must match a redirect URI registered on the Spotify app.
export const SPOTIFY_RECONNECT_REDIRECT_URI = "https://httpbin.org/anything";

export const SPOTIFY_RECONNECT_SCOPES = [
  "streaming",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "playlist-read-private",
];

const CODE_CHARS = "[A-Za-z0-9_-]+";
const CODE_IN_URL = new RegExp(`[?&]code=(${CODE_CHARS})`);
// The closing quote is optional so a paste cut off after the code still works.
const CODE_IN_JSON = new RegExp(`"code"\\s*:\\s*"(${CODE_CHARS})`);
const BARE_CODE = new RegExp(`^${CODE_CHARS}$`);
const MIN_CODE_LENGTH = 20;

export function buildAuthorizeUrl(clientId: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: SPOTIFY_RECONNECT_REDIRECT_URI,
    scope: SPOTIFY_RECONNECT_SCOPES.join(" "),
  });
  return `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`;
}

/**
 * Pull the authorization code out of whatever was pasted: the bare code,
 * the address Spotify redirected to, or the page that address shows. The page
 * need not be whole: the code sits near the top, so the top of it is enough.
 */
export function extractAuthCode(pasted: string): string | null {
  const text = pasted.trim();
  const found = CODE_IN_URL.exec(text)?.[1] ?? CODE_IN_JSON.exec(text)?.[1];
  if (found && found.length >= MIN_CODE_LENGTH) {
    return found;
  }
  if (text.length >= MIN_CODE_LENGTH && BARE_CODE.test(text)) {
    return text;
  }
  return null;
}
