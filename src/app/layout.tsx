import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "فراعنة AI | مساعدك الذكي",
  description: "مساعد ذكي يساعدك على التفكير والتعلم وإنجاز أفكارك.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
