import { Check } from 'lucide-react';
import { THEMES } from '../../shared/limits';
import { useSession, useVocab } from '../context';
import { useI18n } from '../i18n';

export function ThemePicker() {
  const { t } = useI18n();
  const { store } = useSession();
  const { theme } = useVocab().settings;
  return (
    <fieldset className="theme-picker">
      <legend>
        <span className="settings-label">{t('settings.theme')}</span>
        <span className="settings-desc">{t('settings.themeHelp')}</span>
      </legend>
      <div className="theme-options">
        {THEMES.map((option) => (
          <label key={option} className="theme-option">
            <input
              type="radio"
              name="theme"
              value={option}
              checked={option === theme}
              onChange={() => store.updateSettings({ theme: option })}
            />
            <span className="theme-preview" data-theme={option}>
              {t(`theme.${option}`)}
              <span className="theme-swatches" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </span>
            <span className="theme-ring" aria-hidden="true" />
            <span className="theme-check" aria-hidden="true">
              <Check size={14} strokeWidth={3} />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
