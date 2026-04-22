"use client"

import { useEffect, useMemo, useState } from "react"
import { format } from "date-fns"
import type { DateRange } from "react-day-picker"
import { CalendarIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { useFinOpsMeta } from "@/hooks/use-finops-api"
import { useFinOpsStore } from "@/stores/finops-store"

function toIso(d: Date) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function toUtcDate(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`)
}

export function FinOpsDateRangePicker({ className }: { className?: string }) {
  const metaQ = useFinOpsMeta()
  const { range, ensureRange, setRange } = useFinOpsStore()
  const dsRange = metaQ.data?.range

  useEffect(() => {
    if (dsRange) ensureRange(dsRange)
  }, [dsRange, ensureRange])

  const minDate = useMemo(() => (dsRange?.from ? toUtcDate(dsRange.from) : undefined), [dsRange?.from])
  const maxDate = useMemo(() => (dsRange?.to ? toUtcDate(dsRange.to) : undefined), [dsRange?.to])

  const selected: DateRange | undefined = useMemo(() => {
    if (!range) return undefined
    return { from: toUtcDate(range.from), to: toUtcDate(range.to) }
  }, [range])

  const [open, setOpen] = useState(false)

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={cn("justify-start text-left font-normal", !range && "text-muted-foreground")}
            disabled={metaQ.isLoading || !dsRange}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {range ? (
              <span className="truncate">
                {range.from} → {range.to}
              </span>
            ) : (
              <span>Pick a date range</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="range"
            selected={selected}
            defaultMonth={selected?.from ?? minDate}
            numberOfMonths={2}
            disabled={(date) => {
              if (minDate && date < minDate) return true
              if (maxDate && date > maxDate) return true
              return false
            }}
            onSelect={(next) => {
              if (!next?.from || !next?.to) return
              const from = toIso(next.from)
              const to = toIso(next.to)
              const period = to.slice(0, 7)
              setRange({ from, to, period })
              setOpen(false)
            }}
            footer={
              range ? (
                <div className="px-3 pb-3 text-xs text-muted-foreground">
                  Selected {format(toUtcDate(range.from), "MMM d, yyyy")} – {format(toUtcDate(range.to), "MMM d, yyyy")}
                </div>
              ) : (
                <div className="px-3 pb-3 text-xs text-muted-foreground">Select start and end dates.</div>
              )
            }
          />
        </PopoverContent>
      </Popover>

      {dsRange && range ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setRange(dsRange)}
          className="text-muted-foreground"
        >
          Reset
        </Button>
      ) : null}
    </div>
  )
}

