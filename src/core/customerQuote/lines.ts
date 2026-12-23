import type { CustomerLine } from './types'

export const isNumbered = ({ key }: Pick<CustomerLine, 'key'>): boolean =>
  key !== 'installation' && !key.startsWith('extra-')
