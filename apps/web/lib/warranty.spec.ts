import { describe, expect, it } from 'vitest';
import { warrantyHeadline, warrantyUnitLabel } from './warranty';

/**
 * The line a buyer reads first after scanning a QR sticker. Getting the sign
 * or the wording wrong here tells someone their warranty is over when it is
 * not — the one failure that makes the whole trust page counter-productive.
 */
describe('warrantyHeadline', () => {
  it('says nothing when there is no warranty to report', () => {
    expect(warrantyHeadline(null)).toBeNull();
  });

  it('survives a nonsense number rather than printing NaN on a public page', () => {
    expect(warrantyHeadline(Number.NaN)).toBeNull();
    expect(warrantyHeadline(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('counts down in days inside two months', () => {
    expect(warrantyHeadline(45)).toBe('আর ৪৫ দিন বাকি');
    expect(warrantyHeadline(1)).toBe('আর ১ দিন বাকি');
  });

  it('switches to months once a day count stops being readable', () => {
    expect(warrantyHeadline(61)).toBe('আর ২ মাস বাকি');
    expect(warrantyHeadline(180)).toBe('আর ৬ মাস বাকি');
  });

  it('does not round a boundary day up into a month', () => {
    // 60 days is still "days" — the switch happens above two months.
    expect(warrantyHeadline(60)).toBe('আর ৬০ দিন বাকি');
  });

  it('calls the last day the last day, not zero days', () => {
    expect(warrantyHeadline(0)).toBe('আজই শেষ দিন');
  });

  it('says how long ago it ended, without a minus sign', () => {
    expect(warrantyHeadline(-1)).toBe('১ দিন আগে শেষ হয়েছে');
    expect(warrantyHeadline(-90)).toBe('৯০ দিন আগে শেষ হয়েছে');
  });

  it('never leaks Western digits into Bengali text', () => {
    for (const days of [-400, -1, 0, 1, 45, 60, 61, 999]) {
      expect(warrantyHeadline(days)).not.toMatch(/[0-9]/);
    }
  });
});

describe('warrantyUnitLabel', () => {
  it('names each period unit in Bengali', () => {
    expect(warrantyUnitLabel('days')).toBe('দিন');
    expect(warrantyUnitLabel('months')).toBe('মাস');
    expect(warrantyUnitLabel('years')).toBe('বছর');
  });
});
