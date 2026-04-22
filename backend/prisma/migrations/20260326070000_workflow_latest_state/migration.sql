-- Add "latest-state" graph storage columns to Workflow
ALTER TABLE "Workflow"
ADD COLUMN     "nodes" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "edges" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "pdfObjectKey" TEXT,
ADD COLUMN     "pdfUpdatedAt" TIMESTAMP(3);

