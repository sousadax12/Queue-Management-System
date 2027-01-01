/** The time zone field lists the browser's own zone, which V8's list leaves out when it is UTC (review finding). */
import { describe, expect, it } from 'vitest';
import { timeZones } from '../src/data/establishment';

describe('timeZones', () => {
  it('lists the zone it is given even when the runtime does not', () => {
    expect(Intl.supportedValuesOf('timeZone')).not.toContain('UTC');
    expect(timeZones('UTC')).toContain('UTC');
    expect(timeZones('Europe/Lisbon').filter((z) => z === 'Europe/Lisbon')).toHaveLength(1);
  });
});
