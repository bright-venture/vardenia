import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Receipts and the "Did you go?" asker are retired (visit confirmation, 8 Dec 2026):
 * nothing sends the question and nothing accepts a receipt. The Receipts collection and
 * every stored receipt stay; the no-show "I did come" link and the answer route stay.
 * A deleted route directory 404s by construction, so these check that it is really gone.
 */
const web = resolve(__dirname, '../..')
const repo = resolve(web, '../..')
const gone = (path: string) => expect(existsSync(path), path).toBe(false)

describe('retired receipts and "Did you go?"', () => {
  it('has no Netlify schedule for the asker', () => {
    gone(resolve(repo, 'netlify/functions/ask-attendance.mts'))
  })

  it('has no cron entry for the asker, but keeps the answer route', () => {
    gone(resolve(web, 'src/app/booking/attendance/route.ts'))
    expect(existsSync(resolve(web, 'src/app/booking/attendance/answer/route.ts'))).toBe(true)
  })

  it('has no receipt upload or read route (/booking/receipt is a 404)', () => {
    gone(resolve(web, 'src/app/booking/receipt'))
  })

  it('has no receipt picker, receipt saver, ask email or asker', () => {
    for (const file of [
      'components/ReceiptPicker.tsx',
      'lib/receipts.ts',
      'lib/receipt-text-reader.ts',
      'lib/attendance-email.ts',
      'lib/attendance.ask.test.ts',
    ]) {
      gone(resolve(web, 'src', file))
    }
  })

  it('the passport and the account page carry no receipt link', () => {
    const passport = readFileSync(resolve(web, 'src/lib/passport.ts'), 'utf8')
    const book = readFileSync(resolve(web, 'src/components/passport/PassportBook.tsx'), 'utf8')
    const account = readFileSync(
      resolve(web, 'src/app/(frontend)/[locale]/account/page.tsx'),
      'utf8',
    )
    expect(passport).not.toContain('receiptToken')
    expect(passport).not.toContain('canSendReceipt')
    expect(book).not.toContain('receiptToken')
    expect(account).not.toContain('canSendReceipt')
    expect(account).not.toContain("visit('receiptLink')")
  })
})
