import type { Metadata, Viewport } from "next";
import { ClientSetup } from "@/components/client-setup";
import { THEME_SCRIPT } from "@/components/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: "2027 Life Planner",
  description: "My personal life planner",
  applicationName: "2027 Life Planner",
  appleWebApp: { capable: true, title: "Planner", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4f8" },
    { media: "(prefers-color-scheme: dark)", color: "#12111c" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="antialiased">
        {children}
        <ClientSetup />
      </body>
    </html>
  );
}
