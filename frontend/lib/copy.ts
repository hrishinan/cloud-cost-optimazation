// User-facing wording that must stay identical everywhere it appears.

// Decision D-UI-4: this is the only read-only wording allowed in the UI until permission
// verification exists. The app only issues read-only API calls; it does not check what the
// supplied credentials are allowed to do.
export const READ_ONLY_WORDING = "Read-only API calls · credential permissions not verified";
