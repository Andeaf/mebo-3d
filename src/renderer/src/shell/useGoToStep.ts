import { useCallback } from 'react'
import { useAppStore, type WorkflowStep } from '@state/store'

export function useGoToStep(): (step: WorkflowStep) => void {
  const setStep = useAppStore((state) => state.setStep)
  const selectCabinet = useAppStore((state) => state.selectCabinet)
  return useCallback(
    (step) => {
      setStep(step)
      if (step !== 'cabinets') {
        selectCabinet(null)
      }
    },
    [setStep, selectCabinet]
  )
}
