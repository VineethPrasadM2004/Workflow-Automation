"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useSaveAsTemplate } from "@/hooks/use-workflow-api"
import { Loader2 } from "lucide-react"

interface SaveAsTemplateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  workflowId: string | null
}

export function SaveAsTemplateDialog({ open, onOpenChange, workflowId }: SaveAsTemplateDialogProps) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const saveAs = useSaveAsTemplate(workflowId)

  const handleSave = async () => {
    if (!workflowId || !name.trim()) return
    try {
      await saveAs.mutateAsync({
        templateName: name.trim(),
        templateDescription: description.trim() || undefined,
      })
      onOpenChange(false)
      setName("")
      setDescription("")
    } catch {}
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save as Template</DialogTitle>
          <DialogDescription>Save this workflow as a reusable template.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="template-name">Template name</Label>
            <Input
              id="template-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Cost Anomaly Response"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="template-desc">Description (optional)</Label>
            <Input
              id="template-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of the template"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!name.trim() || saveAs.isPending}>
            {saveAs.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
