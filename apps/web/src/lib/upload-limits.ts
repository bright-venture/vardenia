/**
 * The largest file the site accepts in one request from a browser. Netlify
 * refuses request bodies over about 6 MB, so this leaves room for the form
 * around the file. Client-safe: no imports. Receipts (lib/receipts) and the
 * partner menu upload share it.
 */
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024
