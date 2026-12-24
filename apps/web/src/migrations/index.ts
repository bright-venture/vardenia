import * as migration_20260813_123246_baseline from './20260813_123246_baseline'
import * as migration_20260813_165319_qr_category from './20260813_165319_qr_category'
import * as migration_20260818_122702_drop_pages from './20260818_122702_drop_pages'
import * as migration_20260818_170746_business_accounts from './20260818_170746_business_accounts'
import * as migration_20260818_181551_bookings from './20260818_181551_bookings'
import * as migration_20260818_181600_booking_capacity_trigger from './20260818_181600_booking_capacity_trigger'
import * as migration_20260819_090000_drop_contact_fields from './20260819_090000_drop_contact_fields'
import * as migration_20260819_090728_customer_verification from './20260819_090728_customer_verification'
import * as migration_20260819_171121_error_events from './20260819_171121_error_events'
import * as migration_20260820_152907_booking_locale from './20260820_152907_booking_locale'
import * as migration_20260820_171943_customer_deleted_at from './20260820_171943_customer_deleted_at'
import * as migration_20260821_130500_filter_indexes from './20260821_130500_filter_indexes'
import * as migration_20260824_075820_reviews from './20260824_075820_reviews'
import * as migration_20260824_122311_google_rating from './20260824_122311_google_rating'
import * as migration_20260826_092448_home_qr_target from './20260826_092448_home_qr_target'
import * as migration_20260826_123026_rate_limits from './20260826_123026_rate_limits'
import * as migration_20260826_140000_row_level_security from './20260826_140000_row_level_security'
import * as migration_20260827_103453_import_batch from './20260827_103453_import_batch'
import * as migration_20260902_080847_closures_and_decline_reason from './20260902_080847_closures_and_decline_reason'
import * as migration_20260908_070400_saved_listings from './20260908_070400_saved_listings'
import * as migration_20260911_090000_locale_expansion from './20260911_090000_locale_expansion'
import * as migration_20260915_120830_room_types_booking from './20260915_120830_room_types_booking'
import * as migration_20260916_055455_menu_field from './20260916_055455_menu_field'
import * as migration_20260916_060545_room_type_price from './20260916_060545_room_type_price'
import * as migration_20260916_063628_cancellation_policy from './20260916_063628_cancellation_policy'
import * as migration_20260916_071817_reviews_collection from './20260916_071817_reviews_collection'
import * as migration_20260922_081510_drop_google_rating from './20260922_081510_drop_google_rating'
import * as migration_20260922_105515_add_gyms_malls_subcategories from './20260922_105515_add_gyms_malls_subcategories'
import * as migration_20260922_105600_move_gyms_malls from './20260922_105600_move_gyms_malls'
import * as migration_20260922_110157_two_tiers from './20260922_110157_two_tiers'
import * as migration_20260923_070208_booking_locales from './20260923_070208_booking_locales'
import * as migration_20260924_090000_tiers_and_featured from './20260924_090000_tiers_and_featured'
import * as migration_20260924_100629_booking_fee_statements from './20260924_100629_booking_fee_statements'
import * as migration_20260928_090000_restore_row_level_security from './20260928_090000_restore_row_level_security'
import * as migration_20260929_074613_payment_methods from './20260929_074613_payment_methods'
import * as migration_20260929_082335_booking_answered_at from './20260929_082335_booking_answered_at'
import * as migration_20261005_090000_october_taxonomy from './20261005_090000_october_taxonomy'
import * as migration_20261013_075115_payload_3_90 from './20261013_075115_payload_3_90'
import * as migration_20261013_120000_customer_booking_limit from './20261013_120000_customer_booking_limit'
import * as migration_20261013_121000_one_review_and_statement from './20261013_121000_one_review_and_statement'
import * as migration_20261016_100000_booking_request_id from './20261016_100000_booking_request_id'
import * as migration_20261019_100000_qr_tshirt_placement from './20261019_100000_qr_tshirt_placement'
import * as migration_20261022_100000_media_alt_optional from './20261022_100000_media_alt_optional'
import * as migration_20261026_100000_booking_attendance from './20261026_100000_booking_attendance'
import * as migration_20261027_100000_magazine_regions from './20261027_100000_magazine_regions'
import * as migration_20261028_100000_commissions from './20261028_100000_commissions'
import * as migration_20261029_071140_receipts from './20261029_071140_receipts'
import * as migration_20261029_074210_receipts_object_key from './20261029_074210_receipts_object_key'
import * as migration_20261105_072426_receipt_amount_first from './20261105_072426_receipt_amount_first'
import * as migration_20261105_085430_receipt_reading from './20261105_085430_receipt_reading'
import * as migration_20261105_112151_tiers_bronze_silver_gold from './20261105_112151_tiers_bronze_silver_gold'
import * as migration_20261105_120536_tier_settings from './20261105_120536_tier_settings'
import * as migration_20261105_123458_combined_settings from './20261105_123458_combined_settings'
import * as migration_20261105_140000_drop_featured_column from './20261105_140000_drop_featured_column'
import * as migration_20261106_071004_magazine_pdfs from './20261106_071004_magazine_pdfs'
import * as migration_20261106_131048_receipt_number from './20261106_131048_receipt_number'
import * as migration_20261106_165517_signups_pause from './20261106_165517_signups_pause'
import * as migration_20261109_072535_hidden_pages from './20261109_072535_hidden_pages'
import * as migration_20261110_090000_drop_old_settings_tables from './20261110_090000_drop_old_settings_tables'
import * as migration_20261111_120000_hidden_pages_more from './20261111_120000_hidden_pages_more'
import * as migration_20261111_160000_hidden_pages_sign_in from './20261111_160000_hidden_pages_sign_in'
import * as migration_20261111_170000_hidden_pages_legal_links from './20261111_170000_hidden_pages_legal_links'
import * as migration_20261117_100312_drop_business_versions from './20261117_100312_drop_business_versions'
import * as migration_20261117_115415_room_types from './20261117_115415_room_types'
import * as migration_20261117_132014_room_availability from './20261117_132014_room_availability'
import * as migration_20261118_075104_event_staff from './20261118_075104_event_staff'
import * as migration_20261118_083233_areas from './20261118_083233_areas'
import * as migration_20261118_084619_booking_children from './20261118_084619_booking_children'
import * as migration_20261118_094623_guest_questions from './20261118_094623_guest_questions'
import * as migration_20261119_090456_magazine_places from './20261119_090456_magazine_places'
import * as migration_20261119_131549_business_submissions from './20261119_131549_business_submissions'
import * as migration_20261120_131807_remove_place_requests_add_expired from './20261120_131807_remove_place_requests_add_expired'
import * as migration_20261121_120000_customer_booking_limits_two from './20261121_120000_customer_booking_limits_two'
import * as migration_20261121_134843_core_backend from './20261121_134843_core_backend'
import * as migration_20261124_100000_districts from './20261124_100000_districts'
import * as migration_20261124_120000_magazine_places_form from './20261124_120000_magazine_places_form'
import * as migration_20261124_180000_two_stage_payment from './20261124_180000_two_stage_payment'
import * as migration_20261125_100000_business_pages_merged from './20261125_100000_business_pages_merged'
import * as migration_20261126_100000_district_to_city from './20261126_100000_district_to_city'
import * as migration_20261126_100000_sample_listings from './20261126_100000_sample_listings'
import * as migration_20261126_120000_page_layouts from './20261126_120000_page_layouts'
import * as migration_20261127_100000_template_no_listings from './20261127_100000_template_no_listings'
import * as migration_20261127_110000_issue_coverage_and_range_city from './20261127_110000_issue_coverage_and_range_city'
import * as migration_20261127_120000_drop_page_template from './20261127_120000_drop_page_template'
import * as migration_20261128_100000_pay_vardenia_method from './20261128_100000_pay_vardenia_method'
import * as migration_20261130_100000_qr_also_printed_in from './20261130_100000_qr_also_printed_in'
import * as migration_20261201_091143_magazine_places from './20261201_091143_magazine_places'
import * as migration_20261201_100000_locales_parent_id_indexes from './20261201_100000_locales_parent_id_indexes'
import * as migration_20261201_120000_magazine_places_write_description from './20261201_120000_magazine_places_write_description'
import * as migration_20261201_140000_downpayment_deadline_hours from './20261201_140000_downpayment_deadline_hours'
import * as migration_20261202_100000_downpayment_reminder_minutes from './20261202_100000_downpayment_reminder_minutes'
import * as migration_20261202_140000_services_other_sections from './20261202_140000_services_other_sections'
import * as migration_20261202_160000_place_session_before_listing from './20261202_160000_place_session_before_listing'
import * as migration_20261202_180000_remove_whish_number from './20261202_180000_remove_whish_number'
import * as migration_20261202_200000_places_changed_step from './20261202_200000_places_changed_step'
import * as migration_20261204_100000_photos_later from './20261204_100000_photos_later'
import * as migration_20261207_100000_website_listing from './20261207_100000_website_listing'
import * as migration_20261208_100000_website_payment_hours from './20261208_100000_website_payment_hours'
import * as migration_20261208_100000_remove_auto_confirm from './20261208_100000_remove_auto_confirm'
import * as migration_20261209_100000_visit_confirmation from './20261209_100000_visit_confirmation'
import * as migration_20261210_100000_staff_request_cancelled from './20261210_100000_staff_request_cancelled'
import * as migration_20261210_110000_stay_seasons_cleaning from './20261210_110000_stay_seasons_cleaning'
import * as migration_20261210_110000_room_blocks from './20261210_110000_room_blocks'
import * as migration_20261210_120000_pending_reminder from './20261210_120000_pending_reminder'
import * as migration_20261210_125000_stay_package_rules from './20261210_125000_stay_package_rules'
import * as migration_20261210_130000_booking_area_id from './20261210_130000_booking_area_id'
import * as migration_20261211_120000_brands_and_branches from './20261211_120000_brands_and_branches'
import * as migration_20261211_150000_magazine_places_branches from './20261211_150000_magazine_places_branches'
import * as migration_20261211_160000_paid_with from './20261211_160000_paid_with'
import * as migration_20261214_100000_event_staff_types from './20261214_100000_event_staff_types'
import * as migration_20261214_120000_stay_weekend_nights from './20261214_120000_stay_weekend_nights'
import * as migration_20261214_120000_google_place_id from './20261214_120000_google_place_id'
import * as migration_20261214_125000_place_payment_receipts_storage from './20261214_125000_place_payment_receipts_storage'
import * as migration_20261214_130000_wedding_requests from './20261214_130000_wedding_requests'
import * as migration_20261211_140000_place_payment_receipts from './20261211_140000_place_payment_receipts'
import * as migration_20261205_100000_restaurant_booking from './20261205_100000_restaurant_booking'

import * as migration_20261214_120000_combined_staff_request from './20261214_120000_combined_staff_request'
import * as migration_20261215_100000_function_search_path from './20261215_100000_function_search_path'
import * as migration_20261215_110000_drop_old_room_labels from './20261215_110000_drop_old_room_labels'
import * as migration_20261215_120000_drop_article_versions from './20261215_120000_drop_article_versions'
import * as migration_20261215_100000_guest_prices_amenities from './20261215_100000_guest_prices_amenities'
import * as migration_20261215_140000_festival_ticket_types from './20261215_140000_festival_ticket_types'
import * as migration_20261216_100000_activity_types_offers from './20261216_100000_activity_types_offers'
import * as migration_20261216_120000_media_from_form from './20261216_120000_media_from_form'
import * as migration_20261216_130000_row_level_security_new_tables from './20261216_130000_row_level_security_new_tables'
import * as migration_20261218_100000_nightlife_booking from './20261218_100000_nightlife_booking'
import * as migration_20261218_120000_problem_reason from './20261218_120000_problem_reason'
import * as migration_20261218_140000_website_location from './20261218_140000_website_location'
import * as migration_20261222_100000_drop_visit_min_age from './20261222_100000_drop_visit_min_age'
import * as migration_20261222_110000_drop_price_range from './20261222_110000_drop_price_range'
import * as migration_20261222_120000_drop_cancellation_policy from './20261222_120000_drop_cancellation_policy'
import * as migration_20261222_130000_drop_seasonality from './20261222_130000_drop_seasonality'
import * as migration_20261222_140000_drop_business_tags from './20261222_140000_drop_business_tags'
import * as migration_20261222_150000_drop_sales_owner from './20261222_150000_drop_sales_owner'
import * as migration_20261222_160000_last_booking_and_closing_times from './20261222_160000_last_booking_and_closing_times'
import * as migration_20261222_170000_nightlife_smoking_section from './20261222_170000_nightlife_smoking_section'
import * as migration_20261222_160000_brand_kind from './20261222_160000_brand_kind'
import * as migration_20261218_130000_package_table_types from './20261218_130000_package_table_types'
import * as migration_20261222_180000_bill_change_reason from './20261222_180000_bill_change_reason'

export const migrations = [
  {
    up: migration_20260813_123246_baseline.up,
    down: migration_20260813_123246_baseline.down,
    name: '20260813_123246_baseline',
  },
  {
    up: migration_20260813_165319_qr_category.up,
    down: migration_20260813_165319_qr_category.down,
    name: '20260813_165319_qr_category',
  },
  {
    up: migration_20260818_122702_drop_pages.up,
    down: migration_20260818_122702_drop_pages.down,
    name: '20260818_122702_drop_pages',
  },
  {
    up: migration_20260818_170746_business_accounts.up,
    down: migration_20260818_170746_business_accounts.down,
    name: '20260818_170746_business_accounts',
  },
  {
    up: migration_20260818_181551_bookings.up,
    down: migration_20260818_181551_bookings.down,
    name: '20260818_181551_bookings',
  },
  {
    up: migration_20260818_181600_booking_capacity_trigger.up,
    down: migration_20260818_181600_booking_capacity_trigger.down,
    name: '20260818_181600_booking_capacity_trigger',
  },
  {
    up: migration_20260819_090000_drop_contact_fields.up,
    down: migration_20260819_090000_drop_contact_fields.down,
    name: '20260819_090000_drop_contact_fields',
  },
  {
    up: migration_20260819_090728_customer_verification.up,
    down: migration_20260819_090728_customer_verification.down,
    name: '20260819_090728_customer_verification',
  },
  {
    up: migration_20260819_171121_error_events.up,
    down: migration_20260819_171121_error_events.down,
    name: '20260819_171121_error_events',
  },
  {
    up: migration_20260820_152907_booking_locale.up,
    down: migration_20260820_152907_booking_locale.down,
    name: '20260820_152907_booking_locale',
  },
  {
    up: migration_20260820_171943_customer_deleted_at.up,
    down: migration_20260820_171943_customer_deleted_at.down,
    name: '20260820_171943_customer_deleted_at',
  },
  {
    up: migration_20260821_130500_filter_indexes.up,
    down: migration_20260821_130500_filter_indexes.down,
    name: '20260821_130500_filter_indexes',
  },
  {
    up: migration_20260824_075820_reviews.up,
    down: migration_20260824_075820_reviews.down,
    name: '20260824_075820_reviews',
  },
  {
    up: migration_20260824_122311_google_rating.up,
    down: migration_20260824_122311_google_rating.down,
    name: '20260824_122311_google_rating',
  },
  {
    up: migration_20260826_092448_home_qr_target.up,
    down: migration_20260826_092448_home_qr_target.down,
    name: '20260826_092448_home_qr_target',
  },
  {
    up: migration_20260826_123026_rate_limits.up,
    down: migration_20260826_123026_rate_limits.down,
    name: '20260826_123026_rate_limits',
  },
  {
    up: migration_20260826_140000_row_level_security.up,
    down: migration_20260826_140000_row_level_security.down,
    name: '20260826_140000_row_level_security',
  },
  {
    up: migration_20260827_103453_import_batch.up,
    down: migration_20260827_103453_import_batch.down,
    name: '20260827_103453_import_batch',
  },
  {
    up: migration_20260902_080847_closures_and_decline_reason.up,
    down: migration_20260902_080847_closures_and_decline_reason.down,
    name: '20260902_080847_closures_and_decline_reason',
  },
  {
    up: migration_20260908_070400_saved_listings.up,
    down: migration_20260908_070400_saved_listings.down,
    name: '20260908_070400_saved_listings',
  },
  {
    up: migration_20260911_090000_locale_expansion.up,
    down: migration_20260911_090000_locale_expansion.down,
    name: '20260911_090000_locale_expansion',
  },
  {
    up: migration_20260915_120830_room_types_booking.up,
    down: migration_20260915_120830_room_types_booking.down,
    name: '20260915_120830_room_types_booking',
  },
  {
    up: migration_20260916_055455_menu_field.up,
    down: migration_20260916_055455_menu_field.down,
    name: '20260916_055455_menu_field',
  },
  {
    up: migration_20260916_060545_room_type_price.up,
    down: migration_20260916_060545_room_type_price.down,
    name: '20260916_060545_room_type_price',
  },
  {
    up: migration_20260916_063628_cancellation_policy.up,
    down: migration_20260916_063628_cancellation_policy.down,
    name: '20260916_063628_cancellation_policy',
  },
  {
    up: migration_20260916_071817_reviews_collection.up,
    down: migration_20260916_071817_reviews_collection.down,
    name: '20260916_071817_reviews_collection',
  },
  {
    up: migration_20260922_081510_drop_google_rating.up,
    down: migration_20260922_081510_drop_google_rating.down,
    name: '20260922_081510_drop_google_rating',
  },
  {
    up: migration_20260922_105515_add_gyms_malls_subcategories.up,
    down: migration_20260922_105515_add_gyms_malls_subcategories.down,
    name: '20260922_105515_add_gyms_malls_subcategories',
  },
  {
    up: migration_20260922_105600_move_gyms_malls.up,
    down: migration_20260922_105600_move_gyms_malls.down,
    name: '20260922_105600_move_gyms_malls',
  },
  {
    up: migration_20260922_110157_two_tiers.up,
    down: migration_20260922_110157_two_tiers.down,
    name: '20260922_110157_two_tiers',
  },
  {
    up: migration_20260923_070208_booking_locales.up,
    down: migration_20260923_070208_booking_locales.down,
    name: '20260923_070208_booking_locales',
  },
  {
    up: migration_20260924_090000_tiers_and_featured.up,
    down: migration_20260924_090000_tiers_and_featured.down,
    name: '20260924_090000_tiers_and_featured',
  },
  {
    up: migration_20260924_100629_booking_fee_statements.up,
    down: migration_20260924_100629_booking_fee_statements.down,
    name: '20260924_100629_booking_fee_statements',
  },
  {
    up: migration_20260928_090000_restore_row_level_security.up,
    down: migration_20260928_090000_restore_row_level_security.down,
    name: '20260928_090000_restore_row_level_security',
  },
  {
    up: migration_20260929_074613_payment_methods.up,
    down: migration_20260929_074613_payment_methods.down,
    name: '20260929_074613_payment_methods',
  },
  {
    up: migration_20260929_082335_booking_answered_at.up,
    down: migration_20260929_082335_booking_answered_at.down,
    name: '20260929_082335_booking_answered_at',
  },
  {
    up: migration_20261005_090000_october_taxonomy.up,
    down: migration_20261005_090000_october_taxonomy.down,
    name: '20261005_090000_october_taxonomy',
  },
  {
    up: migration_20261013_075115_payload_3_90.up,
    down: migration_20261013_075115_payload_3_90.down,
    name: '20261013_075115_payload_3_90',
  },
  {
    up: migration_20261013_120000_customer_booking_limit.up,
    down: migration_20261013_120000_customer_booking_limit.down,
    name: '20261013_120000_customer_booking_limit',
  },
  {
    up: migration_20261013_121000_one_review_and_statement.up,
    down: migration_20261013_121000_one_review_and_statement.down,
    name: '20261013_121000_one_review_and_statement',
  },
  {
    up: migration_20261016_100000_booking_request_id.up,
    down: migration_20261016_100000_booking_request_id.down,
    name: '20261016_100000_booking_request_id',
  },
  {
    up: migration_20261019_100000_qr_tshirt_placement.up,
    down: migration_20261019_100000_qr_tshirt_placement.down,
    name: '20261019_100000_qr_tshirt_placement',
  },
  {
    up: migration_20261022_100000_media_alt_optional.up,
    down: migration_20261022_100000_media_alt_optional.down,
    name: '20261022_100000_media_alt_optional',
  },
  {
    up: migration_20261026_100000_booking_attendance.up,
    down: migration_20261026_100000_booking_attendance.down,
    name: '20261026_100000_booking_attendance',
  },
  {
    up: migration_20261027_100000_magazine_regions.up,
    down: migration_20261027_100000_magazine_regions.down,
    name: '20261027_100000_magazine_regions',
  },
  {
    up: migration_20261028_100000_commissions.up,
    down: migration_20261028_100000_commissions.down,
    name: '20261028_100000_commissions',
  },
  {
    up: migration_20261029_071140_receipts.up,
    down: migration_20261029_071140_receipts.down,
    name: '20261029_071140_receipts',
  },
  {
    up: migration_20261029_074210_receipts_object_key.up,
    down: migration_20261029_074210_receipts_object_key.down,
    name: '20261029_074210_receipts_object_key',
  },
  {
    up: migration_20261105_072426_receipt_amount_first.up,
    down: migration_20261105_072426_receipt_amount_first.down,
    name: '20261105_072426_receipt_amount_first',
  },
  {
    up: migration_20261105_085430_receipt_reading.up,
    down: migration_20261105_085430_receipt_reading.down,
    name: '20261105_085430_receipt_reading',
  },
  {
    up: migration_20261105_112151_tiers_bronze_silver_gold.up,
    down: migration_20261105_112151_tiers_bronze_silver_gold.down,
    name: '20261105_112151_tiers_bronze_silver_gold',
  },
  {
    up: migration_20261105_120536_tier_settings.up,
    down: migration_20261105_120536_tier_settings.down,
    name: '20261105_120536_tier_settings',
  },
  {
    up: migration_20261105_123458_combined_settings.up,
    down: migration_20261105_123458_combined_settings.down,
    name: '20261105_123458_combined_settings',
  },
  {
    up: migration_20261105_140000_drop_featured_column.up,
    down: migration_20261105_140000_drop_featured_column.down,
    name: '20261105_140000_drop_featured_column',
  },
  {
    up: migration_20261106_071004_magazine_pdfs.up,
    down: migration_20261106_071004_magazine_pdfs.down,
    name: '20261106_071004_magazine_pdfs',
  },
  {
    up: migration_20261106_131048_receipt_number.up,
    down: migration_20261106_131048_receipt_number.down,
    name: '20261106_131048_receipt_number',
  },
  {
    up: migration_20261106_165517_signups_pause.up,
    down: migration_20261106_165517_signups_pause.down,
    name: '20261106_165517_signups_pause',
  },
  {
    up: migration_20261109_072535_hidden_pages.up,
    down: migration_20261109_072535_hidden_pages.down,
    name: '20261109_072535_hidden_pages',
  },
  {
    up: migration_20261110_090000_drop_old_settings_tables.up,
    down: migration_20261110_090000_drop_old_settings_tables.down,
    name: '20261110_090000_drop_old_settings_tables',
  },
  {
    up: migration_20261111_120000_hidden_pages_more.up,
    down: migration_20261111_120000_hidden_pages_more.down,
    name: '20261111_120000_hidden_pages_more',
  },
  {
    up: migration_20261111_160000_hidden_pages_sign_in.up,
    down: migration_20261111_160000_hidden_pages_sign_in.down,
    name: '20261111_160000_hidden_pages_sign_in',
  },
  {
    up: migration_20261111_170000_hidden_pages_legal_links.up,
    down: migration_20261111_170000_hidden_pages_legal_links.down,
    name: '20261111_170000_hidden_pages_legal_links',
  },
  {
    up: migration_20261117_100312_drop_business_versions.up,
    down: migration_20261117_100312_drop_business_versions.down,
    name: '20261117_100312_drop_business_versions',
  },
  {
    up: migration_20261117_115415_room_types.up,
    down: migration_20261117_115415_room_types.down,
    name: '20261117_115415_room_types',
  },
  {
    up: migration_20261117_132014_room_availability.up,
    down: migration_20261117_132014_room_availability.down,
    name: '20261117_132014_room_availability',
  },
  {
    up: migration_20261118_075104_event_staff.up,
    down: migration_20261118_075104_event_staff.down,
    name: '20261118_075104_event_staff',
  },
  {
    up: migration_20261118_083233_areas.up,
    down: migration_20261118_083233_areas.down,
    name: '20261118_083233_areas',
  },
  {
    up: migration_20261118_084619_booking_children.up,
    down: migration_20261118_084619_booking_children.down,
    name: '20261118_084619_booking_children',
  },
  {
    up: migration_20261118_094623_guest_questions.up,
    down: migration_20261118_094623_guest_questions.down,
    name: '20261118_094623_guest_questions',
  },
  {
    up: migration_20261119_090456_magazine_places.up,
    down: migration_20261119_090456_magazine_places.down,
    name: '20261119_090456_magazine_places',
  },
  {
    up: migration_20261119_131549_business_submissions.up,
    down: migration_20261119_131549_business_submissions.down,
    name: '20261119_131549_business_submissions',
  },
  {
    up: migration_20261120_131807_remove_place_requests_add_expired.up,
    down: migration_20261120_131807_remove_place_requests_add_expired.down,
    name: '20261120_131807_remove_place_requests_add_expired',
  },
  {
    up: migration_20261121_120000_customer_booking_limits_two.up,
    down: migration_20261121_120000_customer_booking_limits_two.down,
    name: '20261121_120000_customer_booking_limits_two',
  },
  {
    up: migration_20261121_134843_core_backend.up,
    down: migration_20261121_134843_core_backend.down,
    name: '20261121_134843_core_backend',
  },
  {
    up: migration_20261124_100000_districts.up,
    down: migration_20261124_100000_districts.down,
    name: '20261124_100000_districts',
  },
  {
    up: migration_20261124_120000_magazine_places_form.up,
    down: migration_20261124_120000_magazine_places_form.down,
    name: '20261124_120000_magazine_places_form',
  },
  {
    up: migration_20261124_180000_two_stage_payment.up,
    down: migration_20261124_180000_two_stage_payment.down,
    name: '20261124_180000_two_stage_payment',
  },
  {
    up: migration_20261125_100000_business_pages_merged.up,
    down: migration_20261125_100000_business_pages_merged.down,
    name: '20261125_100000_business_pages_merged',
  },
  {
    up: migration_20261126_100000_district_to_city.up,
    down: migration_20261126_100000_district_to_city.down,
    name: '20261126_100000_district_to_city',
  },
  {
    up: migration_20261126_100000_sample_listings.up,
    down: migration_20261126_100000_sample_listings.down,
    name: '20261126_100000_sample_listings',
  },
  {
    up: migration_20261126_120000_page_layouts.up,
    down: migration_20261126_120000_page_layouts.down,
    name: '20261126_120000_page_layouts',
  },
  {
    up: migration_20261127_100000_template_no_listings.up,
    down: migration_20261127_100000_template_no_listings.down,
    name: '20261127_100000_template_no_listings',
  },
  {
    up: migration_20261127_110000_issue_coverage_and_range_city.up,
    down: migration_20261127_110000_issue_coverage_and_range_city.down,
    name: '20261127_110000_issue_coverage_and_range_city',
  },
  {
    up: migration_20261127_120000_drop_page_template.up,
    down: migration_20261127_120000_drop_page_template.down,
    name: '20261127_120000_drop_page_template',
  },
  {
    up: migration_20261128_100000_pay_vardenia_method.up,
    down: migration_20261128_100000_pay_vardenia_method.down,
    name: '20261128_100000_pay_vardenia_method',
  },
  {
    up: migration_20261130_100000_qr_also_printed_in.up,
    down: migration_20261130_100000_qr_also_printed_in.down,
    name: '20261130_100000_qr_also_printed_in',
  },
  {
    up: migration_20261201_091143_magazine_places.up,
    down: migration_20261201_091143_magazine_places.down,
    name: '20261201_091143_magazine_places',
  },
  {
    up: migration_20261201_100000_locales_parent_id_indexes.up,
    down: migration_20261201_100000_locales_parent_id_indexes.down,
    name: '20261201_100000_locales_parent_id_indexes',
  },
  {
    up: migration_20261201_120000_magazine_places_write_description.up,
    down: migration_20261201_120000_magazine_places_write_description.down,
    name: '20261201_120000_magazine_places_write_description',
  },
  {
    up: migration_20261201_140000_downpayment_deadline_hours.up,
    down: migration_20261201_140000_downpayment_deadline_hours.down,
    name: '20261201_140000_downpayment_deadline_hours',
  },
  {
    up: migration_20261202_100000_downpayment_reminder_minutes.up,
    down: migration_20261202_100000_downpayment_reminder_minutes.down,
    name: '20261202_100000_downpayment_reminder_minutes',
  },
  {
    up: migration_20261202_140000_services_other_sections.up,
    down: migration_20261202_140000_services_other_sections.down,
    name: '20261202_140000_services_other_sections',
  },
  {
    up: migration_20261202_160000_place_session_before_listing.up,
    down: migration_20261202_160000_place_session_before_listing.down,
    name: '20261202_160000_place_session_before_listing',
  },
  {
    up: migration_20261202_180000_remove_whish_number.up,
    down: migration_20261202_180000_remove_whish_number.down,
    name: '20261202_180000_remove_whish_number',
  },
  {
    up: migration_20261202_200000_places_changed_step.up,
    down: migration_20261202_200000_places_changed_step.down,
    name: '20261202_200000_places_changed_step',
  },
  {
    up: migration_20261204_100000_photos_later.up,
    down: migration_20261204_100000_photos_later.down,
    name: '20261204_100000_photos_later',
  },
  {
    up: migration_20261205_100000_restaurant_booking.up,
    down: migration_20261205_100000_restaurant_booking.down,
    name: '20261205_100000_restaurant_booking',
  },
  {
    up: migration_20261207_100000_website_listing.up,
    down: migration_20261207_100000_website_listing.down,
    name: '20261207_100000_website_listing',
  },
  {
    up: migration_20261208_100000_remove_auto_confirm.up,
    down: migration_20261208_100000_remove_auto_confirm.down,
    name: '20261208_100000_remove_auto_confirm',
  },
  {
    up: migration_20261208_100000_website_payment_hours.up,
    down: migration_20261208_100000_website_payment_hours.down,
    name: '20261208_100000_website_payment_hours',
  },
  {
    up: migration_20261209_100000_visit_confirmation.up,
    down: migration_20261209_100000_visit_confirmation.down,
    name: '20261209_100000_visit_confirmation',
  },
  {
    up: migration_20261210_100000_staff_request_cancelled.up,
    down: migration_20261210_100000_staff_request_cancelled.down,
    name: '20261210_100000_staff_request_cancelled',
  },
  {
    up: migration_20261210_110000_room_blocks.up,
    down: migration_20261210_110000_room_blocks.down,
    name: '20261210_110000_room_blocks',
  },
  {
    up: migration_20261210_120000_pending_reminder.up,
    down: migration_20261210_120000_pending_reminder.down,
    name: '20261210_120000_pending_reminder',
  },
  {
    up: migration_20261210_110000_stay_seasons_cleaning.up,
    down: migration_20261210_110000_stay_seasons_cleaning.down,
    name: '20261210_110000_stay_seasons_cleaning',
  },
  {
    up: migration_20261210_125000_stay_package_rules.up,
    down: migration_20261210_125000_stay_package_rules.down,
    name: '20261210_125000_stay_package_rules',
  },
  {
    up: migration_20261210_130000_booking_area_id.up,
    down: migration_20261210_130000_booking_area_id.down,
    name: '20261210_130000_booking_area_id',
  },
  {
    up: migration_20261211_120000_brands_and_branches.up,
    down: migration_20261211_120000_brands_and_branches.down,
    name: '20261211_120000_brands_and_branches',
  },
  {
    up: migration_20261211_140000_place_payment_receipts.up,
    down: migration_20261211_140000_place_payment_receipts.down,
    name: '20261211_140000_place_payment_receipts',
  },
  {
    up: migration_20261211_150000_magazine_places_branches.up,
    down: migration_20261211_150000_magazine_places_branches.down,
    name: '20261211_150000_magazine_places_branches',
  },
  {
    up: migration_20261211_160000_paid_with.up,
    down: migration_20261211_160000_paid_with.down,
    name: '20261211_160000_paid_with',
  },
  {
    up: migration_20261214_100000_event_staff_types.up,
    down: migration_20261214_100000_event_staff_types.down,
    name: '20261214_100000_event_staff_types',
  },
  {
    up: migration_20261214_120000_stay_weekend_nights.up,
    down: migration_20261214_120000_stay_weekend_nights.down,
    name: '20261214_120000_stay_weekend_nights',
  },
  {
    up: migration_20261214_120000_google_place_id.up,
    down: migration_20261214_120000_google_place_id.down,
    name: '20261214_120000_google_place_id',
  },
  {
    up: migration_20261214_125000_place_payment_receipts_storage.up,
    down: migration_20261214_125000_place_payment_receipts_storage.down,
    name: '20261214_125000_place_payment_receipts_storage',
  },
  {
    up: migration_20261214_130000_wedding_requests.up,
    down: migration_20261214_130000_wedding_requests.down,
    name: '20261214_130000_wedding_requests',
  },
  {
    // Ali's "hostesses, waiters or both" (frontend, 14 December 2026). Last,
    // because dev and staging receive it after the wedding migration.
    up: migration_20261214_120000_combined_staff_request.up,
    down: migration_20261214_120000_combined_staff_request.down,
    name: '20261214_120000_combined_staff_request',
  },
  {
    up: migration_20261215_100000_function_search_path.up,
    down: migration_20261215_100000_function_search_path.down,
    name: '20261215_100000_function_search_path',
  },
  {
    up: migration_20261215_110000_drop_old_room_labels.up,
    down: migration_20261215_110000_drop_old_room_labels.down,
    name: '20261215_110000_drop_old_room_labels',
  },
  {
    up: migration_20261215_120000_drop_article_versions.up,
    down: migration_20261215_120000_drop_article_versions.down,
    name: '20261215_120000_drop_article_versions',
  },
  {
    // Guest prices, kind-specific amenities and visit details (15 December 2026).
    up: migration_20261215_100000_guest_prices_amenities.up,
    down: migration_20261215_100000_guest_prices_amenities.down,
    name: '20261215_100000_guest_prices_amenities',
  },
  {
    // Several kinds of ticket per festival edition (15 December 2026).
    up: migration_20261215_140000_festival_ticket_types.up,
    down: migration_20261215_140000_festival_ticket_types.down,
    name: '20261215_140000_festival_ticket_types',
  },
  {
    // Kinds of activity and a price list for activities (16 December 2026).
    up: migration_20261216_100000_activity_types_offers.up,
    down: migration_20261216_100000_activity_types_offers.down,
    name: '20261216_100000_activity_types_offers',
  },
  {
    // Business-form photos hidden until a published listing uses them
    // (security audit, 16 December 2026).
    up: migration_20261216_120000_media_from_form.up,
    down: migration_20261216_120000_media_from_form.down,
    name: '20261216_120000_media_from_form',
  },
  {
    // Row level security on the 5 tables made without it (16 December 2026).
    up: migration_20261216_130000_row_level_security_new_tables.up,
    down: migration_20261216_130000_row_level_security_new_tables.down,
    name: '20261216_130000_row_level_security_new_tables',
  },
  {
    // Nightlife booking: table types, packages, extras, house rules, event
    // night kinds (18 December 2026).
    up: migration_20261218_100000_nightlife_booking.up,
    down: migration_20261218_100000_nightlife_booking.down,
    name: '20261218_100000_nightlife_booking',
  },
  {
    // Why a guest reported a problem, and the amount they give (18 December 2026).
    up: migration_20261218_120000_problem_reason.up,
    down: migration_20261218_120000_problem_reason.down,
    name: '20261218_120000_problem_reason',
  },
  {
    // Packages offered on chosen table types (18 December 2026).
    up: migration_20261218_130000_package_table_types.up,
    down: migration_20261218_130000_package_table_types.down,
    name: '20261218_130000_package_table_types',
  },
  {
    // The website's own region (nine governorates) and Google town, apart from
    // the magazine's region and city (18 December 2026).
    up: migration_20261218_140000_website_location.up,
    down: migration_20261218_140000_website_location.down,
    name: '20261218_140000_website_location',
  },
  {
    // The listing-wide minimum age is gone; price-list lines keep theirs (22 December 2026).
    up: migration_20261222_100000_drop_visit_min_age.up,
    down: migration_20261222_100000_drop_visit_min_age.down,
    name: '20261222_100000_drop_visit_min_age',
  },
  {
    // The listing price range ($ to $$$$) is gone (22 December 2026).
    up: migration_20261222_110000_drop_price_range.up,
    down: migration_20261222_110000_drop_price_range.down,
    name: '20261222_110000_drop_price_range',
  },
  {
    // The free-text cancellation policy is gone (22 December 2026).
    up: migration_20261222_120000_drop_cancellation_policy.up,
    down: migration_20261222_120000_drop_cancellation_policy.down,
    name: '20261222_120000_drop_cancellation_policy',
  },
  {
    // Seasonality (year round, summer, winter) is gone (22 December 2026).
    up: migration_20261222_130000_drop_seasonality.up,
    down: migration_20261222_130000_drop_seasonality.down,
    name: '20261222_130000_drop_seasonality',
  },
  {
    // The editorial tags are gone; any leftover tag rows are deleted (22 December 2026).
    up: migration_20261222_140000_drop_business_tags.up,
    down: migration_20261222_140000_drop_business_tags.down,
    name: '20261222_140000_drop_business_tags',
  },
  {
    // The sales owner is gone (22 December 2026).
    up: migration_20261222_150000_drop_sales_owner.up,
    down: migration_20261222_150000_drop_sales_owner.down,
    name: '20261222_150000_drop_sales_owner',
  },
  {
    // The last booking before closing, and when the kitchen and the bar close (22 December 2026).
    up: migration_20261222_160000_last_booking_and_closing_times.up,
    down: migration_20261222_160000_last_booking_and_closing_times.down,
    name: '20261222_160000_last_booking_and_closing_times',
  },
  {
    // Whether a nightlife venue has a smoking section (22 December 2026).
    up: migration_20261222_170000_nightlife_smoking_section.up,
    down: migration_20261222_170000_nightlife_smoking_section.down,
    name: '20261222_170000_nightlife_smoking_section',
  },
  {
    // A brand's kind, for the Brands list (22 December 2026).
    up: migration_20261222_160000_brand_kind.up,
    down: migration_20261222_160000_brand_kind.down,
    name: '20261222_160000_brand_kind',
  },
  {
    // Why a package's bill is not its booked price (22 December 2026).
    up: migration_20261222_180000_bill_change_reason.up,
    down: migration_20261222_180000_bill_change_reason.down,
    name: '20261222_180000_bill_change_reason',
  },
]
