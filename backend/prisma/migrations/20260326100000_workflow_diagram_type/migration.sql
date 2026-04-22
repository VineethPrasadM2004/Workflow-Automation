-- Add diagramType to Workflow (diagram mode selector)
ALTER TABLE "Workflow"
ADD COLUMN     "diagramType" TEXT NOT NULL DEFAULT 'architecture_system';

