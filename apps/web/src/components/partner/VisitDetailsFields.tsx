'use client'

import { useLocale, useTranslations } from 'next-intl'
import { TOUR_LANGUAGES, type VisitField } from '@vardenia/core/attributes'
import { DAY_ORDER, type DayKey } from '../../lib/hours'
import type { VisitDraft } from '../../lib/partner-listing-edit'
import { CheckboxGroup, Field } from './PartnerField'
import { HINT, LINK, SECONDARY_BUTTON } from '../formStyles'

/**
 * Visit details in Listing details (15 December 2026): only the fields the
 * kind of place states (core visitFieldsFor).
 *
 * - festivals: dates of each edition, line-up, ticket link;
 * - guided tours: meeting point, departures, duration, languages, largest
 *   group, what is included;
 * - activities: duration, minimum age, meeting point, season;
 * - pools and historic sites: season.
 *
 * Day, month and language names come from Intl in the reader's language, so
 * they need no message keys.
 */

const MONDAY = Date.UTC(2024, 0, 1)
const GROUP = 'border-ink-100 mt-6 border-t pt-6 first:mt-4 first:border-t-0 first:pt-0'
const GROUP_TITLE = 'text-ink-900 text-sm font-semibold'
const MAX_ROWS = 20

let rowCounter = 0
const newKey = (prefix: string) => `${prefix}-new-${++rowCounter}`

export function VisitDetailsFields({
  fields,
  value,
  onChange,
  fieldErrors,
  fieldId,
}: {
  fields: readonly VisitField[]
  value: VisitDraft
  onChange: (next: VisitDraft) => void
  fieldErrors: Record<string, string>
  fieldId: (name: string) => string
}) {
  const t = useTranslations('partnerDetails')
  const locale = useLocale()
  const has = (field: VisitField) => fields.includes(field)
  const set = (change: Partial<VisitDraft>) => onChange({ ...value, ...change })

  const dayName = (day: DayKey) =>
    new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(MONDAY + DAY_ORDER.indexOf(day) * 86_400_000),
    )
  const monthName = (month: number) =>
    new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, month - 1, 1)),
    )
  const languageNames = new Intl.DisplayNames([locale], { type: 'language' })

  const numberField = (name: 'durationHours' | 'maxGroupSize' | 'minAge') => (
    <Field
      key={name}
      fieldId={fieldId(`visit-${name}`)}
      title={t(`visit_${name}`)}
      error={fieldErrors[`visit.${name}`]}
    >
      {(props) => (
        <input
          {...props}
          dir="ltr"
          type="text"
          inputMode={name === 'durationHours' ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={value[name]}
          onChange={(e) => set({ [name]: e.target.value })}
        />
      )}
    </Field>
  )

  return (
    <div>
      {has('festivalDates') ? (
        <div className={GROUP}>
          <h3 className={GROUP_TITLE}>{t('visit_festivalDates')}</h3>
          <p className={HINT}>{t('visit_festivalDatesHint')}</p>
          <ul className="mt-3 space-y-4">
            {value.festivalDates.map((row, index) => (
              <li key={row.key} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                {(['startsOn', 'endsOn'] as const).map((name) => (
                  <Field
                    key={name}
                    fieldId={fieldId(`edition-${row.key}-${name}`)}
                    title={t(name === 'startsOn' ? 'visit_firstDay' : 'visit_lastDay')}
                    error={fieldErrors[`visit.festivalDates.${index}.${name}`]}
                  >
                    {(props) => (
                      <input
                        {...props}
                        dir="ltr"
                        type="date"
                        required
                        value={row[name]}
                        onChange={(e) =>
                          set({
                            festivalDates: value.festivalDates.map((other, i) =>
                              i === index ? { ...other, [name]: e.target.value } : other,
                            ),
                          })
                        }
                      />
                    )}
                  </Field>
                ))}
                <button
                  type="button"
                  className={`${LINK} min-h-[44px] text-sm`}
                  onClick={() =>
                    set({ festivalDates: value.festivalDates.filter((_, i) => i !== index) })
                  }
                >
                  {t('visit_remove')}
                </button>
              </li>
            ))}
          </ul>
          {value.festivalDates.length < MAX_ROWS ? (
            <button
              type="button"
              className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
              onClick={() =>
                set({
                  festivalDates: [
                    ...value.festivalDates,
                    { key: newKey('edition'), id: null, startsOn: '', endsOn: '' },
                  ],
                })
              }
            >
              {t('visit_addEdition')}
            </button>
          ) : null}
        </div>
      ) : null}

      {has('lineup') || has('ticketUrl') ? (
        <div className={`${GROUP} grid gap-5`}>
          {has('lineup') ? (
            <Field
              fieldId={fieldId('visit-lineup')}
              title={t('visit_lineup')}
              hint={t('visit_lineupHint')}
              error={fieldErrors['visit.lineup']}
            >
              {(props) => (
                <textarea
                  {...props}
                  dir="auto"
                  rows={4}
                  maxLength={2000}
                  value={value.lineup}
                  onChange={(e) => set({ lineup: e.target.value })}
                />
              )}
            </Field>
          ) : null}
          {has('ticketUrl') ? (
            <Field
              fieldId={fieldId('visit-ticketUrl')}
              title={t('visit_ticketUrl')}
              hint={t('visit_ticketUrlHint')}
              error={fieldErrors['visit.ticketUrl']}
            >
              {(props) => (
                <input
                  {...props}
                  dir="ltr"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://"
                  value={value.ticketUrl}
                  onChange={(e) => set({ ticketUrl: e.target.value })}
                />
              )}
            </Field>
          ) : null}
        </div>
      ) : null}

      {has('meetingPoint') ? (
        <div className={GROUP}>
          <Field
            fieldId={fieldId('visit-meetingPoint')}
            title={t('visit_meetingPoint')}
            hint={t('visit_meetingPointHint')}
            error={fieldErrors['visit.meetingPoint']}
          >
            {(props) => (
              <input
                {...props}
                dir="auto"
                type="text"
                maxLength={200}
                value={value.meetingPoint}
                onChange={(e) => set({ meetingPoint: e.target.value })}
              />
            )}
          </Field>
        </div>
      ) : null}

      {has('departures') ? (
        <div className={GROUP}>
          <h3 className={GROUP_TITLE}>{t('visit_departures')}</h3>
          <p className={HINT}>{t('visit_departuresHint')}</p>
          <ul className="mt-3 space-y-4">
            {value.departures.map((row, index) => (
              <li key={row.key} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Field fieldId={fieldId(`departure-${row.key}-day`)} title={t('visit_day')}>
                  {(props) => (
                    <select
                      {...props}
                      value={row.day}
                      onChange={(e) =>
                        set({
                          departures: value.departures.map((other, i) =>
                            i === index ? { ...other, day: e.target.value as DayKey } : other,
                          ),
                        })
                      }
                    >
                      {DAY_ORDER.map((day) => (
                        <option key={day} value={day}>
                          {dayName(day)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`departure-${row.key}-time`)}
                  title={t('visit_time')}
                  error={fieldErrors[`visit.departures.${index}.time`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="ltr"
                      type="time"
                      required
                      value={row.time}
                      onChange={(e) =>
                        set({
                          departures: value.departures.map((other, i) =>
                            i === index ? { ...other, time: e.target.value } : other,
                          ),
                        })
                      }
                    />
                  )}
                </Field>
                <button
                  type="button"
                  className={`${LINK} min-h-[44px] text-sm`}
                  onClick={() =>
                    set({ departures: value.departures.filter((_, i) => i !== index) })
                  }
                >
                  {t('visit_remove')}
                </button>
              </li>
            ))}
          </ul>
          {value.departures.length < MAX_ROWS ? (
            <button
              type="button"
              className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
              onClick={() =>
                set({
                  departures: [
                    ...value.departures,
                    { key: newKey('departure'), id: null, day: 'sat', time: '' },
                  ],
                })
              }
            >
              {t('visit_addDeparture')}
            </button>
          ) : null}
        </div>
      ) : null}

      {has('durationHours') || has('maxGroupSize') || has('minAge') ? (
        <div className={`${GROUP} grid gap-5 sm:grid-cols-3`}>
          {has('durationHours') ? numberField('durationHours') : null}
          {has('maxGroupSize') ? numberField('maxGroupSize') : null}
          {has('minAge') ? numberField('minAge') : null}
        </div>
      ) : null}

      {has('languages') ? (
        <div className={GROUP}>
          <CheckboxGroup
            groupId={fieldId('visit-languages')}
            legend={t('visit_languages')}
            options={TOUR_LANGUAGES.map((code) => ({
              value: code,
              label: languageNames.of(code) ?? code,
              checked: value.languages.includes(code),
              onChange: (checked) =>
                set({
                  languages: checked
                    ? [...value.languages, code]
                    : value.languages.filter((c) => c !== code),
                }),
            }))}
          />
        </div>
      ) : null}

      {has('included') ? (
        <div className={GROUP}>
          <Field
            fieldId={fieldId('visit-included')}
            title={t('visit_included')}
            hint={t('visit_includedHint')}
            error={fieldErrors['visit.included']}
          >
            {(props) => (
              <textarea
                {...props}
                dir="auto"
                rows={3}
                maxLength={1000}
                value={value.included}
                onChange={(e) => set({ included: e.target.value })}
              />
            )}
          </Field>
        </div>
      ) : null}

      {has('season') ? (
        <div className={GROUP}>
          <h3 className={GROUP_TITLE}>{t('visit_season')}</h3>
          <p className={HINT}>{t('visit_seasonHint')}</p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {(['seasonFrom', 'seasonTo'] as const).map((name) => (
              <Field
                key={name}
                fieldId={fieldId(`visit-${name}`)}
                title={t(name === 'seasonFrom' ? 'visit_seasonFrom' : 'visit_seasonTo')}
              >
                {(props) => (
                  <select
                    {...props}
                    value={value[name]}
                    onChange={(e) => set({ [name]: e.target.value })}
                  >
                    <option value="">{t('visit_yearRound')}</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                      <option key={month} value={String(month)}>
                        {monthName(month)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
