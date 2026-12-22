import { addMonths, REGIONS, SEGMENTS, type Deal, type PromiseTerms, type Scope } from '../engine';
import type { BookContract, BookCustomer } from '../storage/store';

export const DEMO_TICKET_SUMMARY = 'Renewal: Halden Freight';

export const DEMO_DEAL: Deal = {
  customerName: 'Halden Freight',
  segment: 'Enterprise',
  region: 'EMEA',
  product: 'Core',
  listPriceCents: 60_000n,
  discountBp: 3_000n,
  seats: 400,
  termMonths: 12,
  freeMonths: 0,
  paymentDays: 30,
  currency: 'USD',
  ratePpm: 1_000_000n,
};

type PromiseOverrides = Partial<Omit<PromiseTerms, 'scope'>> & { scope?: Partial<Scope> };

function promise(overrides: PromiseOverrides = {}): PromiseTerms {
  const { scope, ...rest } = overrides;
  return {
    kind: 'best_price',
    activeOnly: true,
    windowMonths: 0,
    toleranceBp: 0n,
    remedy: 'forward',
    rebateMonths: 0,
    capCents: null,
    rounding: 'half_up',
    stacks: false,
    termKey: null,
    ...rest,
    scope: { segments: [...SEGMENTS], regions: [...REGIONS], products: ['Core'], minSeats: null, maxSeats: null, termType: 'any', ...scope },
  };
}

/** Twelve made-up customers. Dates count back from today, so the story never expires. */
export function buildDemoBook(today: string): BookCustomer[] {
  const contract = (
    seats: number,
    priceCents: bigint,
    termMonths: number,
    signedMonthsAgo: number,
    promises: PromiseTerms[],
    overrides: Partial<BookContract> = {},
  ): BookContract => ({
    product: 'Core',
    seats,
    termMonths,
    signedOn: addMonths(today, -signedMonthsAgo),
    freeMonths: 0,
    paymentDays: 30,
    currency: 'USD',
    ratePpm: 1_000_000n,
    periods: [{ months: termMonths, priceCents }],
    promises,
    ...overrides,
  });
  const emea: Partial<Scope> = { segments: ['Enterprise'], regions: ['EMEA'] };
  const orrin: PromiseOverrides = { toleranceBp: 200n, scope: { minSeats: 300 } };

  return [
    {
      name: 'Brightwater Logistics', segment: 'Enterprise', region: 'NA', status: 'active', ownerName: 'Priya Raman', currency: 'USD',
      contracts: [contract(500, 48_000n, 36, 14, [promise({ windowMonths: 36, scope: { segments: ['Enterprise'], minSeats: 250 } })])],
    },
    {
      name: 'Kestrel Health', segment: 'Enterprise', region: 'EMEA', status: 'active', ownerName: 'Jonas Weber', currency: 'USD',
      contracts: [
        contract(300, 45_000n, 24, 6, [
          promise({ remedy: 'rebate', rebateMonths: 12, capCents: 1_500_000n, scope: { segments: ['Mid-market', 'Enterprise'], regions: ['EMEA'], termType: '12-month' } }),
        ]),
      ],
    },
    {
      name: 'Orrin Media', segment: 'Enterprise', region: 'APAC', status: 'active', ownerName: 'Mei Tanaka', currency: 'USD',
      contracts: [contract(800, 44_000n, 36, 6, [promise(orrin), promise({ ...orrin, remedy: 'rebate', rebateMonths: 12, capCents: 1_000_000n })])],
    },
    {
      name: 'Lumio Schools', segment: 'Enterprise', region: 'EMEA', status: 'active', ownerName: 'Clara Novak', currency: 'EUR',
      contracts: [contract(100, 41_000n, 24, 12, [promise({ toleranceBp: 1_000n, scope: emea })], { currency: 'EUR', ratePpm: 1_080_000n })],
    },
    {
      name: 'Penrose Energy', segment: 'Enterprise', region: 'EMEA', status: 'active', ownerName: 'Tomas Silva', currency: 'USD',
      contracts: [contract(250, 45_600n, 24, 6, [promise({ kind: 'terms_match', termKey: 'free_months', scope: emea })], { freeMonths: 1 })],
    },
    {
      name: 'Tallis Retail', segment: 'Enterprise', region: 'NA', status: 'lapsed', ownerName: 'Dana Brooks', currency: 'USD',
      contracts: [contract(200, 47_000n, 24, 10, [promise()])],
    },
    {
      name: 'Vantage Air', segment: 'Enterprise', region: 'NA', status: 'active', ownerName: 'Luis Ortega', currency: 'USD',
      contracts: [contract(600, 46_500n, 48, 40, [promise({ windowMonths: 36 })])],
    },
    {
      name: 'Merrow Bank', segment: 'Enterprise', region: 'EMEA', status: 'active', ownerName: 'Aisha Khan', currency: 'USD',
      contracts: [contract(350, 40_000n, 24, 12, [promise({ scope: emea })])],
    },
    {
      name: 'Quill Studio', segment: 'SMB', region: 'NA', status: 'active', ownerName: 'Ben Carter', currency: 'USD',
      contracts: [contract(20, 56_000n, 12, 3, [promise({ scope: { segments: ['SMB'] } })])],
    },
    {
      name: 'Ashby Labs', segment: 'Enterprise', region: 'NA', status: 'active', ownerName: 'Nora Lind', currency: 'USD',
      contracts: [
        contract(400, 0n, 36, 5, [promise({ scope: { regions: ['NA'] } })], {
          periods: [{ months: 12, priceCents: 30_000n }, { months: 12, priceCents: 60_000n }, { months: 12, priceCents: 60_000n }],
        }),
      ],
    },
    {
      name: 'Corvid Games', segment: 'Mid-market', region: 'LATAM', status: 'terminated', ownerName: 'Rafael Costa', currency: 'USD',
      contracts: [contract(80, 43_000n, 24, 15, [promise()])],
    },
    {
      name: 'Fenwick Legal', segment: 'Enterprise', region: 'EMEA', status: 'active', ownerName: 'Helen Marsh', currency: 'USD',
      contracts: [contract(150, 12_000n, 24, 9, [promise({ scope: { products: ['Insights'] } })], { product: 'Insights' })],
    },
  ];
}
