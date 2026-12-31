import { createElement, type ReactNode } from 'react';
import { Platform } from 'react-native';

/** Where a long email may wrap without breaking a word: before its "@" and dots. */
const BREAK_BEFORE = /(?=[@.])/;

/**
 * The email, able to wrap before its "@" and dots instead of inside a word. On
 * web that is a `<wbr>`, which adds nothing to what is copied; Android and iOS
 * get a zero-width space (the text cannot be selected there).
 */
export function breakableEmail(email: string): ReactNode {
  const parts = email.split(BREAK_BEFORE);
  if (Platform.OS !== 'web') return parts.join('\u200B');
  return parts.flatMap((part, i) => (i ? [createElement('wbr', { key: i }), part] : [part]));
}

/** The stretches of the email that a line cannot break; a line also breaks after a hyphen. */
export const unbreakableParts = (email: string) =>
  email.split(BREAK_BEFORE).flatMap((part) => part.split(/(?<=-)/));
