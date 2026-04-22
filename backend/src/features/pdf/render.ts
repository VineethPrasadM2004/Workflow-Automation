import { env } from "../../env.js"
import fs from "node:fs"

export async function renderWorkflowPdfFromFrontend(workflowId: string, opts?: { token?: string }) {
  const token = (opts?.token ?? "").toString().trim()
  const url = `${env.FRONTEND_BASE_URL.replace(/\/$/, "")}/builder/print?id=${encodeURIComponent(workflowId)}${token ? `&token=${encodeURIComponent(token)}` : ""}`

  // In Docker we often set an explicit executablePath (system chromium).
  // On Windows/macOS dev, that path can be invalid; letting puppeteer use its bundled
  // browser avoids "Export PDF" 500s.
  // Puppeteer reads some configuration from environment variables at import time.
  // To allow us to ignore an invalid `PUPPETEER_EXECUTABLE_PATH` in local dev, we do a
  // dynamic import after potentially removing that env var.
  const configuredPath = process.env.PUPPETEER_EXECUTABLE_PATH
  if (configuredPath && !fs.existsSync(configuredPath)) {
    delete process.env.PUPPETEER_EXECUTABLE_PATH
  }

  const puppeteerMod = await import("puppeteer")
  const puppeteer = (puppeteerMod as any).default ?? puppeteerMod

  const launchOpts: Parameters<(typeof puppeteer)["launch"]>[0] = {
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--no-zygote"],
  }
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    ;(launchOpts as any).executablePath = process.env.PUPPETEER_EXECUTABLE_PATH
  }

  const browser = await puppeteer.launch(launchOpts)

  try {
    const page = await browser.newPage()
    // Large viewport so wide/tall builder print SVGs are not clipped before PDF rasterization.
    await page.setViewport({ width: 2800, height: 3600, deviceScaleFactor: 1 })
    // In Next dev, HMR/websocket traffic prevents "networkidle0" from ever happening.
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 })
    await page.emulateMediaType("screen")
    await page.waitForFunction("window.__PRINT_READY__ === true", { timeout: 120_000 })

    const size = (await page.evaluate(() => (window as any).__PRINT_SIZE__ ?? null)) as
      | { width: number; height: number }
      | null

    const width = Math.max(320, Math.ceil((size?.width ?? 960) + 64))
    const height = Math.max(320, Math.ceil((size?.height ?? 720) + 64))

    const pdf = await page.pdf({
      width: `${width}px`,
      height: `${height}px`,
      printBackground: true,
      margin: { top: "0px", right: "0px", bottom: "0px", left: "0px" },
      preferCSSPageSize: false,
    })

    return Buffer.from(pdf)
  } finally {
    await browser.close()
  }
}

