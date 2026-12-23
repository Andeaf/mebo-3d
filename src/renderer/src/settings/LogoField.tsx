import { useRef, useState, type ReactElement } from 'react'
import { useT, type TranslationKey } from '../i18n'
import type { LogoProblem } from './logoRules'
import { readLogo } from './readLogo'

const PROBLEM_TEXT: Readonly<Record<LogoProblem, TranslationKey>> = {
  type: 'settings.logoType',
  unreadable: 'settings.logoUnreadable',
  'too-large': 'settings.logoTooLarge'
}

interface LogoFieldProps {
  readonly logo: string | null
  readonly onChange: (logo: string | null) => void
}

export function LogoField({ logo, onChange }: LogoFieldProps): ReactElement {
  const t = useT()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const chooseRef = useRef<HTMLButtonElement | null>(null)
  const [problem, setProblem] = useState<LogoProblem | null>(null)

  const choose = async (file: File): Promise<void> => {
    const result = await readLogo(file)
    setProblem(result.ok ? null : result.problem)
    if (result.ok) {
      onChange(result.dataUrl)
    }
  }

  return (
    <div className="settings__field" role="group" aria-labelledby="settings-logo-label">
      <div className="settings__head">
        <span id="settings-logo-label" className="field__label">
          {t('settings.logo')}
        </span>
      </div>
      {logo !== null && <img className="settings__logo" src={logo} alt={t('settings.logoPreview')} />}
      <div className="button-row">
        <button ref={chooseRef} type="button" className="button" onClick={() => fileRef.current?.click()}>
          {t(logo === null ? 'settings.logoChoose' : 'settings.logoReplace')}
        </button>
        {logo !== null && (
          <button
            type="button"
            className="button button--danger"
            onClick={() => {
              setProblem(null)
              onChange(null)
              chooseRef.current?.focus()
            }}
          >
            {t('settings.logoRemove')}
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        hidden
        accept="image/png,image/jpeg"
        aria-label={t('settings.logoChoose')}
        onChange={({ currentTarget }) => {
          const file = currentTarget.files?.[0]
          currentTarget.value = ''
          if (file !== undefined) {
            void choose(file)
          }
        }}
      />
      {problem === null ? (
        <p className="field__hint">{t('settings.logoHint')}</p>
      ) : (
        <p className="error" role="alert">
          {t(PROBLEM_TEXT[problem])}
        </p>
      )}
    </div>
  )
}
