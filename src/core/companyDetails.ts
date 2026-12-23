export interface CompanyDetails {
  readonly name: string
  readonly address: string
  readonly email: string
  readonly phone: string
  readonly kvk: string
  readonly btwNumber: string
  readonly iban: string
  readonly logo: string | null
}

export interface StandardTexts {
  readonly payment: string
  readonly delivery: string
  readonly notIncluded: string
}
