'use client'

import { useLocale, useTranslations } from 'next-intl'
import {
  ACTIVITY_GROUPS,
  ACTIVITY_LEVELS,
  ACTIVITY_TYPES,
  MAX_ACTIVITY_OFFERS,
  MAX_EVENT_NIGHTS,
  TOUR_LANGUAGES,
  type VisitField,
} from '@vardenia/core/attributes'
import { EVENT_TYPES } from '@vardenia/core/nightlife'
import type { Locale } from '@vardenia/i18n'
import { activityGroupLabel, activityLevelLabel, activityTypeLabel } from '../../lib/labels'
import { DAY_ORDER, type DayKey } from '../../lib/hours'
import {
  MAX_EDITION_TICKETS,
  type ActivityOfferRow,
  type DateRangeRow,
  type EventNightRow,
  type TicketRow,
  type VisitDraft,
} from '../../lib/partner-listing-edit'
import { GOVERNORATES } from '@vardenia/core/regions'
import { CheckboxGroup, Field } from './PartnerField'
import { HINT, LINK, SECONDARY_BUTTON } from '../formStyles'

/**
 * Visit details in Listing details (15 December 2026): only the fields the
 * kind of place states (core visitFieldsFor).
 *
 * - festivals: dates of each edition, line-up, ticket link;
 * - guided tours: meeting point, departures, duration, languages, largest
 *   group, what is included;
 * - activities: the kinds of activity, a price list (each line with its
 *   duration, minimum age, level and prices) and the season;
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
  const nightlifeT = useTranslations('nightlife')
  const eventTypeLabel = (type: string) => nightlifeT(`eventType.${type}`)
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
  const setEdition = (index: number, change: Partial<DateRangeRow>) =>
    set({
      festivalDates: value.festivalDates.map((row, i) =>
        i === index ? { ...row, ...change } : row,
      ),
    })
  const setTicket = (edition: number, ticket: number, change: Partial<TicketRow>) =>
    setEdition(edition, {
      tickets: value.festivalDates[edition]!.tickets.map((row, i) =>
        i === ticket ? { ...row, ...change } : row,
      ),
    })
  const setOffer = (index: number, change: Partial<ActivityOfferRow>) =>
    set({
      activityOffers: value.activityOffers.map((row, i) =>
        i === index ? { ...row, ...change } : row,
      ),
    })
  const ticked = ACTIVITY_TYPES.filter((a) => value.activityTypes.includes(a.slug))
  const setNight = (index: number, change: Partial<EventNightRow>) =>
    set({
      eventNights: value.eventNights.map((row, i) => (i === index ? { ...row, ...change } : row)),
    })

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
              <li
                key={row.key}
                className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-3"
              >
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
                        onChange={(e) => setEdition(index, { [name]: e.target.value })}
                      />
                    )}
                  </Field>
                ))}
                <div className="sm:col-span-3">
                  <p className="text-ink-900 text-sm font-medium">{t('visit_tickets')}</p>
                  <p className={HINT}>{t('visit_ticketsHint')}</p>
                  {row.tickets.length > 0 ? (
                    <ul className="mt-3 space-y-3">
                      {row.tickets.map((ticket, t2) => (
                        <li
                          key={ticket.key}
                          className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end"
                        >
                          <Field
                            fieldId={fieldId(`ticket-${ticket.key}-name`)}
                            title={t('visit_ticketName')}
                            error={fieldErrors[`visit.festivalDates.${index}.tickets.${t2}.name`]}
                          >
                            {(props) => (
                              <input
                                {...props}
                                dir="auto"
                                type="text"
                                maxLength={60}
                                placeholder={t('visit_ticketNamePlaceholder')}
                                value={ticket.name}
                                onChange={(e) => setTicket(index, t2, { name: e.target.value })}
                              />
                            )}
                          </Field>
                          <Field
                            fieldId={fieldId(`ticket-${ticket.key}-price`)}
                            title={t('visit_ticketPrice')}
                            error={fieldErrors[`visit.festivalDates.${index}.tickets.${t2}.price`]}
                          >
                            {(props) => (
                              <input
                                {...props}
                                dir="ltr"
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                value={ticket.price}
                                onChange={(e) => setTicket(index, t2, { price: e.target.value })}
                              />
                            )}
                          </Field>
                          <button
                            type="button"
                            className={`${LINK} min-h-[44px] text-sm`}
                            onClick={() =>
                              setEdition(index, {
                                tickets: row.tickets.filter((_, i) => i !== t2),
                              })
                            }
                          >
                            {t('visit_remove')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {row.tickets.length < MAX_EDITION_TICKETS ? (
                    <button
                      type="button"
                      className={`${SECONDARY_BUTTON} mt-3 px-4 py-2 text-xs`}
                      onClick={() =>
                        setEdition(index, {
                          tickets: [
                            ...row.tickets,
                            { key: newKey('ticket'), id: null, name: '', price: '' },
                          ],
                        })
                      }
                    >
                      {t('visit_addTicket')}
                    </button>
                  ) : null}
                </div>
                <div className="sm:col-span-3">
                  <Field
                    fieldId={fieldId(`edition-${row.key}-lineup`)}
                    title={t('visit_editionLineup')}
                    hint={t('visit_editionLineupHint')}
                  >
                    {(props) => (
                      <textarea
                        {...props}
                        dir="auto"
                        rows={3}
                        maxLength={2000}
                        value={row.lineup}
                        onChange={(e) => setEdition(index, { lineup: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                <button
                  type="button"
                  className={`${LINK} min-h-[44px] justify-self-end text-sm sm:col-span-3`}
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
                    {
                      key: newKey('edition'),
                      id: null,
                      startsOn: '',
                      endsOn: '',
                      lineup: '',
                      tickets: [],
                    },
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

      {has('serviceType') ? (
        <div className={GROUP}>
          <Field
            fieldId={fieldId('visit-serviceType')}
            title={t('visit_serviceType')}
            hint={t('visit_serviceTypeHint')}
            error={fieldErrors['visit.serviceType']}
          >
            {(props) => (
              <input
                {...props}
                dir="auto"
                type="text"
                maxLength={120}
                value={value.serviceType}
                onChange={(e) => set({ serviceType: e.target.value })}
              />
            )}
          </Field>
        </div>
      ) : null}

      {has('areaServed') ? (
        <div className={GROUP}>
          <CheckboxGroup
            groupId={fieldId('visit-areaServed')}
            legend={t('visit_areaServed')}
            hint={t('visit_areaServedHint')}
            options={GOVERNORATES.map((g) => ({
              value: g.slug,
              label: locale === 'ar' ? g.ar : g.en,
              checked: value.areaServed.includes(g.slug),
              onChange: (checked) =>
                set({
                  areaServed: checked
                    ? [...value.areaServed, g.slug]
                    : value.areaServed.filter((slug) => slug !== g.slug),
                }),
            }))}
          />
        </div>
      ) : null}

      {has('eventNights') ? (
        <div className={GROUP}>
          <h3 className={GROUP_TITLE}>{t('visit_eventNights')}</h3>
          <p className={HINT}>{t('visit_eventNightsHint')}</p>
          <ul className="mt-3 space-y-4">
            {value.eventNights.map((row, index) => (
              <li
                key={row.key}
                className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-3"
              >
                <Field
                  fieldId={fieldId(`night-${row.key}-name`)}
                  title={t('visit_nightName')}
                  error={fieldErrors[`visit.eventNights.${index}.name`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="auto"
                      type="text"
                      required
                      maxLength={80}
                      value={row.name}
                      onChange={(e) => setNight(index, { name: e.target.value })}
                    />
                  )}
                </Field>
                <Field fieldId={fieldId(`night-${row.key}-day`)} title={t('visit_nightEvery')}>
                  {(props) => (
                    <select
                      {...props}
                      value={row.day}
                      onChange={(e) =>
                        setNight(index, {
                          day: e.target.value as DayKey | '',
                          ...(e.target.value ? { date: '' } : {}),
                        })
                      }
                    >
                      <option value="">{t('visit_nightOnDate')}</option>
                      {DAY_ORDER.map((day) => (
                        <option key={day} value={day}>
                          {dayName(day)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`night-${row.key}-date`)}
                  title={t('visit_nightDate')}
                  error={fieldErrors[`visit.eventNights.${index}.date`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="ltr"
                      type="date"
                      disabled={row.day !== ''}
                      value={row.date}
                      onChange={(e) => setNight(index, { date: e.target.value })}
                    />
                  )}
                </Field>
                <Field fieldId={fieldId(`night-${row.key}-type`)} title={t('visit_nightType')}>
                  {(props) => (
                    <select
                      {...props}
                      value={row.type ?? ''}
                      onChange={(e) => setNight(index, { type: e.target.value })}
                    >
                      <option value="">{t('visit_nightTypeNone')}</option>
                      {EVENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {eventTypeLabel(type)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`night-${row.key}-start`)}
                  title={t('visit_nightStart')}
                  error={fieldErrors[`visit.eventNights.${index}.startTime`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="ltr"
                      type="time"
                      value={row.startTime ?? ''}
                      onChange={(e) => setNight(index, { startTime: e.target.value })}
                    />
                  )}
                </Field>
                <label className="flex min-h-[44px] items-end gap-2 pb-2 text-sm">
                  <input
                    type="checkbox"
                    checked={row.closed === true}
                    onChange={(e) => setNight(index, { closed: e.target.checked })}
                  />
                  {t('visit_nightClosed')}
                </label>
                <div className="sm:col-span-3">
                  <Field
                    fieldId={fieldId(`night-${row.key}-details`)}
                    title={t('visit_nightDetails')}
                    hint={t('visit_nightDetailsHint')}
                  >
                    {(props) => (
                      <textarea
                        {...props}
                        dir="auto"
                        rows={2}
                        maxLength={300}
                        value={row.details}
                        onChange={(e) => setNight(index, { details: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                <button
                  type="button"
                  className={`${LINK} min-h-[44px] justify-self-end text-sm sm:col-span-3`}
                  onClick={() =>
                    set({ eventNights: value.eventNights.filter((_, i) => i !== index) })
                  }
                >
                  {t('visit_remove')}
                </button>
              </li>
            ))}
          </ul>
          {value.eventNights.length < MAX_EVENT_NIGHTS ? (
            <button
              type="button"
              className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
              onClick={() =>
                set({
                  eventNights: [
                    ...value.eventNights,
                    { key: newKey('night'), id: null, name: '', day: 'fri', date: '', details: '' },
                  ],
                })
              }
            >
              {t('visit_addNight')}
            </button>
          ) : null}
        </div>
      ) : null}

      {has('activityTypes') ? (
        <div className={GROUP}>
          <h3 className={GROUP_TITLE}>{t('visit_activityTypes')}</h3>
          <p className={HINT}>{t('visit_activityTypesHint')}</p>
          {ACTIVITY_GROUPS.map((group) => (
            <CheckboxGroup
              key={group.slug}
              groupId={fieldId(`visit-activity-${group.slug}`)}
              legend={activityGroupLabel(group.slug, locale as Locale)}
              options={ACTIVITY_TYPES.filter((a) => a.group === group.slug).map((a) => ({
                value: a.slug,
                label: activityTypeLabel(a.slug, locale as Locale),
                checked: value.activityTypes.includes(a.slug),
                onChange: (checked) =>
                  set({
                    activityTypes: checked
                      ? [...value.activityTypes, a.slug]
                      : value.activityTypes.filter((slug) => slug !== a.slug),
                  }),
              }))}
            />
          ))}
        </div>
      ) : null}

      {has('activityOffers') ? (
        <div className={GROUP}>
          <h3 className={GROUP_TITLE}>{t('visit_activityOffers')}</h3>
          <p className={HINT}>{t('visit_activityOffersHint')}</p>
          <ul className="mt-3 space-y-4">
            {value.activityOffers.map((row, index) => {
              const at = `visit.activityOffers.${index}`
              const numberInput = (
                name: 'durationHours' | 'minAge' | 'price' | 'childPrice',
                title: string,
              ) => (
                <Field
                  key={name}
                  fieldId={fieldId(`offer-${row.key}-${name}`)}
                  title={title}
                  error={fieldErrors[`${at}.${name}`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="ltr"
                      type="text"
                      inputMode={name === 'minAge' ? 'numeric' : 'decimal'}
                      autoComplete="off"
                      value={row[name]}
                      onChange={(e) => setOffer(index, { [name]: e.target.value })}
                    />
                  )}
                </Field>
              )
              return (
                <li
                  key={row.key}
                  className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-2"
                >
                  <Field
                    fieldId={fieldId(`offer-${row.key}-name`)}
                    title={t('visit_offerName')}
                    error={fieldErrors[`${at}.name`]}
                  >
                    {(props) => (
                      <input
                        {...props}
                        dir="auto"
                        type="text"
                        maxLength={80}
                        placeholder={t('visit_offerNamePlaceholder')}
                        value={row.name}
                        onChange={(e) => setOffer(index, { name: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field
                    fieldId={fieldId(`offer-${row.key}-type`)}
                    title={t('visit_offerType')}
                    hint={ticked.length === 0 ? t('visit_offerTypeHint') : undefined}
                    error={fieldErrors[`${at}.activityType`]}
                  >
                    {(props) => (
                      <select
                        {...props}
                        value={row.activityType}
                        onChange={(e) => setOffer(index, { activityType: e.target.value })}
                      >
                        <option value="">{t('visit_notSet')}</option>
                        {/* A kind unticked above stays shown on its line, so the
                            refusal on save names what is wrong. */}
                        {row.activityType && !ticked.some((a) => a.slug === row.activityType) ? (
                          <option value={row.activityType}>
                            {activityTypeLabel(row.activityType, locale as Locale)}
                          </option>
                        ) : null}
                        {ticked.map((a) => (
                          <option key={a.slug} value={a.slug}>
                            {activityTypeLabel(a.slug, locale as Locale)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  {numberInput('durationHours', t('visit_durationHours'))}
                  {numberInput('minAge', t('visit_minAge'))}
                  <Field fieldId={fieldId(`offer-${row.key}-level`)} title={t('visit_offerLevel')}>
                    {(props) => (
                      <select
                        {...props}
                        value={row.level}
                        onChange={(e) => setOffer(index, { level: e.target.value })}
                      >
                        <option value="">{t('visit_notSet')}</option>
                        {ACTIVITY_LEVELS.map((level) => (
                          <option key={level.slug} value={level.slug}>
                            {activityLevelLabel(level.slug, locale as Locale)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {numberInput('price', t('visit_offerPrice'))}
                    {numberInput('childPrice', t('visit_offerChildPrice'))}
                  </div>
                  <button
                    type="button"
                    className={`${LINK} min-h-[44px] justify-self-end text-sm sm:col-span-2`}
                    onClick={() =>
                      set({ activityOffers: value.activityOffers.filter((_, i) => i !== index) })
                    }
                  >
                    {t('visit_remove')}
                  </button>
                </li>
              )
            })}
          </ul>
          {value.activityOffers.length < MAX_ACTIVITY_OFFERS ? (
            <button
              type="button"
              className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
              onClick={() =>
                set({
                  activityOffers: [
                    ...value.activityOffers,
                    {
                      key: newKey('offer'),
                      id: null,
                      name: '',
                      activityType: '',
                      durationHours: '',
                      minAge: '',
                      level: '',
                      price: '',
                      childPrice: '',
                    },
                  ],
                })
              }
            >
              {t('visit_addOffer')}
            </button>
          ) : null}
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
