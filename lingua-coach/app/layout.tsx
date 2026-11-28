import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title:"Lingua Coach — AI Conversation Trainer",
  description:"Практикуйте иностранные языки в диалоге и переводите знакомые слова в активный словарь.",
};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
  return <html lang="ru"><body>{children}</body></html>;
}
