/**
 * A reviewer who submitted a review on a pull request at some point. Being
 * listed here is what tells a first review apart from one asked again, since a
 * review request replaces the state they had reached.
 */
export interface ReviewerReview {
  id: number;
  login: string;
  /** GitHub's: `Bot`, `User`; absent on entries written before it was stored */
  type?: string | null;
  /**
   * When they first submitted a review of any kind: what counts and dates a
   * review in the stats. Absent on entries written before it was stored.
   */
  firstSubmittedAt?: Date;
  /**
   * When they last decided — approved, requested changes, or had it dismissed.
   * Absent while their latest review is only a comment, so they are reviewing
   * rather than done.
   */
  endedAt?: Date;
  /**
   * When they last submitted a review of any kind, a comment included. A
   * dismissal does not move it: the review keeps the date it was submitted.
   */
  submittedAt?: Date;
}
