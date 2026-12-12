export interface AccountInfo {
  id: number;
  login: string;
  type?: string | null;
  /** GitHub's, absent when the event did not carry it or the document predates it */
  avatar_url?: string;
}
