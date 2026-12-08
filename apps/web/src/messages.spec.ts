import { describe, expect, it } from 'vitest';
import en from './messages/en.json';
import kn from './messages/kn.json';

describe('web i18n message parity', () => {
  it('keeps identical keys between English and Kannada message files', () => {
    expect(Object.keys(kn).sort()).toEqual(Object.keys(en).sort());
  });
});
