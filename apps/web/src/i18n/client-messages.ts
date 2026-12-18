import type { Messages } from '@vardenia/i18n/messages'

// Server components always read the full catalogue. Send the dashboard and form
// namespaces to the browser only in the route layouts that need them.
export function partnerMessages({ partnerDetails, partnerRooms, partnerBranches }: Messages) {
  return { partnerDetails, partnerRooms, partnerBranches }
}

export function listingMessages({ magazinePlaces }: Messages) {
  return { magazinePlaces }
}

export function publicMessages(messages: Messages) {
  const scoped = { ...partnerMessages(messages), ...listingMessages(messages) }
  const shared = Object.fromEntries(Object.entries(messages).filter(([name]) => !(name in scoped)))
  // The issue reader shares just the print layout names with the placement form.
  const { layouts } = messages.magazinePlaces.form
  return { ...shared, magazinePlaces: { form: { layouts } } }
}
