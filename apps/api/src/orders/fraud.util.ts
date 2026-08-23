/**
 * Local fraud signals: what this shop already knows about a phone number.
 * "prior" = orders from this phone EXCLUDING the one being displayed, so a
 * buyer's first order reads as 'new' rather than counting itself.
 */
export interface PhoneStats {
  priorOrders: number;
  delivered: number;
  returned: number;
  cancelled: number;
}

export type RiskLevel = 'new' | 'good' | 'watch' | 'high';

export function riskLevel(s: PhoneStats): RiskLevel {
  if (s.priorOrders === 0) return 'new';
  const bad = s.returned + s.cancelled;
  if (bad === 0) return 'good';
  // Repeat offender with nothing (or less) delivered to show for it.
  if (bad >= 2 && bad > s.delivered) return 'high';
  return 'watch';
}

const RISK_ORDER: RiskLevel[] = ['new', 'good', 'watch', 'high'];

/**
 * Risk implied by a cross-courier report (what OTHER shops' couriers saw).
 * Deliberately mirrors riskLevel(): a couple of returns with nothing
 * delivered to show for it is 'high'; any return at all is worth a look.
 */
export function externalRiskLevel(report: {
  totalParcels: number;
  delivered: number;
  returned: number;
}): RiskLevel {
  if (report.totalParcels === 0) return 'new';
  if (report.returned === 0) return 'good';
  if (report.returned >= 2 && report.returned > report.delivered) return 'high';
  // Half or more of a meaningful history came back — that is not bad luck.
  if (report.totalParcels >= 4 && report.returned * 2 >= report.totalParcels) {
    return 'high';
  }
  return 'watch';
}

/** The worse of two signals wins; a clean local history never hides a bad external one. */
export function combineRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_ORDER.indexOf(a) >= RISK_ORDER.indexOf(b) ? a : b;
}

/** Does a shield configured for `applyTo` fire at this risk? */
export function shieldApplies(
  applyTo: 'high' | 'watch' | 'all',
  risk: RiskLevel,
): boolean {
  if (applyTo === 'all') return true;
  if (applyTo === 'watch') return risk === 'watch' || risk === 'high';
  return risk === 'high';
}
