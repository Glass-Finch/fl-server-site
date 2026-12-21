import type { Metadata } from "next";
import "./globals.css";
import { ErrorBoundary } from "./components/ErrorBoundary";

// IBM Plex Sans + JetBrains Mono for the Audio Queendom industrial aesthetic (#10).
// Loaded from a stylesheet link in the document head rather than next/font/google: next/font
// fetches the font CSS at build time, and that call was failing the production build. The
// families and the --font-ibm-plex / --font-jetbrains variables (globals.css) are unchanged.

export const metadata: Metadata = {
  title: "AUDIO_QUEENDOM | Domain Roulette Control Plane",
  description: "Manages domain registration from Spotify playlist",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap"
        />
      </head>
      <body className="font-sans antialiased">
        <ErrorBoundary>{children}</ErrorBoundary>
      </body>
    </html>
  );
}
