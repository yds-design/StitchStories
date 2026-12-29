import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StitchStories — AI & Upload Video Studio",
  description:
    "Sequential 9:16 video stitcher with CSV-driven captions, animated title badges, voiceover sync, and background music.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
