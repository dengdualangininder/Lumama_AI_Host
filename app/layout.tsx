import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VibeStage Boss Rush",
  description: "Live-room Boss Rush MVP for Vibe Hack.",
  icons: {
    icon: "/favicon.ico",
  },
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
