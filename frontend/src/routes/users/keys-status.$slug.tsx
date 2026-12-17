import { createFileRoute } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"

import { ModeToggle } from "@/components/layout/mode-toggle"
import {
  InvalidLinkCard,
  ShareStatusLayout,
} from "@/components/share/share-status-layout"
import { KeyStatusView } from "@/components/share/key-status-view"
import { Skeleton } from "@/components/ui/skeleton"
import { isApiError } from "@/lib/api"
import { shareViewQueryOptions } from "@/lib/share"

export const Route = createFileRoute("/users/keys-status/$slug")({
  head: () => ({
    meta: [
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: KeyStatusPage,
})

function KeyStatusPage() {
  const { slug } = Route.useParams()
  const viewQuery = useQuery(shareViewQueryOptions(slug))

  if (viewQuery.data) {
    return (
      <div className="mx-auto flex min-h-svh max-w-7xl flex-col gap-6 p-6 lg:p-14">
        <div className="flex justify-end">
          <ModeToggle />
        </div>
        <KeyStatusView data={viewQuery.data} />
      </div>
    )
  }

  let body: React.ReactNode

  if (viewQuery.isError) {
    const notFound =
      isApiError(viewQuery.error) &&
      viewQuery.error.apiError?.code === "NOT_FOUND"
    body = notFound ? (
      <InvalidLinkCard />
    ) : (
      <p className="text-sm text-muted-foreground">
        Something went wrong loading this link. Try reloading the page.
      </p>
    )
  } else {
    body = <Skeleton className="h-64 w-full max-w-sm" />
  }

  return <ShareStatusLayout>{body}</ShareStatusLayout>
}
