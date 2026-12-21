/**
 * The hosts the image optimiser may fetch from (next.config images.remotePatterns).
 *
 * It used to allow any Supabase project, any Cloudflare R2 bucket and any
 * Amazon S3 bucket. Nothing here uses R2 or S3, and an open list lets anyone
 * have our site's own domain resize and serve their files
 * (`/_next/image?url=https://their-bucket...`), cached for a year and paid for
 * in image-transform credits (security audit, 16 December 2026).
 *
 * Now only our own Supabase project, read from `S3_ENDPOINT` (the one storage
 * setting turbo.json passes to the build). Supabase serves a bucket under two
 * host shapes, `<ref>.supabase.co` and `<ref>.storage.supabase.co`, so both are
 * allowed, and only the public object path.
 *
 * Without a Supabase endpoint (a local run with no storage) it falls back to
 * any Supabase project's public path, as before, rather than breaking images.
 */
type Env = Record<string, string | undefined>

const PUBLIC_PATH = '/storage/v1/object/public/**'

export function imageRemotePatterns(env: Env = process.env) {
  const ref = supabaseRef(env.S3_ENDPOINT)
  const hosts = ref ? [`${ref}.supabase.co`, `${ref}.storage.supabase.co`] : ['**.supabase.co']
  return hosts.map((hostname) => ({
    protocol: 'https' as const,
    hostname,
    pathname: PUBLIC_PATH,
  }))
}

function supabaseRef(endpoint: string | undefined): string | null {
  if (!endpoint) return null
  try {
    const match = new URL(endpoint).hostname.match(/^([a-z0-9]+)\.(?:storage\.)?supabase\.co$/i)
    return match ? match[1]!.toLowerCase() : null
  } catch {
    return null
  }
}
