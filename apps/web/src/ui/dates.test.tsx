import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLang } from '../i18n';
import { AppDatesProvider, DateField, parseDateText } from './dates';

const Harness = ({ initial }: { initial: string | null }) => {
  const [v, setV] = useState<string | null>(initial);
  return (
    <MantineProvider>
      <AppDatesProvider>
        <DateField label="تاريخ الميلاد" value={v} onChange={setV} />
        <output data-testid="value">{v ?? 'null'}</output>
      </AppDatesProvider>
    </MantineProvider>
  );
};

beforeEach(async () => {
  await setLang('ar');
});

describe('خانات التاريخ', () => {
  it('تقرأ يوم/شهر/سنة المكتوبة يدوياً', () => {
    expect(parseDateText('13/12/2026')).toBe('2026-12-13');
    expect(parseDateText('3/1/2027')).toBe('2027-01-03');
    expect(parseDateText('2026-12-13')).toBe('2026-12-13');
    expect(parseDateText('12/31/2026')).toBeNull();
    expect(parseDateText('abc')).toBeNull();
  });

  it('تعرض القيمة يوم/شهر/سنة بأرقام لاتينية في الواجهة العربية', () => {
    render(<Harness initial="2026-12-13" />);
    expect(screen.getByLabelText('تاريخ الميلاد')).toHaveValue('13/12/2026');
  });

  it('الكتابة اليدوية تحفظ القيمة بصيغة الخادم YYYY-MM-DD', async () => {
    render(<Harness initial={null} />);
    const input = screen.getByLabelText('تاريخ الميلاد');
    await userEvent.type(input, '05/03/2001');
    await userEvent.tab();
    expect(screen.getByTestId('value')).toHaveTextContent('2001-03-05');
  });
});
