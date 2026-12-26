export const shiftDurations = [3, 4, 8] as const;
export type ShiftHours = typeof shiftDurations[number];

export const shiftFields = [
  { key: 'hourly', label: 'За оплаченный час, ₽', sample: '350' },
  { key: 'waiting', label: 'Неоплаченное ожидание, мин', sample: '15' },
  { key: 'rent', label: 'Аренда за смену, ₽', sample: '100' },
  { key: 'expenses', label: 'Прочие расходы, ₽', sample: '50' },
  { key: 'extra', label: 'Доплаты деньгами, ₽', sample: '0' },
  { key: 'tax', label: 'Ставка налога, %', sample: '6' },
  { key: 'points', label: 'Бонусы баллами', sample: '100' },
] as const;

export type Field = typeof shiftFields[number]['key'];
export type ShiftText = Record<Field, string>;
type ShiftInputs = Record<Field, number>;
export const shiftExample = Object.fromEntries(shiftFields.map(field => [field.key, field.sample])) as ShiftText;

export function parseShift(raw: ShiftText) {
  const values = {} as ShiftInputs;
  const errors: Partial<Record<Field, string>> = {};
  for (const {key} of shiftFields) {
    const input = raw[key]?.trim().replace(',', '.') || '';
    const pattern = key === 'waiting' || key === 'points' ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/;
    const value = Number(input);
    if (!input) errors[key] = 'Заполните поле. Если суммы нет, укажите 0.';
    else if (!pattern.test(input) || !Number.isFinite(value)) {
      errors[key] = key === 'waiting' || key === 'points'
        ? 'Введите целое число от нуля.' : 'Укажите число от нуля с точностью до сотых.';
    } else if (key === 'hourly' && value === 0) errors[key] = 'Укажите ставку выше нуля.';
    else if (key === 'tax' && value > 100) errors[key] = 'Ставка не может превышать 100%.';
    else if (key === 'waiting' && value >= 480) errors[key] = 'Укажите меньше 480 минут, чтобы осталось время для доставки.';
    else if (value > 9_999_999) errors[key] = 'Значение слишком велико. Проверьте сумму.';
    else values[key] = value;
  }
  return Object.keys(errors).length ? { errors, values: null } : { errors, values };
}

// Round the cash accrual and tax independently to kopecks before deducting fixed expenses.
export function calculateNetShift(input: ShiftInputs, hours: ShiftHours) {
  const paidMinutes = hours * 60 - input.waiting;
  if (paidMinutes <= 0) return null;
  const base = Math.round(Math.round(input.hourly * 100) * paidMinutes / 60);
  const gross = base + Math.round(input.extra * 100);
  const tax = Math.round(gross * Math.round(input.tax * 100) / 10_000);
  const cost = Math.round(input.rent * 100) + Math.round(input.expenses * 100);
  const net = gross - tax - cost;
  return {
    hours, paidMinutes,
    base: base / 100, gross: gross / 100, tax: tax / 100, cost: cost / 100,
    net: net / 100, perHour: Math.round(net / hours) / 100,
    points: input.points,
  };
}

const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const rubles = (value: number) => format.format(value) + ' ₽';
