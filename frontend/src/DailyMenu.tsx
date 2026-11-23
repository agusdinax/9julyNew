import { useEffect } from 'react';
import {
  TodayMenu,
  menuCategories,
  menuDate,
  ResourceState,
  useResource,
  type WeeklyMenu,
} from '@9julio/ui';
export default function DailyMenu() {
  const resource = useResource<{ today: string; menu: WeeklyMenu | null }>('/public/menu');
  useEffect(() => {
    const refresh = () => {
      void resource.reload();
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [resource.reload]);
  const menu = resource.data?.menu;
  return (
    <section id="menu-del-dia" className="daily-menu-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">COCINA DE TODOS LOS DÍAS</span>
          <h2>Menú del día</h2>
        </div>
        <p>El almuerzo de hoy y las opciones de la semana.</p>
      </div>
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {resource.data && !menu && <p>Pronto vamos a publicar el menú de esta semana.</p>}
      {menu && (
        <>
          <p className="daily-menu-dates">
            Del {menuDate(menu.days[0].date)} al {menuDate(menu.days[5].date)}
          </p>
          <TodayMenu menu={menu} today={resource.data!.today} />
          <div className="weekly-menu-days" role="region" aria-label="Menú semanal">
            {menu.days.map((day) => (
              <details key={day.date} open={day.date === resource.data?.today}>
                <summary>{menuDate(day.date)}</summary>
                {day.closed ? (
                  <p>{day.closedLabel}</p>
                ) : (
                  <dl>
                    {Object.entries(menuCategories).map(([key, label]) => (
                      <div key={key}>
                        <dt>{label}</dt>
                        <dd>{day[key as keyof typeof menuCategories] || 'A confirmar'}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </details>
            ))}
          </div>
          <div className="daily-menu-table" role="region" aria-label="Menú semanal" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Opciones</th>
                  {menu.days.map((d) => (
                    <th
                      scope="col"
                      key={d.date}
                      className={d.date === resource.data?.today ? 'is-today' : ''}
                    >
                      {menuDate(d.date)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(menuCategories).map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    {menu.days.map((d) => (
                      <td
                        key={d.date}
                        className={d.date === resource.data?.today ? 'is-today' : ''}
                      >
                        {d.closed
                          ? d.closedLabel
                          : d[key as keyof typeof menuCategories] || 'A confirmar'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
