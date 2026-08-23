/**
 * Bangladesh's 64 districts by division — the checkout dropdown's source.
 * Mirror of apps/api/src/common/bd-geo.ts, which is the copy validation
 * trusts; keep the two identical.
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

/** Only Dhaka district is the inside-Dhaka courier tier. */
export function areaForDistrict(district: string): 'inside' | 'outside' {
  return district === 'Dhaka' ? 'inside' : 'outside';
}
