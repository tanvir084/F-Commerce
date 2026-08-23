/**
 * Bangladesh's 64 districts, grouped by division. The authoritative list for
 * structured addresses: a district from this set is what the per-district
 * delivery analytics key on, and what decides the inside/outside-Dhaka
 * courier fee. Thana/upazila stays free text — there are ~500 of them and
 * couriers accept the name as written.
 *
 * Mirrored in apps/web/lib/bd-geo.ts for the checkout dropdown; the API list
 * is the one validation trusts.
 */
export const BD_DIVISIONS: ReadonlyArray<{
  division: string;
  districts: ReadonlyArray<string>;
}> = [
  {
    division: 'Dhaka',
    districts: [
      'Dhaka', 'Faridpur', 'Gazipur', 'Gopalganj', 'Kishoreganj', 'Madaripur',
      'Manikganj', 'Munshiganj', 'Narayanganj', 'Narsingdi', 'Rajbari',
      'Shariatpur', 'Tangail',
    ],
  },
  {
    division: 'Chattogram',
    districts: [
      'Bandarban', 'Brahmanbaria', 'Chandpur', 'Chattogram', 'Cumilla',
      "Cox's Bazar", 'Feni', 'Khagrachhari', 'Lakshmipur', 'Noakhali',
      'Rangamati',
    ],
  },
  {
    division: 'Rajshahi',
    districts: [
      'Bogura', 'Chapainawabganj', 'Joypurhat', 'Naogaon', 'Natore', 'Pabna',
      'Rajshahi', 'Sirajganj',
    ],
  },
  {
    division: 'Khulna',
    districts: [
      'Bagerhat', 'Chuadanga', 'Jashore', 'Jhenaidah', 'Khulna', 'Kushtia',
      'Magura', 'Meherpur', 'Narail', 'Satkhira',
    ],
  },
  {
    division: 'Barishal',
    districts: ['Barguna', 'Barishal', 'Bhola', 'Jhalokati', 'Patuakhali', 'Pirojpur'],
  },
  {
    division: 'Sylhet',
    districts: ['Habiganj', 'Moulvibazar', 'Sunamganj', 'Sylhet'],
  },
  {
    division: 'Rangpur',
    districts: [
      'Dinajpur', 'Gaibandha', 'Kurigram', 'Lalmonirhat', 'Nilphamari',
      'Panchagarh', 'Rangpur', 'Thakurgaon',
    ],
  },
  {
    division: 'Mymensingh',
    districts: ['Jamalpur', 'Mymensingh', 'Netrokona', 'Sherpur'],
  },
];

export const BD_DISTRICTS: ReadonlyArray<string> = BD_DIVISIONS.flatMap(
  (d) => d.districts,
);

/** Courier fee tier: only Dhaka district is "inside Dhaka". */
export function areaForDistrict(district: string): 'inside' | 'outside' {
  return district === 'Dhaka' ? 'inside' : 'outside';
}

/** One line a courier can print: street, thana, district. */
export function fullAddress(parts: {
  address?: string | null;
  thana?: string | null;
  district?: string | null;
}): string {
  return [parts.address, parts.thana, parts.district]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');
}
