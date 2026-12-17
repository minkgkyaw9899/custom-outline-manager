import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"

import { AddServerDialog } from "./add-server-dialog"
import { AsShareList } from "./as-share-list"
import { EditServerDialog } from "./edit-server-dialog"
import { ServerCard } from "./server-card"
import { NewKeyDialog } from "@/components/keys/new-key-dialog"
import { Button } from "@/components/ui/button"
import { apiClient } from "@/lib/api"
import { serversQueryOptions } from "@/lib/queries"
import type { ASUsage, ServerDetail, ServerWithUsage } from "@/lib/types"

// Shaped like a real Outline server metrics response (including a real,
// public ASN/org pair) so the card is pinned against the actual API shape
// rather than an invented one — but with a synthetic hostname/cert, not a
// real server's.
const frontiir: ASUsage = {
  asn: 58952,
  asOrg: "Frontiir Co., Ltd",
  countryCode: "MM",
  bytesTransferred: 6115628839,
  tunnelTimeHours: 9.1532,
  sharePct: 100,
}

function makeServer(overrides: Partial<ServerWithUsage> = {}): ServerWithUsage {
  return {
    id: "70cfad3a-b8d6-44f7-8543-5934de3d0f33",
    name: "LSD 1 Yamin",
    apiUrl: "https://vpn-test-1.example.com:26574/secret",
    certSha256: "f5d4b4e6",
    costUsdPerMonth: 7,
    lastSyncedAt: new Date().toISOString(),
    lastSyncError: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    maxKeys: null,
    defaultLimitBytes: null,
    defaultPriceMmk: null,
    bandwidthLimitBytes: null,
    bandwidthDisabledAt: null,
    hostname: "vpn-test-1.example.com",
    health: "healthy",
    // 2 keys, both valid, but only 1 connected — the live shape of this server,
    // and the case that distinguishes "connected" from "valid".
    keyCount: 2,
    activeKeys: 2,
    totalUsedBytes: 6115628839,
    monthlyRevenueMmk: 0,
    unpricedActiveKeys: 0,
    freeActiveKeys: 0,
    metrics: {
      window: "30d",
      totalBytes: 6115628839,
      currentBandwidthBps: 34119,
      peakBandwidthBps: 8646047,
      peakBandwidthAt: new Date().toISOString(),
      tunnelTimeHours: 9.1532,
      ases: [frontiir],
      peakDevicesTotal: 2,
      onlineKeys: 1,
    },
    dailySeries: [],
    revenueDailySeries: [],
    bandwidthUsedBytesThisMonth: 0,
    bandwidthTrackingSince: null,
    bandwidthTrackingComplete: true,
    ...overrides,
  }
}

// ServerCard renders a router Link and runs mutations, so it needs both a
// router and a query client to mount.
function renderCard(server: ServerWithUsage) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <ServerCard server={server} />,
  })
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/servers/$serverId",
    component: () => null,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, detailRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

/** The rendered value of one card Metric, read via its label. */
function metricValue(label: string): string | undefined {
  return screen.getByText(label).nextElementSibling?.textContent ?? undefined
}

describe("server card", () => {
  it("renders identity, health and cost from the API shape", async () => {
    renderCard(makeServer())
    expect(await screen.findByText("LSD 1 Yamin")).toBeTruthy()
    expect(screen.getByText("Healthy")).toBeTruthy()
    expect(screen.getByText("vpn-test-1.example.com · $7/mo")).toBeTruthy()
  })

  // Outline exposes no inbound/outbound split, so the two slots the design drew
  // as directional traffic show the live rate and the window total instead.
  it("shows current bandwidth as a rate and total bandwidth as a volume", async () => {
    renderCard(makeServer())
    expect(await screen.findByText("Current bandwidth")).toBeTruthy()
    expect(screen.getByText("34 kB/s")).toBeTruthy()
    expect(screen.getByText("Total bandwidth")).toBeTruthy()
    expect(screen.getByText("6.1 GB")).toBeTruthy()
    expect(screen.queryByText("Inbound")).toBeNull()
    expect(screen.queryByText("Outbound")).toBeNull()
  })

  // "Connected keys" is the live count, not the number of non-expired keys —
  // the fixture has 2 valid keys but only 1 connected.
  it("shows how many keys are connected right now, not how many are valid", async () => {
    renderCard(makeServer())
    await screen.findByText("Connected keys")
    // Read each value next to its own label: bare "1" also appears as the AS
    // count, and asserting on it loosely would pass for the wrong reason.
    expect(metricValue("Connected keys")).toBe("1")
    expect(metricValue("Total keys")).toBe("2")
    expect(screen.queryByText("Active keys")).toBeNull()
  })

  it("falls back to synced usage and dashes when live metrics are missing", async () => {
    renderCard(makeServer({ metrics: null, health: "degraded" }))
    expect(await screen.findByText("Degraded")).toBeTruthy()
    // Connected keys, peak devices, current bandwidth and tunnel time are all
    // live-only, so they have no fallback and read as dashes. A "0" there would
    // claim nobody is connected when we simply could not ask.
    expect(screen.getAllByText("—")).toHaveLength(4)
    // Key counts and the total still come from the last sync.
    expect(screen.getByText("6.1 GB")).toBeTruthy()
    expect(screen.getByText("Total keys")).toBeTruthy()
  })

  it("omits the cost segment when no cost is recorded", async () => {
    renderCard(makeServer({ costUsdPerMonth: null }))
    expect(await screen.findByText("vpn-test-1.example.com")).toBeTruthy()
  })

  it("shows key counts, peak devices, tunnel time and the AS count", async () => {
    renderCard(makeServer())
    expect(await screen.findByText("Total keys")).toBeTruthy()
    expect(screen.getByText("Connected keys")).toBeTruthy()
    expect(metricValue("Peak devices")).toBe("2")
    expect(screen.getByText("Tunnel time")).toBeTruthy()
    expect(screen.getByText("9.153 hours")).toBeTruthy()
    expect(screen.getByText("ASes")).toBeTruthy()
  })

  it("asks for confirmation before removing a server, and says what survives", async () => {
    renderCard(makeServer())
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove LSD 1 Yamin" })
    )

    expect(await screen.findByText("Remove LSD 1 Yamin?")).toBeTruthy()
    // Deleting our record must not imply tearing down the Outline server.
    expect(
      screen.getByText(/The Outline server itself keeps running/)
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: "Remove server" })).toBeTruthy()
  })
})

describe("add server dialog", () => {
  function openDialog() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <AddServerDialog>
          <Button>Add server</Button>
        </AddServerDialog>
      </QueryClientProvider>
    )
    fireEvent.click(screen.getByRole("button", { name: "Add server" }))
  }

  // The Outline installer emits the fingerprint as a separate JSON field, not
  // embedded in the URL, so the field must take the whole blob — hence one
  // free-text field for the management key rather than a URL input.
  it("takes the whole management key in one field", () => {
    openDialog()
    expect(screen.getByText("Add Outline server")).toBeTruthy()
    expect(screen.getByLabelText("Outline management key")).toBeTruthy()
  })

  // Both are optional and mean "no ceiling" / "no default" when left blank,
  // which is why neither can be a plain zero.
  it("offers a key ceiling and a default quota", () => {
    openDialog()
    expect(screen.getByLabelText("Total key limit (optional)")).toBeTruthy()
    expect(screen.getByLabelText("Default data limit")).toBeTruthy()
  })

  it("converts the USD cost to MMK at the static rate", () => {
    openDialog()
    expect(screen.getByText("= 27,000 MMK")).toBeTruthy()

    fireEvent.change(screen.getByLabelText("Instance cost (USD / month)"), {
      target: { value: "7" },
    })
    expect(screen.getByText("= 31,500 MMK")).toBeTruthy()
  })
})

describe("edit server dialog", () => {
  function makeDetail(overrides: Partial<ServerDetail> = {}): ServerDetail {
    const {
      hostname,
      health,
      keyCount,
      activeKeys,
      totalUsedBytes,
      metrics,
      dailySeries,
      ...server
    } = makeServer()
    return {
      server,
      hostname,
      // The live LSD 1 Yamin server as it looks before anyone has set
      // "hostname for access keys" on it: reachable over its domain, but no
      // key carries a host yet.
      accessKeyHostname: "",
      resolvedIp: "203.0.113.10",
      health,
      metrics,
      keys: [],
      keyMetrics: null,
      dailySeries,
      bandwidthUsedBytesThisMonth: 0,
      bandwidthTrackingSince: null,
      bandwidthTrackingComplete: true,
      ...overrides,
    }
  }

  function openDialog(detail: ServerDetail) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <EditServerDialog
          serverId={detail.server.id}
          detail={detail}
          open
          onOpenChange={() => {}}
        />
      </QueryClientProvider>
    )
  }

  const saveButton = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: "Save changes" })

  it("keeps the VPN address blank when no key carries an address", () => {
    openDialog(makeDetail())
    expect(screen.getByLabelText<HTMLInputElement>("VPN address").value).toBe(
      ""
    )
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Update VPN address",
      }).disabled
    ).toBe(true)
    expect(saveButton().disabled).toBe(true)
  })

  it("shows the VPN address independently of the management hostname", () => {
    openDialog(makeDetail({ accessKeyHostname: "49.12.88.4" }))
    expect(screen.getByLabelText<HTMLInputElement>("VPN address").value).toBe(
      "49.12.88.4"
    )
    expect(screen.queryByRole("button", { name: /Bind static/ })).toBe(null)
  })

  it("updates the VPN address without sending management or metadata edits", async () => {
    const patch = vi.spyOn(apiClient, "patch").mockResolvedValue(undefined)
    try {
      const detail = makeDetail({ accessKeyHostname: "vpn.example.com" })
      openDialog(detail)
      fireEvent.change(screen.getByLabelText("VPN address"), {
        target: { value: " 203.0.113.42 " },
      })
      fireEvent.click(
        screen.getByRole("button", { name: "Update VPN address" })
      )
      await waitFor(() => {
        expect(patch).toHaveBeenCalledExactlyOnceWith(
          `servers/${detail.server.id}/config`,
          { hostnameForAccessKeys: "203.0.113.42" }
        )
      })
    } finally {
      patch.mockRestore()
    }
  })
})

describe("AS share list", () => {
  it("renders the AS org and share", () => {
    render(<AsShareList ases={[frontiir]} />)
    expect(screen.getByText("Top ASes")).toBeTruthy()
    expect(screen.getByText(/Frontiir Co., Ltd · 100%/)).toBeTruthy()
  })

  it("explains an empty window rather than rendering nothing", () => {
    render(<AsShareList ases={[]} />)
    expect(
      screen.getByText("No AS traffic reported in this window.")
    ).toBeTruthy()
  })
})

describe("add a key for an existing user", () => {
  it("posts the selected server, custom quota, and expiry to the add-key endpoint", async () => {
    const server = makeServer()
    const client = new QueryClient()
    client.setQueryData(serversQueryOptions().queryKey, [server])
    const post = vi.spyOn(apiClient, "post").mockResolvedValue(undefined)
    try {
      render(
        <QueryClientProvider client={client}>
          <NewKeyDialog user={{ id: "holder-1", name: "Yamin" }}>
            <Button>Add key</Button>
          </NewKeyDialog>
        </QueryClientProvider>
      )
      fireEvent.click(screen.getByRole("button", { name: "Add key" }))
      const limit = await screen.findByLabelText<HTMLInputElement>("Data limit")
      expect(limit.value).toBe("200")
      expect(screen.getByLabelText<HTMLInputElement>("Valid for").value).toBe(
        "30"
      )
      fireEvent.click(screen.getByRole("combobox", { name: "Server" }))
      fireEvent.click(
        await screen.findByRole("option", { name: /LSD 1 Yamin/ })
      )
      fireEvent.change(limit, { target: { value: "50.5" } })
      const date = new Date(Date.now() + 7 * 86_400_000)
        .toISOString()
        .slice(0, 10)
      fireEvent.change(screen.getByLabelText("Expiry date (optional)"), {
        target: { value: date },
      })
      fireEvent.click(
        screen.getByRole("dialog").querySelector('button[type="submit"]')!
      )
      await waitFor(() => {
        expect(post).toHaveBeenCalledExactlyOnceWith("users/holder-1/keys", {
          name: "",
          serverId: server.id,
          add_gb: 50.5,
          end_date: date,
        })
      })
    } finally {
      post.mockRestore()
      client.clear()
    }
  })
})
