import type { Metadata } from "next";
import { Arimo, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
/** The design sets the greeting and headline balance in Arimo. */
const arimo = Arimo({ variable: "--font-arimo", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: { default: "PaySplit", template: "%s · PaySplit" },
  description: "Automatically split your salary into savings and transfers, every pay cycle.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${arimo.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
