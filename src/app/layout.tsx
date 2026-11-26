import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

// Inter is a variable font covering weights 100–900, with true italic cuts.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
  style: ["normal", "italic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Noema AI — Intelligence for Everything You Know",
    template: "%s · Noema AI",
  },
  description:
    "Noema AI is an agentic AI knowledge workspace. Capture once, understand deeply, retrieve naturally, act confidently. Your knowledge, understood. Your work, moved forward.",
  keywords: [
    "Noema AI",
    "Noema",
    "knowledge workspace",
    "AI knowledge management",
    "agentic AI",
    "research assistant",
    "knowledge base",
  ],
  authors: [{ name: "Noema AI" }],
  openGraph: {
    title: "Noema AI — Intelligence for Everything You Know",
    description:
      "The agentic AI knowledge workspace that captures, understands, and connects everything you know.",
    siteName: "Noema AI",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Noema AI — Intelligence for Everything You Know",
    description: "Your knowledge, understood. Your work, moved forward.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#14120d" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${geistMono.variable} font-sans antialiased bg-background text-foreground`}
      >
        {children}
      </body>
    </html>
  );
}
