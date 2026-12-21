# Google Maps for places, region and city — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything outside the magazine picks a place by searching Google Maps; the place's point, map link, address, governorate and city come from that result.

**Architecture:** One shared search box (Google Places Autocomplete, browser key) hands a place id to our server. The server re-reads the place from Google Places Details (server key), never trusting browser coordinates, maps Google's region and city names to our fixed slugs with the existing `cityForPlace`/`CITY_ALIASES`, and returns `{placeId, mapUrl, location, address, governorate, city|null}`. Each form and endpoint stores that result. Magazine code and magazine-owned values are never written.

**Tech Stack:** Next 15 / Payload 3.90, Google Places API (New), vitest, `@vardenia/core` pure helpers.

**Spec:** the user's messages of 14 Dec 2026 (no separate spec file).

## Global Constraints

- Nothing in the magazine changes: `PlaceSubmissionForm`, `components/places/form-model.ts`, `Issues`, `ListingRanges`, `MagazinePlaces`, `lib/place-submission*.ts`, the magazine reader. Its governorates and cities stay as they are.
- A listing that came from a magazine form (has a `submission`) keeps its governorate and city; Google never overwrites them. Its point and map link may be searched.
- Governorate stays required and is one of the 8 slugs; city is optional and is `null` when Google's city is not in our list. Never invent a city.
- A point must lie within Lebanon (`isWithinLebanon`, as today).
- Old listings are not back-filled; Google applies only when someone edits the place.
- The key never reaches the repo: `.env.example` gets empty placeholders; real keys are set in Netlify by the user.
- The user commits. Do not commit.
- The directory listing page's embedded map is already built (`components/ListingMap.tsx`, `embedMapSrc`, CSP `frame-src`); not part of this plan.

## Review Focus

- Google returns a region name we do not map (e.g. a Syrian or Israeli result): refuse with "outside Lebanon", write nothing.
- Google returns a city not in our list: governorate set, city left null, no error.
- Browser posts a forged `location` with a real place id: the server's own lookup wins.
- Editing a magazine-origin listing: governorate/city untouched even if the place changes.
- Google is down or the key is missing: forms still save by hand (existing fields), the search box says it is unavailable.

---

### Task 1: Name mapping and result shape (pure, core)

**Files:**

- Create: `packages/core/src/google-place.ts`, `packages/core/src/google-place.test.ts`
- Modify: `packages/core/src/index.ts` (export)

**Interfaces:**

- Produces: `type PlaceResult = { placeId: string; mapUrl: string; location: [number, number]; address: string; governorate: GovernorateSlug; city: string | null }`; `resolvePlace(details: GoogleDetails): PlaceResult | { error: 'outside-lebanon' | 'unmapped-region' }` where `GoogleDetails` is `{ id, location:{latitude,longitude}, formattedAddress, googleMapsUri, addressComponents:{longText,types[]}[] }`.

- [ ] **Step 1: Failing tests** in `google-place.test.ts`: Jounieh details → governorate `mount-lebanon`, city `jounieh`; a village not in the list → city `null`; point in Syria → `outside-lebanon`; region "Mount Lebanon Governorate"/"North Governorate"/"Beirut Governorate" etc. each map to the right slug; unknown region → `unmapped-region`; `location` returned as `[lng, lat]`.
- [ ] **Step 2: Run, expect FAIL** — `pnpm --filter @vardenia/core vitest run google-place`.
- [ ] **Step 3: Implement `resolvePlace`.** Region from component type `administrative_area_level_1`, matched through a name table (strip "Governorate", `placeKey`) onto `GOVERNORATES`; city from `locality`, then `administrative_area_level_2`, then `sublocality`, via `cityForPlace(name, governorate)`. Reject with `isWithinLebanon` first.
- [ ] **Step 4: Run, expect PASS.**

### Task 2: Server lookup and endpoint

**Files:**

- Create: `apps/web/src/lib/google-places.ts`, `apps/web/src/app/place-lookup/route.ts`, tests beside each
- Modify: `.env.example`

**Interfaces:**

- Consumes: `resolvePlace` (Task 1).
- Produces: `lookupPlace(placeId: string, fetcher = fetch): Promise<PlaceResult | { error: string }>`; `GET /place-lookup?id=<placeId>` returning `PlaceResult` JSON, rate-limited like other public endpoints, 503 when `GOOGLE_MAPS_SERVER_KEY` is unset.

- [ ] **Step 1: Failing tests:** a mocked Google response gives a `PlaceResult`; a missing key gives `{error:'unavailable'}`; a bad id is refused before any request; the endpoint returns 429 past the limit.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `lookupPlace` against Places API (New) `places/{id}` with a field mask limited to the five fields used (keeps the billing tier lowest); the route validates the id shape then calls it. Add `GOOGLE_MAPS_SERVER_KEY=` and `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=` to `.env.example` with a note on restricting each key.
- [ ] **Step 4: Run, expect PASS.**

### Task 3: Shared search box and CSP

**Files:**

- Create: `apps/web/src/components/PlaceSearch.tsx`, test
- Modify: `apps/web/src/lib/security-headers.ts` (+ test)

**Interfaces:**

- Produces: `<PlaceSearch value={placeId|null} onPick={(r: PlaceResult) => void} locale error? />`. Restricts suggestions to Lebanon (`includedRegionCodes: ['lb']`), loads Google's script only once the box is focused, shows "Search is unavailable, enter it by hand" when the browser key is missing.

- [ ] **Step 1: Failing test:** CSP `script-src`, `connect-src` and `img-src` include Google's origins only when the browser key is set (same rule as Turnstile); component test: picking a suggestion calls `/place-lookup?id=…` and `onPick` with the result; unavailable state when no key.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the component with the Places Autocomplete (New) web component/JS, and the CSP additions.
- [ ] **Step 4: Run, expect PASS.**

### Task 4: Store the Google place id (migration and fields)

**Files:**

- Modify: `collections/Businesses.ts`, `collections/Brands.ts` (if they carry their own location; else skip), `payload-types.ts` (hand-patch as done before)
- Create: `migrations/20261214_*_google_place_id.ts` (idempotent: `ADD COLUMN IF NOT EXISTS`), register in `migrations/index.ts` BEFORE any later-dated migration; test in `migrations-sql/`.

- [ ] **Step 1: Failing migration test** (column added, `IF NOT EXISTS`, down uses `IF EXISTS`).
- [ ] **Step 2: Run, expect FAIL; Step 3: implement `googlePlaceId` (text, indexed, optional) and the migration; Step 4: run, expect PASS.**
- [ ] **Step 5:** Tell the user the migration must be applied on staging (`pnpm payload migrate`); do not apply it ourselves.

### Task 5: Admin listing

**Files:**

- Modify: `components/admin/MapsLinkField.tsx` (use `PlaceSearch`), `hooks/fillLocationFromMapUrl.ts`, `collections/Businesses.ts`

- [ ] **Step 1: Failing tests:** a write carrying `googlePlaceId` that differs from the saved one is re-looked-up on the server and fills `mapUrl`, `location`, `address`, `governorate`, `city`; a forged `location` is overwritten; a doc with a `submission` keeps governorate/city; a failed lookup leaves everything as it was and the save is not blocked.
- [ ] **Step 2: Run, expect FAIL; Step 3: implement** (server-side re-read inside the hook, injectable fetcher for tests; the pasted-link path stays as the manual fallback); **Step 4: PASS.**

### Task 6: Partner listing edit and branches

**Files:**

- Modify: `components/partner/ListingDetailsForm.tsx` (~l.496), `components/partner/BranchForm.tsx` (~l.199–267), `lib/partner-listing-edit.ts`, `lib/partner-listing-details.ts`, `lib/partner-branch-form.ts`, `lib/branches.ts`, `app/partner-data/branches/route.ts`

- [ ] **Step 1: Failing tests:** branch creation with a `googlePlaceId` stores server-resolved governorate/city/point; city stays null when unmapped; a listing edit never changes governorate/city of a magazine-origin listing; a forged point is ignored.
- [ ] **Step 2: Run, expect FAIL; Step 3: implement** (search box replaces the link box and, in branches, the two dropdowns; dropdowns remain as the manual fallback when search is unavailable); **Step 4: PASS.**

### Task 7: Brands and the website listing form

**Files:**

- Modify: `packages/core/src/brand.ts`, `lib/brands.ts`, `components/places/WebsiteListingForm.tsx` (~l.577–625), `components/places/website-model.ts`, and the website variant of the submission request.
- Verify first: `WebsiteListingForm` is the non-magazine variant (its header says the data picks the server schema); if it shares a code path with the magazine form, stop and ask before touching it.

- [ ] **Step 1: Failing tests:** brand requires a place id, `mapUrl` or `location`; website form posts the resolved place and the server fills region/city; magazine submissions are byte-identical before and after (snapshot of `place-submission` tests unchanged).
- [ ] **Step 2: Run, expect FAIL; Step 3: implement; Step 4: PASS.**

### Task 8: Whole-change verification

- [ ] `npx tsc --noEmit -p .` in `apps/web`; full `npx vitest run` (expected: only the known `palette.test.ts` failure); confirm `git diff --stat` touches no magazine file listed in Global Constraints.
- [ ] Hand the user a manual checklist: set the two keys in Netlify, apply the migration on staging, search a Jounieh place and a village outside our list in each of the four forms.
