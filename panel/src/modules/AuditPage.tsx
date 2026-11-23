import { dateTime, Empty, PageTitle, ResourceState, useResource } from '@9julio/ui';
type Audit = {
  _id: string;
  createdAt: string;
  actorId: { name: string } | null;
  action: string;
  targetId: string;
};
const labels: Record<string, string> = {
  EXPENSE_CREATED: 'Gasto registrado',
  CASH_OPENED: 'Apertura de caja',
  CASH_CLOSED: 'Cierre de caja',
  SALE_UPDATED: 'Venta editada',
  SALE_CREATED: 'Venta registrada',
  PRODUCT_CREATED: 'Producto creado',
  PRODUCT_UPDATED: 'Producto editado',
  SETTINGS_UPDATED: 'Contenido web editado',
  USER_PASSWORD_CHANGED: 'Contraseña de usuario cambiada',
  USER_CREATED: 'Usuario creado',
  USER_UPDATED: 'Acceso de usuario modificado',
  ORDER_STATUS_CHANGED: 'Estado de pedido modificado',
  INQUIRY_UPDATED: 'Consulta actualizada',
};
export default function AuditPage() {
  const resource = useResource<Audit[]>('/audit');
  return (
    <>
      <PageTitle
        eyebrow="TRAZABILIDAD"
        title="Actividad del comercio"
        description="Últimos 100 movimientos realizados por el equipo."
      />
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      <section className="surface table-scroll">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Persona</th>
              <th>Acción</th>
              <th>Referencia</th>
            </tr>
          </thead>
          <tbody>
            {resource.data?.map((a) => (
              <tr key={a._id}>
                <td>{dateTime(a.createdAt)}</td>
                <td>{a.actorId?.name || 'Sistema'}</td>
                <td>{labels[a.action] || a.action}</td>
                <td>{a.targetId.slice(-8)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!resource.data?.length && (
          <Empty>Las operaciones del equipo se registran automáticamente.</Empty>
        )}
      </section>
    </>
  );
}
