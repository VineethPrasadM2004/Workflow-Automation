/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  async rewrites() {
    const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3001"
    return [
      { source: "/api/:path*", destination: `${apiUrl}/api/:path*` },
    ]
  },
}

export default nextConfig
