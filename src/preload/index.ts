import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { CompanySettings } from '../core/companySettings'
import type { SavedPieceChange } from '../core/savedPieces'
import type {
  CompanySettingsResult,
  ExportRequest,
  ExportResult,
  MeboApi,
  MenuAction,
  MenuModel,
  ProjectReadResult,
  ProjectWriteResult,
  QuotePdfResult,
  QuoteSaveRequest,
  RecoveryDialogLabels,
  RecoveryReadResult,
  RecoverySetAsideResult,
  SavedPiecesResult,
  SaveDialogOptions,
  UnsavedChoice,
  UnsavedDialogLabels
} from './api'

const api: MeboApi = {
  loadMaterialsFile: (): Promise<string> => ipcRenderer.invoke('materials:load'),

  showOpenProjectDialog: (filterName: string): Promise<string | null> =>
    ipcRenderer.invoke('project:open-dialog', filterName),
  showSaveProjectDialog: (options: SaveDialogOptions): Promise<string | null> =>
    ipcRenderer.invoke('project:save-dialog', options),
  readProjectFile: (path: string): Promise<ProjectReadResult> =>
    ipcRenderer.invoke('project:read', path),
  writeProjectFile: (path: string, text: string): Promise<ProjectWriteResult> =>
    ipcRenderer.invoke('project:write', path, text),
  confirmUnsaved: (labels: UnsavedDialogLabels): Promise<UnsavedChoice> =>
    ipcRenderer.invoke('project:confirm-unsaved', labels),

  savePdf: (request: ExportRequest): Promise<ExportResult> => ipcRenderer.invoke('export:save-pdf', request),
  saveCsv: (request: ExportRequest): Promise<ExportResult> => ipcRenderer.invoke('export:save-csv', request),
  printPdf: (request: ExportRequest): Promise<ExportResult> => ipcRenderer.invoke('export:print', request),

  renderQuote: (html: string): Promise<QuotePdfResult> => ipcRenderer.invoke('quote:render', html),
  saveQuote: (request: QuoteSaveRequest): Promise<ExportResult> => ipcRenderer.invoke('quote:save', request),
  openSavedQuote: (): Promise<string> => ipcRenderer.invoke('quote:open-saved'),

  readRecovery: (): Promise<RecoveryReadResult> => ipcRenderer.invoke('recovery:read'),
  writeRecovery: (text: string): Promise<ProjectWriteResult> => ipcRenderer.invoke('recovery:write', text),
  removeRecovery: (): Promise<ProjectWriteResult> => ipcRenderer.invoke('recovery:remove'),
  setAsideRecovery: (): Promise<RecoverySetAsideResult> => ipcRenderer.invoke('recovery:set-aside'),
  confirmRecovery: (labels: RecoveryDialogLabels): Promise<'restore' | 'discard'> =>
    ipcRenderer.invoke('recovery:confirm', labels),

  readSavedPieces: (): Promise<SavedPiecesResult> => ipcRenderer.invoke('saved-pieces:read'),
  changeSavedPieces: (change: SavedPieceChange): Promise<SavedPiecesResult> =>
    ipcRenderer.invoke('saved-pieces:change', change),

  readCompanySettings: (): Promise<CompanySettingsResult> => ipcRenderer.invoke('company-settings:read'),
  writeCompanySettings: (settings: CompanySettings & { readonly settingsVersion: number }): Promise<CompanySettingsResult> =>
    ipcRenderer.invoke('company-settings:write', settings),

  setProjectDirty: (dirty: boolean): void => {
    ipcRenderer.send('project:set-dirty', dirty)
  },
  confirmClose: (): void => {
    ipcRenderer.send('project:confirm-close')
  },

  updateMenu: (menu: MenuModel): void => {
    ipcRenderer.send('menu:update', menu)
  },
  onMenuAction: (listener: (action: MenuAction) => void): (() => void) => {
    const handler = (_event: IpcRendererEvent, action: MenuAction): void => {
      listener(action)
    }
    ipcRenderer.on('menu:action', handler)
    return () => {
      ipcRenderer.removeListener('menu:action', handler)
    }
  },
  onCloseRequested: (listener: () => void): (() => void) => {
    const handler = (): void => {
      listener()
    }
    ipcRenderer.on('window:close-requested', handler)
    return () => {
      ipcRenderer.removeListener('window:close-requested', handler)
    }
  },

  getLaunchProjectPath: (): Promise<string | null> => ipcRenderer.invoke('launch:project-path'),
  onOpenFileRequested: (listener: (path: string) => void): (() => void) => {
    const handler = (_event: IpcRendererEvent, path: string): void => {
      listener(path)
    }
    ipcRenderer.on('project:open-request', handler)
    return () => {
      ipcRenderer.removeListener('project:open-request', handler)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
