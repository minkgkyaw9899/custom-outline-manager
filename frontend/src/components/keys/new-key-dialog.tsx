import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { PlanPresetPicker } from "@/components/keys/plan-preset-picker"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  isBelowPlanFloor,
  PlanFields,
  todayForExpiry,
} from "@/components/users/plan-fields"
import { ServerSelect } from "@/components/users/server-select"
import { apiClient } from "@/lib/api"
import { fieldErrorsFrom } from "@/lib/form-errors"
import { MIN_PLAN_DAYS, MIN_PLAN_GB } from "@/lib/format"
import { isMockId, mockCreateKey } from "@/lib/mock-server-detail"
import type { Key } from "@/lib/types"

export function NewKeyDialog({
  serverId,
  user,
  children,
}: Readonly<
  { children: React.ReactNode } & (
    | { serverId: string; user?: never }
    | { user: { id: string; name: string }; serverId?: never }
  )
>) {
  const [open, setOpen] = useState(false)
  const [selectedServerId, setSelectedServerId] = useState("")
  const [name, setName] = useState("")
  const [limitGb, setLimitGb] = useState(String(MIN_PLAN_GB))
  const [days, setDays] = useState(String(MIN_PLAN_DAYS))
  const [endDate, setEndDate] = useState("")
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})

  const queryClient = useQueryClient()

  const gb = Number(limitGb) || 0
  const addDays = Number(days) || 0
  const invalidPlan =
    isBelowPlanFloor(limitGb, endDate ? "1" : days, false) ||
    (!!endDate && endDate < todayForExpiry())

  const createKey = useMutation({
    mutationFn: () => {
      const plan = {
        name: name.trim(),
        add_gb: gb,
        ...(endDate ? { end_date: endDate } : { add_days: addDays }),
      }
      if (user) {
        return apiClient.post<Key>(`users/${user.id}/keys`, {
          ...plan,
          serverId: selectedServerId,
        })
      }
      return isMockId(serverId)
        ? mockCreateKey(plan.name, gb, addDays, endDate || undefined)
        : apiClient.post<Key>(`servers/${serverId}/keys`, plan)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["servers"] })
      queryClient.invalidateQueries({ queryKey: ["stats"] })
      queryClient.invalidateQueries({ queryKey: ["keys"] })
      if (user) {
        queryClient.invalidateQueries({ queryKey: ["users"] })
      }
      setSelectedServerId("")
      setName("")
      setLimitGb(String(MIN_PLAN_GB))
      setDays(String(MIN_PLAN_DAYS))
      setEndDate("")
      setErrors({})
      setOpen(false)
    },
    onError: (error) => setErrors(fieldErrorsFrom(error)),
  })

  const cannotSubmit =
    createKey.isPending ||
    invalidPlan ||
    (user ? !selectedServerId : !name.trim())

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={children as React.ReactElement} />
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!cannotSubmit) createKey.mutate()
          }}
        >
          <DialogHeader>
            <DialogTitle className="font-heading">
              {user ? `Add key for ${user.name}` : "New access key"}
            </DialogTitle>
            <DialogDescription>
              Set the key’s data limit and when it expires.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup className="py-4">
            {user && (
              <ServerSelect
                id="key-server"
                value={selectedServerId}
                onValueChange={setSelectedServerId}
                error={errors.serverId}
              />
            )}
            <Field data-invalid={!!errors.name || undefined}>
              <FieldLabel htmlFor="key-name">Key name</FieldLabel>
              <Input
                id="key-name"
                placeholder={user?.name ?? "Aung — Monthly 200GB"}
                autoComplete="off"
                value={name}
                aria-invalid={!!errors.name || undefined}
                onChange={(e) => setName(e.target.value)}
              />
              <FieldDescription>
                {errors.name ??
                  (user
                    ? "Defaults to the user's name."
                    : "Shown in this dashboard and on the holder’s device.")}
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel>Quick pick</FieldLabel>
              <PlanPresetPicker
                onPick={(presetGb, presetDays) => {
                  setLimitGb(String(presetGb))
                  setDays(String(presetDays))
                  setEndDate("")
                }}
              />
            </Field>

            <PlanFields
              idPrefix="key"
              limitGb={limitGb}
              days={days}
              endDate={endDate}
              onLimitGbChange={setLimitGb}
              onDaysChange={setDays}
              onEndDateChange={setEndDate}
              errors={errors}
              enforcePlanFloor={false}
            />
          </FieldGroup>

          <DialogFooter>
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  disabled={createKey.isPending}
                >
                  Cancel
                </Button>
              }
            />
            <Button type="submit" disabled={cannotSubmit}>
              {createKey.isPending && <Spinner data-icon="inline-start" />}
              {user ? "Add key" : "Create key"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
