import Link from 'next/link'
import { Button } from '@/components/ui/button'

export const metadata = { title: 'Page not available' }

/** Shown inside the dashboard when a staff page does not exist or the signed-in role does not include it. */
export default function DashboardNotFound() {
  return (
    <section className="flex min-h-[60svh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold md:text-2xl">This page is not available</h1>
      <p className="max-w-sm text-sm text-muted-foreground">It does not exist, or your role does not include it. Ask the brokerage owner if you need access.</p>
      <Button asChild className="mt-2 h-11 md:h-9"><Link href="/dashboard">Back to the dashboard</Link></Button>
    </section>
  )
}
