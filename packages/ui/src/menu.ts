export type MenuDay = {
  date: string;
  closed: boolean;
  closedLabel: string;
  sandwiches: string;
  caloric: string;
  light: string;
};
export type WeeklyMenu = {
  weekStart: string;
  revision: number;
  published: boolean;
  days: MenuDay[];
  vegetarian: string;
  salads: string;
  notes: string;
};
export const menuCategories = {
  sandwiches: 'Sándwiches',
  caloric: 'Calórico',
  light: 'Light',
} as const;
export const menuDate = (date: string) =>
  new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
export function currentMenuWeek() {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return menuWeekOf(today);
}
export function menuWeekOf(value: string) {
  const d = new Date(`${value}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
