import { TramoInfo } from '../models/portfolio.model';

export type BracketTone = 'cyan' | 'slate' | 'teal' | 'amber' | 'orange' | 'purple';

export interface DrawdownBracket {
  /** Inclusive upper bound of the drawdown (%); `null` means open-ended. */
  readonly maxDrawdown: number | null;
  readonly points: number;
  readonly tone: BracketTone;
  readonly tramo: TramoInfo;
}

export const DRAWDOWN_BRACKETS: readonly DrawdownBracket[] = [
  {
    maxDrawdown: 2,
    points: 16,
    tone: 'cyan',
    tramo: {
      name: 'Zona Momentum (hasta 2%)',
      badge: 'Momentum',
      icon: '🚀',
      description: 'Máximo impulso alcista (ATH y consolidación en techo)',
    },
  },
  {
    maxDrawdown: 5,
    points: 4,
    tone: 'slate',
    tramo: {
      name: 'Consolidación (entre 2% y 5%)',
      badge: 'Consolidación',
      icon: '⚖️',
      description: 'Transición neutra (ni momentum ni descuento)',
    },
  },
  {
    maxDrawdown: 10,
    points: 15,
    tone: 'teal',
    tramo: {
      name: 'Entre 5% y 10%',
      badge: 'Caída 5-10%',
      icon: '🛒',
      description: 'Comienzan las compras con descuento (-5% a -10%)',
    },
  },
  {
    maxDrawdown: 15,
    points: 17,
    tone: 'amber',
    tramo: {
      name: 'Entre 10% y 15%',
      badge: 'Caída 10-15%',
      icon: '🛒',
      description: 'Rebaja moderada (-10% a -15%)',
    },
  },
  {
    maxDrawdown: 20,
    points: 20,
    tone: 'orange',
    tramo: {
      name: 'Entre 15% y 20%',
      badge: 'Caída 15-20%',
      icon: '🛒',
      description: 'Rebaja notable (-15% a -20%)',
    },
  },
  {
    maxDrawdown: 25,
    points: 25,
    tone: 'purple',
    tramo: {
      name: 'Entre 20% y 25%',
      badge: 'Caída 20-25%',
      icon: '💎',
      description: 'Oportunidad fuerte / Acumulación (-20% a -25%)',
    },
  },
  {
    maxDrawdown: 30,
    points: 35,
    tone: 'purple',
    tramo: {
      name: 'Entre 25% y 30%',
      badge: 'Caída 25-30%',
      icon: '💎',
      description: 'Corrección severa / Acumulación (-25% a -30%)',
    },
  },
  {
    maxDrawdown: 35,
    points: 50,
    tone: 'purple',
    tramo: {
      name: 'Entre 30% y 35%',
      badge: 'Caída 30-35%',
      icon: '💎',
      description: 'Desplome profundo (-30% a -35%)',
    },
  },
  {
    maxDrawdown: null,
    points: 75,
    tone: 'purple',
    tramo: {
      name: 'Más de un 35%',
      badge: 'Caída >35%',
      icon: '💎',
      description: 'Desplome extremo / Acumulación máxima (>35%)',
    },
  },
];

export function findDrawdownBracket(drawdownPercentage: number): DrawdownBracket {
  return (
    DRAWDOWN_BRACKETS.find(
      (bracket) => bracket.maxDrawdown === null || drawdownPercentage <= bracket.maxDrawdown,
    ) ?? DRAWDOWN_BRACKETS[DRAWDOWN_BRACKETS.length - 1]
  );
}

export const SAFE_HAVEN_TRAMO: TramoInfo = {
  name: 'Activo Refugio / Oro',
  badge: 'Defensivo',
  icon: '🪙',
  description: 'Asignación estratégica fija anticrisis y descorrelación',
};
