/** Most tags on one rating. Lives here, not in rating.ts, so the tags message can name it. */
export const MAX_RATING_TAGS = 5;

/**
 * The messages of the shared schemas are stable keys, not sentences, so each
 * client can say them in its own language: the key is the `message` of a zod
 * issue, and the apps look it up in their `validation` namespace. The English
 * text lives here, for the API (which keeps answering in English) and for any
 * consumer without translations.
 */
export const VALIDATION = {
  nameRequired: 'validation.name.required',
  nameTooLong: 'validation.name.tooLong',
  plateRequired: 'validation.plate.required',
  plateTooLong: 'validation.plate.tooLong',
  truckTypeRequired: 'validation.truckType.required',
  vehicleTypeRequired: 'validation.vehicleType.required',
  problemTypeRequired: 'validation.problemType.required',
  reasonRequired: 'validation.reason.required',
  reasonTooLong: 'validation.reason.tooLong',
  resolutionNoteRequired: 'validation.resolutionNote.required',
  resolutionNoteTooLong: 'validation.resolutionNote.tooLong',
  fareWhole: 'validation.fare.whole',
  fareRequired: 'validation.fare.required',
  cashConfirm: 'validation.cash.confirm',
  disputeNoteRequired: 'validation.disputeNote.required',
  noteTooLong: 'validation.note.tooLong',
  phoneInvalid: 'validation.phone.invalid',
  locationNotInTunisia: 'validation.location.notInTunisia',
  placeNotInTunisia: 'validation.place.notInTunisia',
  addressRequired: 'validation.address.required',
  addressTooLong: 'validation.address.tooLong',
  ratingPick: 'validation.rating.pick',
  tagsMax: 'validation.tags.max',
  tagsDuplicate: 'validation.tags.duplicate',
  tagsRequired: 'validation.tags.required',
  commentTooLong: 'validation.comment.tooLong',
  categoryRequired: 'validation.category.required',
  reportNoteRequired: 'validation.reportNote.required',
} as const;

export type ValidationKey = (typeof VALIDATION)[keyof typeof VALIDATION];

/** The English text of each key; `{name}` marks a value from {@link validationParams}. */
export const VALIDATION_MESSAGES_EN: Record<ValidationKey, string> = {
  [VALIDATION.nameRequired]: 'Enter your name',
  [VALIDATION.nameTooLong]: 'Name is too long',
  [VALIDATION.plateRequired]: 'Enter your plate number',
  [VALIDATION.plateTooLong]: 'Plate number is too long',
  [VALIDATION.truckTypeRequired]: 'Choose your truck type',
  [VALIDATION.vehicleTypeRequired]: 'Choose your vehicle type',
  [VALIDATION.problemTypeRequired]: 'Choose the problem',
  [VALIDATION.reasonRequired]: 'Give a reason',
  [VALIDATION.reasonTooLong]: 'Reason is too long',
  [VALIDATION.resolutionNoteRequired]: 'Write a note',
  [VALIDATION.resolutionNoteTooLong]: 'Note is too long',
  [VALIDATION.fareWhole]: 'Enter a whole number of dinars',
  [VALIDATION.fareRequired]: 'Enter a fare',
  [VALIDATION.cashConfirm]: 'Confirm you received the cash',
  [VALIDATION.disputeNoteRequired]: 'Tell us what went wrong',
  [VALIDATION.noteTooLong]: 'Note is too long',
  [VALIDATION.phoneInvalid]: 'Enter a Tunisian number: +216 followed by 8 digits',
  [VALIDATION.locationNotInTunisia]: 'Location must be in Tunisia',
  [VALIDATION.placeNotInTunisia]: 'Choose a place in Tunisia',
  [VALIDATION.addressRequired]: 'Enter an address',
  [VALIDATION.addressTooLong]: 'Address is too long',
  [VALIDATION.ratingPick]: 'Pick a rating',
  [VALIDATION.tagsMax]: 'Pick at most {max} tags',
  [VALIDATION.tagsDuplicate]: 'Each tag can only be used once',
  [VALIDATION.tagsRequired]: 'Tell us what went wrong: pick at least one tag',
  [VALIDATION.commentTooLong]: 'Comment is too long',
  [VALIDATION.categoryRequired]: 'Choose a category',
  [VALIDATION.reportNoteRequired]: 'Tell us what happened',
};

/** The values behind the `{name}` placeholders of a message. */
export function validationParams(key: ValidationKey): Record<string, number> {
  return key === VALIDATION.tagsMax ? { max: MAX_RATING_TAGS } : {};
}

/** Whether a zod issue message is one of the shared keys. */
export function isValidationKey(message: string): message is ValidationKey {
  return Object.hasOwn(VALIDATION_MESSAGES_EN, message);
}

/** The English sentence of an issue message; a text that is not a shared key comes back as is. */
export function englishValidationMessage(message: string): string {
  if (!isValidationKey(message)) return message;
  const params = validationParams(message);
  return VALIDATION_MESSAGES_EN[message].replace(/\{(\w+)\}/g, (_m, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
