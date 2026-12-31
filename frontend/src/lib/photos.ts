/** Photo rules shared by the pickers. The server re-checks all of them; these only save a round trip. */
export const MAX_PHOTOS = 5
export const MAX_BYTES = 5 * 1024 * 1024
export const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']
/** Proof photos on a vote or a comment (the report itself needs 1 to MAX_PHOTOS). */
export const MAX_PROOF_PHOTOS = 3
export const MAX_COMMENT_LENGTH = 1000
