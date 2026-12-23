import { useAppStore } from '@state/store'
import { commitPendingField } from '../panels/pendingField'

let busy = false

export async function runFlow(flow: () => Promise<unknown>): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  commitPendingField()
  useAppStore.getState().setFlowBusy(true)
  try {
    await flow()
  } finally {
    busy = false
    useAppStore.getState().setFlowBusy(false)
  }
}
