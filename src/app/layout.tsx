import type { Metadata } from "next";
import { preload } from "react-dom";
import { connection } from "next/server";
import { Analytics } from "@vercel/analytics/next";
import { Architects_Daughter, Caveat_Brush } from "next/font/google";
// @ts-ignore Next.js processes this global CSS import.
import "./globals.css";
import { Providers } from "@/components/Providers";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { gen2LaunchLabel, siteOrigin } from "@/lib/config";

const display = Caveat_Brush({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display-google",
  display: "swap",
});

const body = Architects_Daughter({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-body-google",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: {
    default: "Gary Ghosts — Collection by Goldie",
    template: "%s · Gary Ghosts",
  },
  description:
    "Explore Gary Ghosts and Gary Ghosts V2. V2 launches " + gen2LaunchLabel + ".",
  openGraph: {
    title: "Gary Ghosts — Collection by Goldie",
    description:
      "The original Gary Ghosts are available to mint. Gary Ghosts V2 launches " + gen2LaunchLabel + ".",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Gary Ghosts — Collection by Goldie",
    description:
      "The original Gary Ghosts are available to mint. Gary Ghosts V2 launches " + gen2LaunchLabel + ".",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // A fresh request must render each script nonce; static HTML cannot reuse one.
  await connection();
  preload("/flyghost.webp", { as: "image", type: "image/webp", fetchPriority: "high" });

  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-svh antialiased">
        <Providers>
          <div className="flex min-h-svh flex-col">
            <SiteHeader />
            <main className="flex flex-1 flex-col">{children}</main>
            <SiteFooter />
          </div>
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
