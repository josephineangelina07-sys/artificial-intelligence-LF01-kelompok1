import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NewsBit",
  description:
    "Rangkuman berita Indonesia dari berbagai sumber, bisa dipahami dalam 15 detik.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
