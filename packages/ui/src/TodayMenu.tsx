import { menuCategories, menuDate, type WeeklyMenu } from './menu';
export function TodayMenu({ menu, today }: { menu: WeeklyMenu | null; today: string }) {
  const day = menu?.days.find((d) => d.date === today);
  return (
    <div className="daily-menu-today">
      <span className="eyebrow">HOY</span>
      <h3>{menuDate(today)}</h3>
      {!menu ? (
        <p>No hay menú publicado para esta semana.</p>
      ) : !day ? (
        <p>No hay menú programado para hoy.</p>
      ) : day.closed ? (
        <p>{day.closedLabel}</p>
      ) : (
        <>
          <div className="daily-menu-today-options">
            {Object.entries(menuCategories).map(([key, label]) => (
              <div key={key}>
                <strong>{label}</strong>
                <p>{day[key as keyof typeof menuCategories] || 'A confirmar'}</p>
              </div>
            ))}
          </div>
          {(menu.vegetarian || menu.salads) && (
            <div className="daily-menu-today-options">
              {menu.vegetarian && (
                <div>
                  <strong>Opciones vegetarianas</strong>
                  <p>{menu.vegetarian}</p>
                </div>
              )}
              {menu.salads && (
                <div>
                  <strong>Opciones de ensaladas</strong>
                  <p>{menu.salads}</p>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {menu?.notes && <p>{menu.notes}</p>}
    </div>
  );
}
