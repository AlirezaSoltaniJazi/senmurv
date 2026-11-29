import { useCallback } from 'react';
import { regionDisplayName } from '@/shared/i18n/country-names';
import type { RegionPreset } from '@/shared/tools/region';
import { useI18n, useT } from './i18n';

/**
 * A Region-emulator preset's display text with its flag — shared by the Region
 * tool and the Scripts / Recorder "Run in region" pickers. English keeps the
 * registry's hand-written label (e.g. "UAE (Dubai)"); other languages name the
 * country via Intl.DisplayNames and the city from the `tool-region` catalog.
 */
export function useRegionPresetLabel(): (preset: RegionPreset) => string {
  const { language } = useI18n();
  const t = useT('tool-region');
  return useCallback(
    (preset: RegionPreset) => {
      const code = preset.locale.split('-').pop() ?? '';
      const country = language === 'en' ? null : regionDisplayName(code, language);
      if (country === null) return `${preset.flag} ${preset.label}`;
      return t('presetLabel', { flag: preset.flag, country, city: t.dyn(`city.${preset.id}`) });
    },
    [language, t]
  );
}
