import type { ReactElement } from 'react'
import type { DesignKind } from '@core/design'

const DRAWINGS: Readonly<Record<DesignKind, ReactElement>> = {
  'base-cabinet': <path d="M6 14h40v34H6zM26 14v34M22 20v8M30 20v8" />,
  'wall-cabinet': <path d="M6 6h40v24H6zM26 6v24M22 18v7M30 18v7M4 48h44" />,
  'tall-cabinet': <path d="M14 2h24v46H14zM26 2v46M22 22v8M30 22v8" />,
  'drawer-cabinet': <path d="M6 14h40v34H6zM6 23h40M6 35h40M22 18.5h8M22 28h8M22 40h8" />,
  'drawer-door-cabinet': <path d="M6 14h40v34H6zM6 24h40M26 24v24M22 19h8M22 30v7M30 30v7" />,
  'sink-cabinet': (
    <>
      <path d="M6 18h40v30H6zM26 26v22M22 32v7M30 32v7" />
      <path className="kind-drawing__solid" d="M14 18h24v8H14z" />
      <path d="M26 18V6h8v4" />
    </>
  ),
  'oven-hob-cabinet': (
    <>
      <path d="M6 14h40v34H6zM12 20h28" />
      <path className="kind-drawing__solid" d="M12 25h28v17H12z" />
      <path className="kind-drawing__bold" d="M11 10h12M29 10h12" />
    </>
  ),
  'fridge-column': (
    <>
      <path d="M14 2h24v46H14zM14 9h24M14 32h24M34 21v7M34 36v6" />
      <path d="M23 15v10M18.7 17.5l8.6 5M27.3 17.5l-8.6 5" />
    </>
  ),
  'dishwasher-space': (
    <>
      <path d="M6 14h40v34H6zM6 21h40M20 17.5h12" />
      <path d="M17 38c0-8 18-8 18 0M14 41h24M22 29l2 3M30 29l-2 3" />
    </>
  ),
  'custom-piece': <path d="M6 4h40v44H6zM19 4v44M32 4v44M6 20h13M6 33h13M32 26h14M32 37h14" />,
  'compartment-piece': <path d="M6 4h40v44H6zM19 4v44M32 4v44M6 20h13M6 33h13M32 26h14M32 37h14" />
}

export function KindDrawing({ kind }: { readonly kind: DesignKind }): ReactElement {
  return (
    <svg className="kind-drawing" viewBox="0 0 52 52" aria-hidden="true">
      {DRAWINGS[kind]}
    </svg>
  )
}
