import { Globe, Minus, Plus, Volume2, VolumeX } from 'lucide-react';
import type { ReactNode } from 'react';
import { LOCALES, SETTING_RANGES, type NumericSetting } from '../../shared/limits';
import type { InterfaceLocale } from '../../shared/types';
import { useSession, useVocab } from '../context';
import { LOCALE_NAMES, useI18n } from '../i18n';
import { AccountSection } from './AccountSection';
import { BackupSection } from './BackupSection';
import { ThemePicker } from './ThemePicker';

function Row({ label, help, children }: { label: string; help: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-info">
        <span className="settings-label">{label}</span>
        <span className="settings-desc">{help}</span>
      </div>
      {children}
    </div>
  );
}

function Stepper({ setting, format }: { setting: NumericSetting; format?: Intl.NumberFormatOptions }) {
  const { t, locale } = useI18n();
  const { store } = useSession();
  const value = useVocab().settings[setting];
  const { min, max, step } = SETTING_RANGES[setting];
  const name = t(`settings.${setting}`);
  // Rounding avoids values such as 0.8500000000000001.
  const change = (by: number) =>
    store.updateSettings({ [setting]: Math.min(max, Math.max(min, Number((value + by).toFixed(2)))) });

  return (
    <Row label={name} help={t(`settings.${setting}Help`)}>
      <div className="stepper-control">
        <button className="stepper-btn" aria-label={t('settings.decrease', { name })} disabled={value <= min} onClick={() => change(-step)}>
          <Minus size={14} />
        </button>
        <span className="stepper-value">{new Intl.NumberFormat(locale, format).format(value)}</span>
        <button className="stepper-btn" aria-label={t('settings.increase', { name })} disabled={value >= max} onClick={() => change(step)}>
          <Plus size={14} />
        </button>
      </div>
    </Row>
  );
}

export function SettingsView() {
  const { t } = useI18n();
  const { store } = useSession();
  const { settings } = useVocab();
  const { soundOn, locale } = settings;

  return (
    <div className="settings-content glass">
      <h2>{t('settings.title')}</h2>
      <ThemePicker />
      <Row label={t('settings.sound')} help={t('settings.soundHelp')}>
        <button
          className={`btn-toggle ${soundOn ? 'active' : ''}`}
          role="switch"
          aria-checked={soundOn}
          aria-label={t('settings.sound')}
          onClick={() => store.updateSettings({ soundOn: !soundOn })}
        >
          <span className="toggle-slider" />
          {soundOn ? <Volume2 size={14} className="toggle-icon-on" /> : <VolumeX size={14} className="toggle-icon-off" />}
        </button>
      </Row>
      <Stepper setting="wordSpacing" />
      <Stepper setting="listSize" />
      <Stepper setting="hintSeconds" format={{ style: 'unit', unit: 'second', unitDisplay: 'narrow' }} />
      <Stepper setting="planningHorizon" format={{ style: 'unit', unit: 'day', unitDisplay: 'narrow' }} />
      <Stepper setting="targetRetention" format={{ style: 'percent' }} />
      <Row label={t('settings.locale')} help={t('settings.localeHelp')}>
        <div className="select-wrapper">
          <Globe size={14} className="select-icon" aria-hidden="true" />
          <select
            className="settings-select"
            aria-label={t('settings.locale')}
            value={locale ?? ''}
            onChange={(event) => store.updateSettings({ locale: (event.target.value || null) as InterfaceLocale | null })}
          >
            <option value="">{t('settings.localeAuto')}</option>
            {LOCALES.map((option) => (
              <option key={option} value={option}>
                {LOCALE_NAMES[option]}
              </option>
            ))}
          </select>
        </div>
      </Row>
      <BackupSection />
      <AccountSection />
    </div>
  );
}
