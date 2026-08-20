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
