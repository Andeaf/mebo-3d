import type { QuoteDocument } from '@core/quoteDocument/types'
import type { QuotePdfResult } from '../../../preload/api'

export type QuoteDocumentRequest = Omit<QuoteDocument, 'picture'>

export async function renderQuoteDocument(request: QuoteDocumentRequest): Promise<QuotePdfResult> {
  return { status: 'failed', message: `no document for ${request.quote.number}` }
}
