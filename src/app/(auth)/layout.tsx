export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático */}
      <img src="/marca/pulsare-logo.svg" alt="Núcleo Pulsare" className="h-24 w-auto sm:h-28" />
      <div className="w-full max-w-sm">{children}</div>
    </main>
  )
}
