import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Local App Builder",
  description: "Autonomous, orchestrated pipeline that turns an idea into a tested Next.js app.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="min-h-screen">
          <header className="border-b border-white/10 px-6 py-4">
            <Link href="/" className="text-lg font-semibold text-ink no-underline">
              🛠️ Local App Builder
            </Link>
            <span className="ml-3 text-sm text-muted">idea → spec → build → test → review</span>
          </header>
          <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
