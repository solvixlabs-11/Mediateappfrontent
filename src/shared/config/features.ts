/**
 * Visit photo evidence.
 *
 * The visit forms can capture a photo, but the backend has nowhere to keep it: `dcr_visits` has no file column and
 * the `files` table has no link to a visit (see project-docs/VISIT_PHOTO_IMPLEMENTATION_REPORT.md). Until a
 * backend change is approved the photo card stays hidden so the app never promises "Call Evidence" that is not saved.
 * Switch to `true` only together with the backend change that persists and returns the photo.
 */
export const VISIT_PHOTO_EVIDENCE_ENABLED = false;

/**
 * Uploading the visit photo to the backend. There is no endpoint that attaches a file to a visit yet (needs the
 * schema change proposed in project-docs/VISIT_PHOTO_DB_MIGRATION_PROPOSAL.md), so this must stay `false`:
 * while it is false the photo card tells the user plainly that the photo is a preview only and is NOT sent.
 */
export const VISIT_PHOTO_UPLOAD_ENABLED = false;

