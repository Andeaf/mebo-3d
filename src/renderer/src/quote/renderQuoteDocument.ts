import { quoteHtml } from '@core/quoteDocument/html'
import type { QuoteDocument } from '@core/quoteDocument/types'
import type { QuotePdfResult } from '../../../preload/api'
import { quoteWords } from '../i18n/quoteDocument'
import { takeDesignPicture } from '../viewport/designPicture'

export type QuoteDocumentRequest = Omit<QuoteDocument, 'picture'>

export async function renderQuoteDocument(request: QuoteDocumentRequest): Promise<QuotePdfResult> {
  try {
    const picture = await takeDesignPicture()
    return await window.api.renderQuote(quoteHtml({ ...request, picture }, quoteWords))
  } catch (error) {
    return { status: 'failed', message: error instanceof Error ? error.message : String(error) }
  }
}
