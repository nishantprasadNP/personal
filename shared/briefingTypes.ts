import type { NewsBrief, NoteStatus, StoriesRecord } from "./studyTypes.ts";

export type SyncStatus =
  | "READY" | "PENDING" | "INCOMPLETE" | "ALREADY_IMPORTED" | "DUPLICATE_CONFLICT" | "AUTHENTICATION_FAILED" | "ACCESS_DENIED" | "INVALID_SOURCE"
  | "INVALID_SCHEMA" | "SECURITY_BLOCKED" | "RATE_LIMITED" | "STORAGE_ERROR" | "NETWORK_ERROR" | "PROCESSING_ERROR";

export interface Briefing {
  date: string; source: "Vision IAS"; sourcePublicationDate: string | null; briefing: string; sourceUrls: string[];
  generationMode: "original" | "independent" | "unknown"; importedAt: string; lastCheckedAt: string; sourceChanged: boolean;
  talk: { status: NoteStatus; brief: NewsBrief | null };
}
export interface BriefingState {
  day: string;
  /** The newest saved briefing. It may be older than today: compare `date` with `day`. */
  latest: Briefing | null;
  dates: string[];
  /** What happened to the separate stories of the newest briefing. */
  stories: StoriesRecord | null;
  sync: { status: SyncStatus; reason: string | null; checkedAt: string | null; lastSuccessAt: string | null };
}

/** Plain words for the owner. Google's own error text is never shown. */
export const SYNC_TEXT: Record<SyncStatus, string> = {
  READY: "Today’s briefing was imported.",
  PENDING: "Today’s row is not in the sheet yet.",
  INCOMPLETE: "Today’s row is in the sheet, but the briefing or its source links are missing.",
  ALREADY_IMPORTED: "Today’s briefing is already saved.",
  DUPLICATE_CONFLICT: "The sheet has more than one row for today, so none was imported. Keep one row for the date.",
  AUTHENTICATION_FAILED: "Google sign-in did not work. Check the service account settings.",
  ACCESS_DENIED: "Google refused access to the sheet. Check that the Sheets API is on and the sheet is shared with the service account as Viewer.",
  INVALID_SOURCE: "A source link is not an approved Vision IAS current affairs link, so the row was not imported.",
  INVALID_SCHEMA: "The sheet is not laid out as expected, so nothing was imported.",
  SECURITY_BLOCKED: "Security warning: the import was stopped because something in the sheet was not allowed. Nothing in it was followed.",
  RATE_LIMITED: "Google’s request limit was reached. The next planned check will try again.",
  STORAGE_ERROR: "The briefing could not be saved. Earlier briefings are unchanged.",
  NETWORK_ERROR: "Google did not answer in time. The next planned check will try again.",
  PROCESSING_ERROR: "The check stopped unexpectedly. Earlier briefings are unchanged.",
};
export const REASON_TEXT: Record<string, string> = {
  "missing-credentials": "The Google service account has not been added yet.",
  "api-disabled": "The Google Sheets API is not switched on in the Google Cloud project.",
  "date-not-text": "Today’s date is stored as a date value. Column A must be plain text such as 2026-12-30.",
  "source-changed": "The row in the sheet has changed since it was imported. The saved version was kept.",
  "headers": "The column headings are not the expected three.",
  "identity": "The spreadsheet or tab is not the approved one.",
  "extra-tab": "There is an unexpected extra tab.",
  "formula": "A cell holds a formula instead of plain text.",
  "active-content": "The text holds active web code.",
  "hidden-text": "The text holds hidden control characters.",
  "instruction": "The text tries to give the website instructions.",
  "redirect": "Google’s address tried to redirect somewhere else.",
  "too-long": "The text is longer than a sheet cell can hold.",
};
