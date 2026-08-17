import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Draftline · Fantrax draft intelligence",
  description: "A read-only, custom-scoring draft room for a nine-manager Fantrax EPL league.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
