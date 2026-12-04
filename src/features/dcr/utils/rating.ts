/**
 * Facts derived from the 1-5 star rating of a visit. 0 means "not rated": nothing is invented for it.
 */
export function ratingRemark(rating: number, subject: string): string | undefined {
  return rating >= 1 ? `${subject} recorded with ${rating} star rating.` : undefined;
}

/** A follow-up is suggested only for a real low rating (1-2), never for an unrated visit. */
export function ratingNeedsFollowUp(rating: number): boolean {
  return rating >= 1 && rating < 3;
}
