import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Button, IconButton } from '@mui/material';
import Refresh from '@mui/icons-material/Refresh';
import { TodayMenu, useResource, ResourceState, type WeeklyMenu } from '@9julio/ui';
export default function TodayMenuSummary() {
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
  return (
    <section className="surface today-menu-summary">
      <div className="surface-heading">
        <div>
          <h2>Menú del día</h2>
          <span className="muted">Las opciones de hoy publicadas en la web</span>
        </div>
        <div className="actions">
          <IconButton aria-label="Actualizar menú de hoy" onClick={() => void resource.reload()}>
            <Refresh />
          </IconButton>
          <Button component={Link} to="/menu-del-dia">
            Planificar semanas
          </Button>
        </div>
      </div>
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {resource.data && <TodayMenu {...resource.data} />}
    </section>
  );
}
