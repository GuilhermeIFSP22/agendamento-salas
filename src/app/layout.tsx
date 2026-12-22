import type { Metadata, Viewport } from 'next'
import { Geist_Mono, Manrope, Montserrat } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import './globals.css'

// Fontes do site do Núcleo Pulsare: Montserrat (títulos/botões) e Manrope (texto).
const manrope = Manrope({ variable: '--font-manrope', subsets: ['latin'] })
const montserrat = Montserrat({ variable: '--font-montserrat', subsets: ['latin'], weight: ['500', '600', '700'] })
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Núcleo Pulsare · Agendamento de Salas',
  description: 'Agenda e gestão das salas do Núcleo Pulsare',
}

export const viewport: Viewport = {
  themeColor: '#fef9e1',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="pt-BR" className={`${manrope.variable} ${montserrat.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster richColors position="top-right" />
      </body>
    </html>
  )
}
