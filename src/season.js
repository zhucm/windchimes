const calendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric',
});

export function leafRedness(date = new Date()) {
  const parts = calendar.formatToParts(date);
  const month = Number(parts.find(part => part.type === 'month').value);
  const day = Number(parts.find(part => part.type === 'day').value);
  const current = Date.UTC(2000, month - 1, day);
  const springStart = Date.UTC(2000, 2, 1);
  const springEnd = Date.UTC(2000, 3, 15);
  const autumnStart = Date.UTC(2000, 8, 1);
  const autumnEnd = Date.UTC(2000, 10, 15);
  if (current < springStart || current >= autumnEnd) return 1;
  if (current < springEnd) return 1 - (current - springStart) / (springEnd - springStart);
  if (current <= autumnStart) return 0;
  return (current - autumnStart) / (autumnEnd - autumnStart);
}
