import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Service Health — Morning Brief",
  description: "Thirty days of service usage, condensed into what needs attention today.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
