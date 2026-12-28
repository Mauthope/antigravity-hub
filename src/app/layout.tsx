import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { ExecutiveBackdrop } from '@/components/ui/executive-backdrop';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a2463',
};

export const metadata: Metadata = {
  title: 'Antigravity Hub | Orquestrador de Agentes & Servidor MCP',
  description:
    'Orquestração executiva de Agentes Markdown, auditoria de licenças MIT/Apache-2.0 e servidor MCP conectado ao Neon PostgreSQL.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
      style={{ colorScheme: 'light' }}
    >
      <body className="antialiased min-h-screen custom-scrollbar bg-[#EEF3FB] text-[#0B1B3F] selection:bg-[#00D2FF]/25 selection:text-[#061438]">
        <ExecutiveBackdrop />
        <div className="relative z-10 min-h-screen flex flex-col">{children}</div>
      </body>
    </html>
  );
}
