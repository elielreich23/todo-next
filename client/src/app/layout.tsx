import type { Metadata } from "next";
import { Exo_2, Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import ServiceWorkerRegistration from "../components/ServiceWorkerRegistration";
import { Providers } from "./providers";
import "../styles/global.scss";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const exo2 = Exo_2({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-exo2" });

export const metadata: Metadata = {
  title: "Taskero — Collaborative task & project management",
  description:
    "Real-time collaboration for tasks and projects. Built for startups and student teams who need simple, intuitive teamwork.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${exo2.variable}`}>
      <body className={inter.className}>
        <Providers>
          {children}
          <ServiceWorkerRegistration />
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
