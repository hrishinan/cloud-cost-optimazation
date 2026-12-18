// User-facing wording that must stay identical everywhere it appears.

// Decision D-UI-4: this is the only read-only wording allowed in the UI until permission
// verification exists. The app only issues read-only API calls; it does not check what the
// supplied credentials are allowed to do.
export const READ_ONLY_WORDING = "Read-only API calls · credential permissions not verified";

// Short form for the header badge, where the full sentence does not fit. Same meaning: the full
// sentence stays in the badge's title and aria-label.
export const READ_ONLY_SHORT = "Read-only calls · permissions unverified";
