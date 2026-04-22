"use client"

import { AlertTriangle, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { ValidationIssue } from "@/stores/builder-store"

interface ValidationDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  valid: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  onFocusNode?: (nodeId: string) => void
}

export function ValidationDrawer({
  open,
  onOpenChange,
  valid,
  errors,
  warnings,
  onFocusNode,
}: ValidationDrawerProps) {
  const hasIssues = errors.length > 0 || warnings.length > 0

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[320px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {valid && !hasIssues ? (
              <>
                <CheckCircle className="w-5 h-5 text-emerald-500" />
                Validation Passed
              </>
            ) : errors.length > 0 ? (
              <>
                <XCircle className="w-5 h-5 text-destructive" />
                Validation Failed
              </>
            ) : (
              <>
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                Warnings
              </>
            )}
          </SheetTitle>
          <SheetDescription className="sr-only">Workflow validation results</SheetDescription>
        </SheetHeader>
        <ScrollArea className="h-[240px] mt-4">
          <div className="space-y-4 pr-4">
            {errors.length > 0 && (
              <div>
                <h4 className="text-sm font-medium text-destructive mb-2">Errors</h4>
                <ul className="space-y-2">
                  {errors.map((e, i) => (
                    <li
                      key={i}
                      className="flex items-center gap-2 text-sm text-destructive cursor-pointer hover:underline"
                      onClick={() => e.nodeId && onFocusNode?.(e.nodeId)}
                    >
                      {e.nodeId && <span className="font-mono text-xs">#{e.nodeId}</span>}
                      {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {warnings.length > 0 && (
              <div>
                <h4 className="text-sm font-medium text-amber-600 dark:text-amber-400 mb-2">Warnings</h4>
                <ul className="space-y-2">
                  {warnings.map((w, i) => (
                    <li
                      key={i}
                      className="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400 cursor-pointer hover:underline"
                      onClick={() => w.nodeId && onFocusNode?.(w.nodeId)}
                    >
                      {w.nodeId && <span className="font-mono text-xs">#{w.nodeId}</span>}
                      {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!hasIssues && (
              <p className="text-sm text-muted-foreground">No validation issues found. Ready to publish.</p>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
