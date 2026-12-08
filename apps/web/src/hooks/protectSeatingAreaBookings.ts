import type { CollectionBeforeValidateHook } from 'payload'

/**
 * Removing or shrinking a seating area under upcoming bookings (Task 8,
 * 20 November 2026; relaxed by restaurant booking, 4 December 2026, plan
 * Task 4).
 *
 * Until Task 4 this refused a save that removed an area an upcoming booking
 * held, or gave it fewer tables than those bookings held at one time (core
 * seatingAreaShrinkProblem), after taking the listing's booking lock: the
 * database trigger counted each area against its tables.
 *
 * A restaurant now has no capacity: the owner confirms or declines each
 * request, the trigger returns first for a restaurant (migration
 * 20261205_100000_restaurant_booking), and the number of tables is no longer
 * asked for. Removing or changing an area strands nobody: the booking keeps
 * the area it was made for. Only restaurants have areas (core
 * canHaveSeatingAreas), so the hook refuses nothing, takes no lock and reads
 * no bookings. It stays registered so the Task 8 rule has one documented
 * place, should areas ever be counted again.
 */
export const protectSeatingAreaBookings: CollectionBeforeValidateHook = async ({ data }) => data
