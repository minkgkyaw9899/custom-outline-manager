import { CopyButton } from "@/components/common/copy-button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useUserShare } from "@/lib/share"

/** Where a holder's status page lives, given their share slug. */
export function userShareUrl(slug: string): string {
  return `${window.location.origin}/users/keys-status/${slug}`
}

/**
 * The holder-facing status page link, scoped to the person rather than their
 * key, so moving them to another server preserves the URL.
 */
export function UserShareDialog({
  userId,
  displayName,
  open,
  onOpenChange,
}: Readonly<{
  userId: string
  displayName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}>) {
  const { data: share, isLoading, isError } = useUserShare(userId, open)

  const shareUrl = share ? userShareUrl(share.slug) : ""

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">
            Share {displayName}
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <Skeleton className="h-10" />
        ) : isError || !share ? (
          <p className="text-sm text-destructive">
            Couldn't create the share link. Try again.
          </p>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-2 font-mono text-xs">
                {shareUrl}
              </code>
              <CopyButton value={shareUrl} />
            </div>

            <p className="text-sm text-muted-foreground">
              Anyone with this link can view the user's VPN access details.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
