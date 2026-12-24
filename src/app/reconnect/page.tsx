import { buildAuthorizeUrl } from "@/lib/spotify-reconnect";
import ReconnectForm from "./ReconnectForm";

// Reads the client ID at request time, never at build time.
export const dynamic = "force-dynamic";

export const metadata = { title: "Reconnect Spotify" };

export default function ReconnectPage() {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  return <ReconnectForm authorizeUrl={clientId ? buildAuthorizeUrl(clientId) : null} />;
}
