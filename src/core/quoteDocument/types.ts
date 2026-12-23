import type { CompanyDetails, StandardTexts } from '../companyDetails'
import type { QuoteVersion } from '../customerQuote/types'
import type { SceneDesign } from '../scene'

export interface QuoteDocument {
  readonly company: CompanyDetails
  readonly texts: StandardTexts
  readonly quote: Omit<QuoteVersion, 'savedAt' | 'designPrint'>
  readonly scene: SceneDesign
  readonly picture: string
}
