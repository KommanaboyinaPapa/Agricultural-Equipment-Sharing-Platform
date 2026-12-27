import { ANDHRA_PRADESH_DISTRICTS, isAndhraPradeshDistrict } from './districts';

describe('ANDHRA_PRADESH_DISTRICTS shared constant', () => {
  it('contains all 28 unique Andhra Pradesh districts including Markapuram and Polavaram and excludes Maharashtra districts', () => {
    expect(ANDHRA_PRADESH_DISTRICTS.length).toBe(28);
    expect(new Set(ANDHRA_PRADESH_DISTRICTS).size).toBe(28);

    expect(ANDHRA_PRADESH_DISTRICTS).toContain('Markapuram');
    expect(ANDHRA_PRADESH_DISTRICTS).toContain('Polavaram');
    expect(isAndhraPradeshDistrict('Markapuram')).toBe(true);
    expect(isAndhraPradeshDistrict('Polavaram')).toBe(true);

    expect(ANDHRA_PRADESH_DISTRICTS).not.toContain('Nashik');
    expect(ANDHRA_PRADESH_DISTRICTS).not.toContain('Pune');
    expect(ANDHRA_PRADESH_DISTRICTS).not.toContain('Nagpur');
    expect(isAndhraPradeshDistrict('Nashik')).toBe(false);
    expect(isAndhraPradeshDistrict('Pune')).toBe(false);
    expect(isAndhraPradeshDistrict('Nagpur')).toBe(false);
  });
});
