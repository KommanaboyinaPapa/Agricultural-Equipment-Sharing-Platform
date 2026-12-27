/** Canonical list of the 28 Andhra Pradesh districts used across AgriShare UI selectors and filters. */
export const ANDHRA_PRADESH_DISTRICTS = [
  'Alluri Sitharama Raju',
  'Anakapalli',
  'Ananthapuramu',
  'Annamayya',
  'Bapatla',
  'Chittoor',
  'Dr. B.R. Ambedkar Konaseema',
  'East Godavari',
  'Eluru',
  'Guntur',
  'Kakinada',
  'Krishna',
  'Kurnool',
  'Markapuram',
  'Nandyal',
  'NTR',
  'Palnadu',
  'Parvathipuram Manyam',
  'Polavaram',
  'Prakasam',
  'Sri Potti Sriramulu Nellore',
  'Sri Sathya Sai',
  'Srikakulam',
  'Tirupati',
  'Visakhapatnam',
  'Vizianagaram',
  'West Godavari',
  'YSR Kadapa'
] as const;

export type AndhraPradeshDistrict = (typeof ANDHRA_PRADESH_DISTRICTS)[number];

/** Checks whether a string matches one of the 28 canonical Andhra Pradesh districts. */
export function isAndhraPradeshDistrict(value: string | null | undefined): boolean {
  if (!value) {
    return false;
  }
  const normalized = value.trim();
  return (ANDHRA_PRADESH_DISTRICTS as readonly string[]).includes(normalized);
}
