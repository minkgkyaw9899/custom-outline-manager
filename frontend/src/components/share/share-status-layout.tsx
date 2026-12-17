import { AuthLayout } from "@/components/layout/auth-layout"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function ShareStatusLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <AuthLayout
      badge="Key status"
      heading="Check your key, anytime."
      description="View your data usage, connection details and quota — no dashboard login needed."
    >
      {children}
    </AuthLayout>
  )
}

export function InvalidLinkCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-3xl font-bold tracking-tight normal-case">
          Link not found
        </CardTitle>
        <CardDescription>
          This share link is no longer valid. Ask the person who gave it to you
          for a new one.
        </CardDescription>
      </CardHeader>
    </Card>
  )
}
