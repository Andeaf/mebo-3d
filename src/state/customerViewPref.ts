const STORAGE_KEY = 'mebo.customerView'

export function loadStoredCustomerView(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

export function storeCustomerView(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    return
  }
}
