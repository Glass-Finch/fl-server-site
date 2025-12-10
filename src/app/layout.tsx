import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Domain Roulette Control Plane",
  description: "Manages domain registration from Spotify playlist",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
