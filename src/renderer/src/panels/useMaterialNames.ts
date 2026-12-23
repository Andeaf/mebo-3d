import { useMemo } from 'react'
import { customerMaterialName } from '@core/customerQuote/buildUp'
import type { Material } from '@core/materials'
import { useAppStore } from '@state/store'
import { shortMaterialName } from './materialChoices'

export interface MaterialNames {
  readonly full: (material: Material) => string
  readonly short: (material: Material) => string
  readonly isExample: (material: Material) => boolean
}

export function materialNames(customerView: boolean): MaterialNames {
  const cleaned = (material: Material): Material =>
    customerView ? { ...material, name: customerMaterialName(material.name) } : material
  return {
    full: (material) => cleaned(material).name,
    short: (material) => shortMaterialName(cleaned(material)),
    isExample: ({ example }) => !customerView && example === true
  }
}

export function useMaterialNames(): MaterialNames {
  const customerView = useAppStore((state) => state.customerView)
  return useMemo(() => materialNames(customerView), [customerView])
}
