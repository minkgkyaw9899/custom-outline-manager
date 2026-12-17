import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { MIN_PLAN_DAYS, MIN_PLAN_GB } from "@/lib/format"

/**
 * The data-allowance and validity pair, shared by every dialog that provisions
 * a key for a user: creating one, adding another, and swapping servers.
 *
 * Some callers enforce the standard plan floor. User creation and key
 * replacement accept custom positive allowances.
 */
export function PlanFields({
  idPrefix,
  limitGb,
  days,
  onLimitGbChange,
  onDaysChange,
  endDate,
  onEndDateChange,
  errors,
  enforcePlanFloor = true,
}: Readonly<{
  idPrefix: string
  limitGb: string
  days: string
  onLimitGbChange: (value: string) => void
  onDaysChange: (value: string) => void
  endDate?: string
  onEndDateChange?: (value: string) => void
  errors: Record<string, string | undefined>
  enforcePlanFloor?: boolean
}>) {
  const gb = Number(limitGb) || 0
  const addDays = Number(days) || 0
  const { minGb, minDays } = planMinimums(enforcePlanFloor)
  const invalidDays =
    !endDate && (!Number.isInteger(addDays) || addDays < minDays)
  const gbHint = enforcePlanFloor
    ? `A key starts at ${MIN_PLAN_GB} GB or more.`
    : "Enter more than 0 GB."
  const daysHint = enforcePlanFloor
    ? `A key runs for ${MIN_PLAN_DAYS} days or more.`
    : "Enter at least 1 day."

  return (
    <>
      <Field data-invalid={!!errors.add_gb || undefined}>
        <FieldLabel htmlFor={`${idPrefix}-limit`}>Data limit</FieldLabel>
        <InputGroup>
          <InputGroupInput
            id={`${idPrefix}-limit`}
            type="number"
            min={enforcePlanFloor ? MIN_PLAN_GB : 0}
            // A numeric step would make the browser reject anything that is not
            // floor + n*step — see edit-key-dialog.
            step="any"
            inputMode="decimal"
            value={limitGb}
            aria-invalid={gb < minGb || undefined}
            onChange={(e) => onLimitGbChange(e.target.value)}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText>GB</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        {(errors.add_gb || gb < minGb) && (
          <FieldDescription>{errors.add_gb ?? gbHint}</FieldDescription>
        )}
      </Field>

      <Field data-invalid={!!errors.add_days || undefined}>
        <FieldLabel htmlFor={`${idPrefix}-days`}>Valid for</FieldLabel>
        <InputGroup>
          <InputGroupInput
            id={`${idPrefix}-days`}
            type="number"
            min={minDays}
            step={1}
            inputMode="numeric"
            value={days}
            disabled={!!endDate}
            aria-invalid={invalidDays || undefined}
            onChange={(e) => onDaysChange(e.target.value)}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText>days</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        {(errors.add_days || invalidDays) && (
          <FieldDescription>{errors.add_days ?? daysHint}</FieldDescription>
        )}
      </Field>
      {onEndDateChange && (
        <Field data-invalid={!!errors.end_date || undefined}>
          <FieldLabel htmlFor={`${idPrefix}-expiry-date`}>
            Expiry date (optional)
          </FieldLabel>
          <Input
            id={`${idPrefix}-expiry-date`}
            type="date"
            min={todayForExpiry()}
            value={endDate}
            aria-invalid={!!errors.end_date || undefined}
            onChange={(event) => onEndDateChange(event.target.value)}
          />
          <FieldDescription>
            {errors.end_date ??
              "Choose a date instead of days. Access lasts through that date (UTC)."}
          </FieldDescription>
        </Field>
      )}
    </>
  )
}

// Without the plan floor the smallest usable amount is "anything at all" for
// data (Number.MIN_VALUE, so 0 still fails) and one whole day for validity.
function planMinimums(enforcePlanFloor: boolean) {
  return enforcePlanFloor
    ? { minGb: MIN_PLAN_GB, minDays: MIN_PLAN_DAYS }
    : { minGb: Number.MIN_VALUE, minDays: 1 }
}

/**
 * True when either allowance is under the plan floor the backend enforces —
 * or, with `enforcePlanFloor` off, when either one is empty or zero.
 */
export function isBelowPlanFloor(
  limitGb: string,
  days: string,
  enforcePlanFloor = true
): boolean {
  const { minGb, minDays } = planMinimums(enforcePlanFloor)
  const gb = Number(limitGb)
  const duration = Number(days)
  return (
    !Number.isFinite(gb) ||
    gb < minGb ||
    !Number.isSafeInteger(duration) ||
    duration < minDays
  )
}

// The API treats calendar expiry as the end of the UTC day.
export const todayForExpiry = () => new Date().toISOString().slice(0, 10)
