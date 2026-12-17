import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/users/setup/$slug")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/users/keys-status/$slug", params, replace: true })
  },
})
