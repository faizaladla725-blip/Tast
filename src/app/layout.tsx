import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "BAYZZSTREAM — Your Idol, Your Stage",
  description: "Fan-made JKT48 community streaming hub.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}