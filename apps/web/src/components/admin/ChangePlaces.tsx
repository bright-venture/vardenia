'use client'

import { useEffect, useMemo, useState } from 'react'
import { preserveLongPaste } from '../places/description-paste'
import { PRINT_DESCRIPTION_MAX } from '@vardenia/core/placement-copy'
import { GOVERNORATES } from '@vardenia/core/regions'
import { PAGE_LAYOUT_LABELS, slotLabel, type Slot } from '@vardenia/core/page-layouts'
import {
  changeBody,
  initialRows,
  isChanged,
  previewChange,
  totalWords,
  type EditRow,
  type Spot,
} from '../../lib/change-places-model'
import { placeLine, refusalWords, type PanelPlace, type PanelDoc } from '../../lib/payment-panel'
import { formatMoney, summarise, type SubmissionView } from '../../lib/place-payment-rules'
import {
  issuesUrl,
  parseIssuesReply,
  parsePlacesReply,
  placesUrl,
  type IssuePlace,
  type OpenIssue,
} from '../places/use-place-issues'
import {
  numbersUrl,
  parseNumbersResponse,
  type NumbersIssue,
  type NumbersLayout,
} from '../places/use-place-numbers'

/**
 * "Change places" on a form's Payment and review panel (admin, 2 December
 * 2026): move, add, replace or remove places before the listing is published.
 *
 * Everything is edited in memory (lib/change-places-model) and nothing is sent
 * until Save. The new spot is picked from the same free places the public form
 * offers (its own routes), so only available places can be chosen. The panel
 * shows the old and new total and the server's own rule (the same function),
 * and the server checks it all again when it saves: it saves or refuses the
 * whole list. No refunds: after any money was received the total cannot go
 * down.
 */

const regionName = (governorate: string, city: string | null) => {
  const g = GOVERNORATES.find((entry) => entry.slug === governorate)
  if (city) return g?.cities.find((c) => c.slug === city)?.en ?? city
  return g?.en ?? governorate
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

/** Issue, region, layout, then a free slot: the form's own choices, in four steps. */
function SpotPicker({
  onPick,
  onCancel,
  currency,
}: {
  onPick: (spot: Spot) => void
  onCancel: () => void
  currency: string
}) {
  const [issues, setIssues] = useState<OpenIssue[] | null>(null)
  const [issueId, setIssueId] = useState('')
  const [places, setPlaces] = useState<IssuePlace[] | null>(null)
  const [region, setRegion] = useState('')
  const [numbers, setNumbers] = useState<NumbersIssue | null>(null)
  const [layout, setLayout] = useState('')
  const [slot, setSlot] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    getJson(issuesUrl('en'))
      .then((body) => live && setIssues(parseIssuesReply(body) ?? []))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])

  const issue = issues?.find((i) => String(i.issueId) === issueId) ?? null
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new issue clears the choices made for the old one
    setPlaces(null)
    setRegion('')
    setNumbers(null)
    setLayout('')
    setSlot('')
    if (!issue) return
    let live = true
    getJson(placesUrl(issue.issueId))
      .then((body) => live && setPlaces(parsePlacesReply(body) ?? []))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [issue])

  const chosen = places?.find((p) => `${p.governorate}|${p.city ?? ''}` === region) ?? null
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new place clears the layout and number chosen for the old one
    setNumbers(null)
    setLayout('')
    setSlot('')
    if (!issue || !chosen) return
    let live = true
    const query =
      issue.coverage === 'governorate' && chosen.city
        ? { issueId: issue.issueId, city: chosen.city }
        : { issueId: issue.issueId, governorate: chosen.governorate }
    getJson(numbersUrl(query as never))
      .then((body) => live && setNumbers(parseNumbersResponse(body)?.[0] ?? null))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [issue, chosen])

  const layouts: NumbersLayout[] = numbers?.layouts.filter((l) => l.free > 0) ?? []
  const layoutRow = layouts.find((l) => l.layout === layout) ?? null
  const slotRow = layoutRow?.slots.find((s) => String(s.number) === slot) ?? null

  const pick = () => {
    if (!issue || !chosen || !layoutRow || !slotRow) return
    onPick({
      issue: issue.issueId,
      issueTitle: issue.title,
      governorate: chosen.governorate,
      city: chosen.city,
      layout: layoutRow.layout,
      listingNumber: slotRow.number,
      page: slotLabel({
        number: slotRow.number,
        layout: layoutRow.layout,
        page: slotRow.page,
        position: slotRow.position,
      } as Slot),
      price: layoutRow.price,
      downpaymentAmount: layoutRow.downpaymentAmount,
    })
  }

  return (
    <div style={styles.picker} role="group" aria-label="Choose a free place">
      <strong>Choose a free place</strong>
      {failed ? (
        <p role="alert" style={styles.error}>
          The free places could not be loaded. Close this and try again.
        </p>
      ) : null}
      <label style={styles.field}>
        <span>Magazine issue</span>
        <select value={issueId} onChange={(e) => setIssueId(e.target.value)} style={styles.input}>
          <option value="">{issues === null ? 'Loading...' : 'Choose an issue'}</option>
          {(issues ?? []).map((i) => (
            <option key={i.issueId} value={i.issueId}>
              {i.title}
            </option>
          ))}
        </select>
      </label>
      {issue ? (
        <label style={styles.field}>
          <span>Region</span>
          <select value={region} onChange={(e) => setRegion(e.target.value)} style={styles.input}>
            <option value="">{places === null ? 'Loading...' : 'Choose a region'}</option>
            {(places ?? []).map((p) => (
              <option
                key={`${p.governorate}|${p.city ?? ''}`}
                value={`${p.governorate}|${p.city ?? ''}`}
                disabled={p.free === 0}
              >
                {regionName(p.governorate, p.city)} {p.free === 0 ? '(full)' : `(${p.free} free)`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {chosen ? (
        <label style={styles.field}>
          <span>Layout and price</span>
          <select value={layout} onChange={(e) => setLayout(e.target.value)} style={styles.input}>
            <option value="">{numbers === null ? 'Loading...' : 'Choose a layout'}</option>
            {layouts.map((l) => (
              <option key={l.layout} value={l.layout}>
                {PAGE_LAYOUT_LABELS[l.layout]} · {formatMoney(l.price, currency)} ({l.free} free)
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {layoutRow ? (
        <label style={styles.field}>
          <span>Page and position</span>
          <select value={slot} onChange={(e) => setSlot(e.target.value)} style={styles.input}>
            <option value="">Choose a free slot</option>
            {layoutRow.slots.map((s) => (
              <option key={s.number} value={s.number}>
                {slotLabel({
                  number: s.number,
                  layout: layoutRow.layout,
                  page: s.page,
                  position: s.position,
                } as Slot)}{' '}
                · No. {s.number}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p style={styles.buttons}>
        <button type="button" onClick={pick} disabled={!slotRow}>
          Use this place
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </div>
  )
}

const spotWords = (spot: Spot, currency: string) =>
  [
    spot.issueTitle,
    regionName(spot.governorate, spot.city),
    PAGE_LAYOUT_LABELS[spot.layout],
    spot.page,
    `No. ${spot.listingNumber}`,
    formatMoney(spot.price, currency),
  ].join(' · ')

export function ChangePlaces({
  doc,
  view,
  places,
  currency,
  onClose,
}: {
  doc: PanelDoc
  view: SubmissionView
  places: PanelPlace[]
  currency: string
  onClose: () => void
}) {
  const [rows, setRows] = useState<EditRow[]>(() => initialRows(places))
  // Which row is being given a new spot ('add' for a new place), or none.
  const [picking, setPicking] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [sendEmail, setSendEmail] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const preview = useMemo(() => previewChange(rows, view), [rows, view])
  const changed = isChanged(rows, places)
  const received = summarise(view.entries, view.price).received
  const money = (n: number) => formatMoney(n, currency)
  const ready = changed && preview.ok && reason.trim().length > 0 && !busy
  const edit = (key: string, next: EditRow | null) => {
    setConfirming(false)
    setRows((all) =>
      next === null ? all.filter((r) => r.key !== key) : all.map((r) => (r.key === key ? next : r)),
    )
  }

  const onPick = (spot: Spot) => {
    setConfirming(false)
    if (picking === 'add') {
      // A new place starts from the text of the first place, or of one just
      // taken off: staff edit it below.
      const from = rows.find((r) => r.kind === 'remove') ?? rows.find((r) => r.kind === 'keep')
      const source = from && 'place' in from ? from.place : null
      setRows((all) => [
        ...all,
        {
          key: `add-${Date.now()}`,
          kind: 'add',
          to: spot,
          description: source?.description ?? '',
          writeDescription: source?.writeDescription === true,
          photoFrom: source ? Number(source.id) : null,
        },
      ])
    } else if (picking) {
      setRows((all) =>
        all.map((r) =>
          r.key === picking
            ? r.kind === 'add'
              ? { ...r, to: spot }
              : 'place' in r
                ? { key: r.key, kind: 'move', place: r.place, to: spot }
                : r
            : r,
        ),
      )
    }
    setPicking(null)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/change-places', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          changeBody({ businessId: doc.id, rows, original: places, reason, sendEmail }),
        ),
      })
      if (response.ok) {
        window.location.reload()
        return
      }
      setError(refusalWords(await response.json().catch(() => null), response.status))
    } catch {
      setError('It did not go through. Check the connection and try again.')
    }
    setBusy(false)
  }

  return (
    <div style={styles.wrap} role="group" aria-label="Change places">
      <h4 style={styles.title}>Change places</h4>
      <p style={styles.hint}>
        Nothing is saved until you press Save. No refunds: once any money is received, the new total
        must be the same or higher. New places are reserved and old ones given back together, or
        nothing changes.
      </p>

      <ol style={styles.list}>
        {rows.map((row) => (
          <li key={row.key} style={styles.row}>
            {row.kind === 'keep' ? (
              <>
                <div>
                  <strong>{placeLine(row.place)}</strong>
                  {typeof row.place.price === 'number' ? (
                    <span style={styles.muted}> · {money(row.place.price)}</span>
                  ) : null}
                </div>
                <p style={styles.buttons}>
                  <button type="button" onClick={() => setPicking(row.key)}>
                    Move
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      edit(row.key, { key: row.key, kind: 'remove', place: row.place })
                    }
                  >
                    Remove
                  </button>
                </p>
              </>
            ) : null}
            {row.kind === 'move' ? (
              <>
                <div style={styles.struck}>{placeLine(row.place)}</div>
                <div>
                  <strong>Moves to: {spotWords(row.to, currency)}</strong>
                </div>
                <p style={styles.buttons}>
                  <button type="button" onClick={() => setPicking(row.key)}>
                    Choose another spot
                  </button>
                  <button
                    type="button"
                    onClick={() => edit(row.key, { key: row.key, kind: 'keep', place: row.place })}
                  >
                    Undo
                  </button>
                </p>
              </>
            ) : null}
            {row.kind === 'remove' ? (
              <>
                <div style={styles.struck}>{placeLine(row.place)}</div>
                <div style={styles.muted}>Removed: its number is given back when you save.</div>
                <p style={styles.buttons}>
                  <button
                    type="button"
                    onClick={() => edit(row.key, { key: row.key, kind: 'keep', place: row.place })}
                  >
                    Put it back
                  </button>
                </p>
              </>
            ) : null}
            {row.kind === 'add' ? (
              <>
                <div>
                  <strong>New: {spotWords(row.to, currency)}</strong>
                </div>
                <label style={styles.field}>
                  <span>Printed description</span>
                  <textarea
                    rows={3}
                    maxLength={PRINT_DESCRIPTION_MAX[row.to.layout]}
                    onPaste={(event) =>
                      preserveLongPaste(event, (description) =>
                        edit(row.key, { ...row, description }),
                      )
                    }
                    value={row.writeDescription ? '' : row.description}
                    disabled={row.writeDescription}
                    onChange={(e) => edit(row.key, { ...row, description: e.target.value })}
                    style={styles.input}
                  />
                  {!row.writeDescription && (
                    <small>
                      {row.description.length} / {PRINT_DESCRIPTION_MAX[row.to.layout]}
                    </small>
                  )}
                </label>
                <label style={styles.check}>
                  <input
                    type="checkbox"
                    checked={row.writeDescription}
                    onChange={(e) => edit(row.key, { ...row, writeDescription: e.target.checked })}
                  />
                  <span>Vardenia writes the description</span>
                </label>
                <label style={styles.field}>
                  <span>Printed photo</span>
                  <select
                    value={row.photoFrom ?? ''}
                    onChange={(e) =>
                      edit(row.key, {
                        ...row,
                        photoFrom: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    style={styles.input}
                  >
                    <option value="">The listing&apos;s main photo</option>
                    {places.map((p) => (
                      <option key={String(p.id)} value={String(p.id)}>
                        Same photo as {p.label ?? `place ${p.id}`}
                      </option>
                    ))}
                  </select>
                </label>
                <p style={styles.hint}>
                  To upload a different photo, save first, then use &ldquo;Edit printed text or
                  photo&rdquo; on the new place.
                </p>
                <p style={styles.buttons}>
                  <button type="button" onClick={() => setPicking(row.key)}>
                    Choose another spot
                  </button>
                  <button type="button" onClick={() => edit(row.key, null)}>
                    Remove this new place
                  </button>
                </p>
              </>
            ) : null}
            {picking === row.key ? (
              <SpotPicker currency={currency} onPick={onPick} onCancel={() => setPicking(null)} />
            ) : null}
          </li>
        ))}
      </ol>

      {picking === 'add' ? (
        <SpotPicker currency={currency} onPick={onPick} onCancel={() => setPicking(null)} />
      ) : (
        <p style={styles.buttons}>
          <button type="button" onClick={() => setPicking('add')}>
            Add a place
          </button>
        </p>
      )}

      <dl style={styles.summary}>
        <div>
          <dt>Total</dt>
          <dd>{totalWords(preview.oldTotal, preview.newTotal, currency)}</dd>
        </div>
        <div>
          <dt>Received</dt>
          <dd>{money(received)}</dd>
        </div>
        <div>
          <dt>Still to pay after</dt>
          <dd>{money(Math.max(0, preview.newTotal - received))}</dd>
        </div>
      </dl>
      {changed && !preview.ok ? (
        <p role="alert" style={styles.error}>
          {preview.message}
        </p>
      ) : null}
      {changed && preview.ok && preview.steppedBack ? (
        <p style={styles.hint}>
          The form was fully paid. It goes back to &ldquo;accepted&rdquo; for the difference, with a
          new deadline.
        </p>
      ) : null}

      <label style={styles.field}>
        <span>Reason (required, goes in the history)</span>
        <textarea
          rows={2}
          maxLength={1000}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value)
            setConfirming(false)
          }}
          style={styles.input}
        />
      </label>
      <label style={styles.check}>
        <input
          type="checkbox"
          checked={sendEmail}
          onChange={(e) => setSendEmail(e.target.checked)}
        />
        <span>Email the owner what changed and the new amount to pay</span>
      </label>
      {error ? (
        <p role="alert" style={styles.error}>
          {error}
        </p>
      ) : null}
      <p style={styles.buttons}>
        {confirming ? (
          <button type="button" onClick={() => void save()} disabled={!ready}>
            {busy ? 'Saving...' : sendEmail ? 'Yes, save and email the owner' : 'Yes, save'}
          </button>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} disabled={!ready}>
            Save changes
          </button>
        )}
        <button type="button" onClick={onClose} disabled={busy}>
          Close
        </button>
      </p>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    border: '1px solid var(--theme-elevation-150)',
    borderRadius: '6px',
    padding: 'var(--base)',
    margin: '0 0 var(--base)',
  },
  title: { margin: '0 0 0.5rem' },
  hint: { margin: '0 0 0.75rem', color: 'var(--theme-elevation-700)', fontSize: '0.9rem' },
  muted: { color: 'var(--theme-elevation-700)', fontSize: '0.9rem' },
  list: { margin: '0 0 0.75rem', paddingLeft: '1.25rem' },
  row: { margin: '0 0 0.75rem' },
  struck: { textDecoration: 'line-through', color: 'var(--theme-elevation-700)' },
  picker: {
    border: '1px dashed var(--theme-elevation-300)',
    borderRadius: '6px',
    padding: '0.75rem',
    margin: '0.5rem 0',
  },
  field: { display: 'grid', gap: '0.25rem', margin: '0 0 0.75rem' },
  check: { display: 'flex', gap: '0.5rem', alignItems: 'center', margin: '0 0 0.75rem' },
  input: { width: '100%', maxWidth: '32rem' },
  buttons: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '0.5rem 0' },
  summary: { display: 'grid', gap: '0.25rem', margin: '0 0 0.75rem' },
  error: { color: 'var(--theme-error-500)', margin: '0 0 0.75rem' },
}
