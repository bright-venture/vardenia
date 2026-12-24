'use client'

import { useTranslations } from 'next-intl'
import {
  MAX_NIGHTLIFE_EXTRAS,
  MAX_NIGHTLIFE_PACKAGES,
  MAX_TABLE_TYPES,
  NIGHTLIFE_EXTRA_UNITS,
  NIGHTLIFE_PRICE_UNITS,
} from '@vardenia/core/nightlife'
import type {
  EventNightRow,
  NightExtraRow,
  NightlifeDraft,
  NightPackageRow,
  OpeningHourRow,
  TableTypeRow,
} from '../../lib/partner-listing-edit'
import { NightlifePreview } from './NightlifePreview'
import { Field } from './PartnerField'
import { HINT, LINK, SECONDARY_BUTTON } from '../formStyles'

/**
 * A nightlife owner's setup (17 December 2026): the table types, packages,
 * extras and house rules a guest chooses from. All prices are the venue's
 * own, in US dollars, paid at the venue. Nothing here can set a commission or
 * a capacity; those stay with the team.
 */

const GROUP = 'border-ink-100 mt-6 border-t pt-6 first:mt-4 first:border-t-0 first:pt-0'
const GROUP_TITLE = 'text-ink-900 text-sm font-semibold'
const CHECK = 'flex min-h-[44px] items-center gap-2 text-sm text-ink-900'

let rowCounter = 0
const newKey = (prefix: string) => `${prefix}-new-${++rowCounter}`

export function NightlifeSetupFields({
  value,
  eventNights,
  openingHours,
  onChange,
  fieldErrors,
  fieldId,
}: {
  value: NightlifeDraft
  /** The listing's event nights, so a package can be tied to some of them. */
  eventNights: EventNightRow[]
  /** Its opening hours, so the check below knows the days it is closed. */
  openingHours: OpeningHourRow[]
  onChange: (next: NightlifeDraft) => void
  fieldErrors: Record<string, string>
  fieldId: (name: string) => string
}) {
  const t = useTranslations('partnerDetails')
  const set = (change: Partial<NightlifeDraft>) => onChange({ ...value, ...change })
  const setTable = (index: number, change: Partial<TableTypeRow>) =>
    set({ tableTypes: value.tableTypes.map((r, i) => (i === index ? { ...r, ...change } : r)) })
  const setPackage = (index: number, change: Partial<NightPackageRow>) =>
    set({ packages: value.packages.map((r, i) => (i === index ? { ...r, ...change } : r)) })
  const setExtra = (index: number, change: Partial<NightExtraRow>) =>
    set({ extras: value.extras.map((r, i) => (i === index ? { ...r, ...change } : r)) })
  const unitLabel = (unit: string) =>
    unit === 'per-guest' ? t('nlPerGuest') : unit === 'each' ? t('nlEach') : t('nlPerTable')
  const savedNights = eventNights.filter((night) => night.id)
  const savedTables = value.tableTypes.filter((table) => table.id)

  return (
    <div>
      <p className={HINT}>{t('nlHint')}</p>

      <div className={GROUP}>
        <h3 className={GROUP_TITLE}>{t('nlTableTypes')}</h3>
        <ul className="mt-3 space-y-4">
          {value.tableTypes.map((row, index) => {
            const base = `nightlife.tableTypes.${index}`
            return (
              <li
                key={row.key}
                className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-2"
              >
                <Field
                  fieldId={fieldId(`${row.key}-name`)}
                  title={t('nlName')}
                  error={fieldErrors[`${base}.name`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="auto"
                      maxLength={80}
                      value={row.name}
                      onChange={(e) => setTable(index, { name: e.target.value })}
                    />
                  )}
                </Field>
                <Field fieldId={fieldId(`${row.key}-note`)} title={t('nlNote')}>
                  {(props) => (
                    <input
                      {...props}
                      dir="auto"
                      maxLength={160}
                      value={row.note}
                      onChange={(e) => setTable(index, { note: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`${row.key}-min`)}
                  title={t('nlMinSeats')}
                  error={fieldErrors[`${base}.minSeats`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={row.minSeats}
                      onChange={(e) => setTable(index, { minSeats: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`${row.key}-max`)}
                  title={t('nlMaxSeats')}
                  error={fieldErrors[`${base}.maxSeats`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={row.maxSeats}
                      onChange={(e) => setTable(index, { maxSeats: e.target.value })}
                    />
                  )}
                </Field>
                <button
                  type="button"
                  className={`${LINK} min-h-[44px] justify-self-end text-sm sm:col-span-2`}
                  onClick={() =>
                    set({ tableTypes: value.tableTypes.filter((_, i) => i !== index) })
                  }
                >
                  {t('nlRemove')}
                </button>
              </li>
            )
          })}
        </ul>
        {fieldErrors['nightlife.tableTypes'] ? (
          <p className="text-sm text-red-700">{fieldErrors['nightlife.tableTypes']}</p>
        ) : null}
        {value.tableTypes.length < MAX_TABLE_TYPES ? (
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
            onClick={() =>
              set({
                tableTypes: [
                  ...value.tableTypes,
                  {
                    key: newKey('table'),
                    id: null,
                    name: '',
                    note: '',
                    minSeats: '',
                    maxSeats: '',
                  },
                ],
              })
            }
          >
            {t('nlAddTable')}
          </button>
        ) : null}
        <label className={`${CHECK} mt-4`}>
          <input
            type="checkbox"
            id={fieldId('nightlife-smokingSection')}
            aria-describedby={fieldId('nightlife-smokingSection-hint')}
            checked={value.smokingSection}
            onChange={(e) => set({ smokingSection: e.target.checked })}
          />
          {t('nlSmoking')}
        </label>
        <p id={fieldId('nightlife-smokingSection-hint')} className={HINT}>
          {t('nlSmokingHint')}
        </p>
      </div>

      <div className={GROUP}>
        <h3 className={GROUP_TITLE}>{t('nlPackages')}</h3>
        {eventNights.some((night) => !night.id) ? (
          <p className={HINT}>{t('nlUnsavedNights')}</p>
        ) : null}
        <ul className="mt-3 space-y-4">
          {value.packages.map((row, index) => {
            const base = `nightlife.packages.${index}`
            return (
              <li
                key={row.key}
                className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-2"
              >
                <Field
                  fieldId={fieldId(`${row.key}-name`)}
                  title={t('nlName')}
                  error={fieldErrors[`${base}.name`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="auto"
                      maxLength={80}
                      value={row.name}
                      onChange={(e) => setPackage(index, { name: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`${row.key}-price`)}
                  title={t('nlPrice')}
                  error={fieldErrors[`${base}.price`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="ltr"
                      inputMode="decimal"
                      value={row.price}
                      onChange={(e) => setPackage(index, { price: e.target.value })}
                    />
                  )}
                </Field>
                <Field fieldId={fieldId(`${row.key}-unit`)} title={t('nlUnit')}>
                  {(props) => (
                    <select
                      {...props}
                      value={row.unit}
                      onChange={(e) =>
                        setPackage(index, {
                          unit: e.target.value as NightPackageRow['unit'],
                        })
                      }
                    >
                      {NIGHTLIFE_PRICE_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unitLabel(unit)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field fieldId={fieldId(`${row.key}-drinks`)} title={t('nlDrinks')}>
                  {(props) => (
                    <input
                      {...props}
                      dir="auto"
                      maxLength={200}
                      value={row.drinks}
                      onChange={(e) => setPackage(index, { drinks: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`${row.key}-min`)}
                  title={t('nlMinGuests')}
                  error={fieldErrors[`${base}.minGuests`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={row.minGuests}
                      onChange={(e) => setPackage(index, { minGuests: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`${row.key}-max`)}
                  title={t('nlMaxGuests')}
                  error={fieldErrors[`${base}.maxGuests`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={row.maxGuests}
                      onChange={(e) => setPackage(index, { maxGuests: e.target.value })}
                    />
                  )}
                </Field>
                <div className="sm:col-span-2">
                  <Field fieldId={fieldId(`${row.key}-description`)} title={t('nlDescription')}>
                    {(props) => (
                      <textarea
                        {...props}
                        dir="auto"
                        rows={2}
                        maxLength={300}
                        value={row.description}
                        onChange={(e) => setPackage(index, { description: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                {savedNights.length > 0 ? (
                  <fieldset className="sm:col-span-2">
                    <legend className="text-ink-900 text-sm font-medium">{t('nlNights')}</legend>
                    <p className={HINT}>{t('nlNightsHint')}</p>
                    <div className="flex flex-wrap gap-x-5">
                      {savedNights.map((night) => (
                        <label key={night.id} className={CHECK}>
                          <input
                            type="checkbox"
                            checked={row.nights.includes(night.id as string)}
                            onChange={(e) =>
                              setPackage(index, {
                                nights: e.target.checked
                                  ? [...row.nights, night.id as string]
                                  : row.nights.filter((n) => n !== night.id),
                              })
                            }
                          />
                          {night.name || night.day || night.date}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                {savedTables.length > 0 ? (
                  <fieldset className="sm:col-span-2">
                    <legend className="text-ink-900 text-sm font-medium">
                      {t('nlTableTypesFor')}
                    </legend>
                    <p className={HINT}>{t('nlTableTypesForHint')}</p>
                    <div className="flex flex-wrap gap-x-5">
                      {savedTables.map((table) => (
                        <label key={table.id} className={CHECK}>
                          <input
                            type="checkbox"
                            checked={row.tableTypes.includes(table.id as string)}
                            onChange={(e) =>
                              setPackage(index, {
                                tableTypes: e.target.checked
                                  ? [...row.tableTypes, table.id as string]
                                  : row.tableTypes.filter((n) => n !== table.id),
                              })
                            }
                          />
                          {table.name || table.id}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                  <label className={CHECK}>
                    <input
                      type="checkbox"
                      checked={row.active}
                      onChange={(e) => setPackage(index, { active: e.target.checked })}
                    />
                    {t('nlActive')}
                  </label>
                  <button
                    type="button"
                    className={`${LINK} min-h-[44px] text-sm`}
                    onClick={() => set({ packages: value.packages.filter((_, i) => i !== index) })}
                  >
                    {t('nlRemove')}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
        {fieldErrors['nightlife.packages'] ? (
          <p className="text-sm text-red-700">{fieldErrors['nightlife.packages']}</p>
        ) : null}
        {value.packages.length < MAX_NIGHTLIFE_PACKAGES ? (
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
            onClick={() =>
              set({
                packages: [
                  ...value.packages,
                  {
                    key: newKey('night-package'),
                    id: null,
                    name: '',
                    description: '',
                    drinks: '',
                    price: '',
                    unit: 'per-table',
                    minGuests: '',
                    maxGuests: '',
                    nights: [],
                    tableTypes: [],
                    active: true,
                  },
                ],
              })
            }
          >
            {t('nlAddPackage')}
          </button>
        ) : null}
      </div>

      <div className={GROUP}>
        <h3 className={GROUP_TITLE}>{t('nlExtras')}</h3>
        <ul className="mt-3 space-y-4">
          {value.extras.map((row, index) => {
            const base = `nightlife.extras.${index}`
            return (
              <li
                key={row.key}
                className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-3"
              >
                <Field
                  fieldId={fieldId(`${row.key}-name`)}
                  title={t('nlName')}
                  error={fieldErrors[`${base}.name`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="auto"
                      maxLength={80}
                      value={row.name}
                      onChange={(e) => setExtra(index, { name: e.target.value })}
                    />
                  )}
                </Field>
                <Field
                  fieldId={fieldId(`${row.key}-price`)}
                  title={t('nlPrice')}
                  error={fieldErrors[`${base}.price`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      dir="ltr"
                      inputMode="decimal"
                      value={row.price}
                      onChange={(e) => setExtra(index, { price: e.target.value })}
                    />
                  )}
                </Field>
                <Field fieldId={fieldId(`${row.key}-unit`)} title={t('nlUnit')}>
                  {(props) => (
                    <select
                      {...props}
                      value={row.unit}
                      onChange={(e) =>
                        setExtra(index, { unit: e.target.value as NightExtraRow['unit'] })
                      }
                    >
                      {NIGHTLIFE_EXTRA_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unitLabel(unit)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-3">
                  <label className={CHECK}>
                    <input
                      type="checkbox"
                      checked={row.active}
                      onChange={(e) => setExtra(index, { active: e.target.checked })}
                    />
                    {t('nlActive')}
                  </label>
                  <button
                    type="button"
                    className={`${LINK} min-h-[44px] text-sm`}
                    onClick={() => set({ extras: value.extras.filter((_, i) => i !== index) })}
                  >
                    {t('nlRemove')}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
        {fieldErrors['nightlife.extras'] ? (
          <p className="text-sm text-red-700">{fieldErrors['nightlife.extras']}</p>
        ) : null}
        {value.extras.length < MAX_NIGHTLIFE_EXTRAS ? (
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
            onClick={() =>
              set({
                extras: [
                  ...value.extras,
                  {
                    key: newKey('night-extra'),
                    id: null,
                    name: '',
                    price: '',
                    unit: 'each',
                    active: true,
                  },
                ],
              })
            }
          >
            {t('nlAddExtra')}
          </button>
        ) : null}
      </div>

      {/* Directly under what it checks: the tables, packages and extras. */}
      {value.tableTypes.length + value.packages.length + value.extras.length > 0 ? (
        <NightlifePreview value={value} eventNights={eventNights} openingHours={openingHours} />
      ) : null}

      <div className={GROUP}>
        <h3 className={GROUP_TITLE}>{t('nlRules')}</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Field
            fieldId={fieldId('nl-rules-age')}
            title={t('nlMinAge')}
            error={fieldErrors['nightlife.rules.minAge']}
          >
            {(props) => (
              <input
                {...props}
                type="number"
                inputMode="numeric"
                min={0}
                value={value.rules.minAge}
                onChange={(e) => set({ rules: { ...value.rules, minAge: e.target.value } })}
              />
            )}
          </Field>
          <Field fieldId={fieldId('nl-rules-dress')} title={t('nlDressCode')}>
            {(props) => (
              <input
                {...props}
                dir="auto"
                maxLength={120}
                value={value.rules.dressCode}
                onChange={(e) => set({ rules: { ...value.rules, dressCode: e.target.value } })}
              />
            )}
          </Field>
          <Field
            fieldId={fieldId('nl-rules-hold')}
            title={t('nlHold')}
            error={fieldErrors['nightlife.rules.holdMinutes']}
          >
            {(props) => (
              <input
                {...props}
                type="number"
                inputMode="numeric"
                min={0}
                value={value.rules.holdMinutes}
                onChange={(e) => set({ rules: { ...value.rules, holdMinutes: e.target.value } })}
              />
            )}
          </Field>
        </div>
      </div>
    </div>
  )
}
