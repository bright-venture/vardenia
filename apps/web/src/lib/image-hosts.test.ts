import { describe, expect, it } from 'vitest'
import { imageRemotePatterns } from './image-hosts'

const REF = 'abcdefghijklmnopqrst'

describe('imageRemotePatterns', () => {
  it('allows only our own Supabase project, both host shapes, public path only', () => {
    for (const endpoint of [
      `https://${REF}.storage.supabase.co/storage/v1/s3`,
      `https://${REF}.supabase.co/storage/v1/s3`,
    ]) {
      expect(imageRemotePatterns({ S3_ENDPOINT: endpoint })).toEqual([
        {
          protocol: 'https',
          hostname: `${REF}.supabase.co`,
          pathname: '/storage/v1/object/public/**',
        },
        {
          protocol: 'https',
          hostname: `${REF}.storage.supabase.co`,
          pathname: '/storage/v1/object/public/**',
        },
      ])
    }
  })

  /** Security audit, 16 December 2026: any S3 or R2 bucket could be served through our domain. */
  it('never allows Amazon S3, Cloudflare R2 or a wildcard when the project is known', () => {
    const hosts = JSON.stringify(
      imageRemotePatterns({ S3_ENDPOINT: `https://${REF}.storage.supabase.co/storage/v1/s3` }),
    )
    expect(hosts).not.toContain('amazonaws')
    expect(hosts).not.toContain('r2.dev')
    expect(hosts).not.toContain('"hostname":"*')
  })

  it('falls back to public Supabase paths when no Supabase endpoint is set', () => {
    for (const env of [{}, { S3_ENDPOINT: 'https://example.r2.cloudflarestorage.com' }]) {
      expect(imageRemotePatterns(env)).toEqual([
        { protocol: 'https', hostname: '**.supabase.co', pathname: '/storage/v1/object/public/**' },
      ])
    }
  })
})
