import { describe, expect, it } from 'vitest'
import { branchLiveEmail, branchRequestEmails } from './branch-email'

const args = {
  listingId: 77,
  branchName: 'Cafe <Nour> Jounieh',
  sourceName: 'Cafe "Nour"',
  brandName: null as string | null,
  paid: false,
  region: 'keserwan-jbeil',
  town: 'Jounieh',
  address: 'Main road & sea',
  partnerName: 'Rita <script>',
  partnerEmail: 'owner@example.com',
  locale: 'en' as const,
  origin: 'https://vardenia.example',
}

describe('branchRequestEmails', () => {
  it('tells the team, with an admin link and every value escaped', () => {
    const { team } = branchRequestEmails(args)
    expect(team.subject).toBe('New branch requested: Cafe <Nour> Jounieh')
    expect(team.html).toContain('https://vardenia.example/admin/collections/businesses/77')
    expect(team.html).toContain('Cafe &lt;Nour&gt; Jounieh')
    expect(team.html).toContain('Rita &lt;script&gt;')
    expect(team.html).toContain('Main road &amp; sea')
    expect(team.html).not.toContain('<script>')
    expect(team.html).toContain('has no brand yet')
    expect(team.html).toContain('Free branch')
  })

  it('names the brand the branch will join, when the restaurant has one', () => {
    const { team } = branchRequestEmails({ ...args, brandName: 'Cafe Nour' })
    expect(team.html).toContain('It joins the brand Cafe Nour when it is published.')
  })

  it('tells the team and the partner when the branch is a paid extra, with no price', () => {
    const { team, partner } = branchRequestEmails({ ...args, paid: true })
    expect(team.html).toContain('Paid extra branch')
    expect(partner.html).toContain('paid add-on')
    expect(partner.html).not.toMatch(/\$|USD|\d+\s*(dollars|usd)/i)
  })

  it('keeps line breaks out of the subject', () => {
    const { team } = branchRequestEmails({ ...args, branchName: 'A\r\nBcc: x@y.z' })
    expect(team.subject).not.toMatch(/[\r\n]/)
  })

  it('thanks the partner in English, with no link', () => {
    const { partner } = branchRequestEmails(args)
    expect(partner.subject).toBe('We have received your new branch')
    expect(partner.html).toContain('dir="ltr"')
    expect(partner.html).toContain('Cafe &lt;Nour&gt; Jounieh')
    // Only the signature's contact address (mailto:); no web link.
    expect(partner.html).not.toMatch(/<a\s[^>]*href="https?:/i)
  })

  it('writes to an Arabic partner in Arabic, right to left', () => {
    const { partner } = branchRequestEmails({ ...args, locale: 'ar' })
    expect(partner.html).toContain('dir="rtl"')
    expect(partner.html).toContain('lang="ar"')
    expect(partner.subject).toMatch(/[\u0600-\u06ff]/)
  })

  it('falls back to English for other languages', () => {
    const { partner } = branchRequestEmails({ ...args, locale: 'fr' })
    expect(partner.subject).toBe('We have received your new branch')
  })
})

describe('branchLiveEmail', () => {
  it('says the branch is live, names the brand and links to it', () => {
    const email = branchLiveEmail({
      branchName: 'Cafe <Nour> Jounieh',
      brandName: 'Cafe Nour',
      partnerName: 'Rita',
      locale: 'en',
      url: 'https://vardenia.example/en/directory/cafe-nour-jounieh',
    })
    expect(email.subject).toBe('Your branch is live')
    expect(email.html).toContain('Cafe &lt;Nour&gt; Jounieh is now live on Vardenia.')
    expect(email.html).toContain('It appears under Cafe Nour')
    expect(email.html).toContain('https://vardenia.example/en/directory/cafe-nour-jounieh')
  })

  it('writes in Arabic, right to left', () => {
    const email = branchLiveEmail({
      branchName: 'Nour',
      brandName: null,
      partnerName: 'ريتا',
      locale: 'ar',
      url: 'https://vardenia.example/ar/directory/nour',
    })
    expect(email.html).toContain('dir="rtl"')
    expect(email.subject).toMatch(/[\u0600-\u06ff]/)
  })
})
