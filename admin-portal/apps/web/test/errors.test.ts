/** A sign-in method that Firebase has switched off says so, instead of the generic message. */
import { describe, expect, it } from 'vitest';
import { authErrorMessage } from '../src/auth/errors';

describe('authErrorMessage', () => {
  it('names a sign-in method that is not turned on', () => {
    expect(authErrorMessage({ code: 'auth/operation-not-allowed' })).toBe(
      'This sign-in method is not turned on for the site yet.',
    );
  });

  it('keeps the generic message for an unknown error', () => {
    expect(authErrorMessage({ code: 'auth/internal-error' })).toBe(
      'Something went wrong. Try again.',
    );
  });
});
