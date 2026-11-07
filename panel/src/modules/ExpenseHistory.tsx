import { useState } from 'react';
import { MenuItem, TextField } from '@mui/material';
import { dateTime, Empty, money, ResourceState, useResource, type Expense } from '@9julio/ui';
import { expenseCategories, paymentLabels } from './ExpenseDialog';
export default function ExpenseHistory() {
  const resource = useResource<Expense[]>('/cash/expenses');
  const [category, setCategory] = useState('ALL');
  const entries = resource.data?.filter((e) => category === 'ALL' || e.category === category) || [];
  return (
    <section className="surface">
      <div className="surface-heading">
        <div>
          <h2>Gastos y pagos a proveedores</h2>
          <span className="muted">Últimos 500 registros · incluye cajas cerradas</span>
        </div>
        <TextField
          select
          label="Tipo de gasto"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{ maxWidth: 240 }}
        >
          <MenuItem value="ALL">Todos</MenuItem>
          {Object.entries(expenseCategories).map(([value, label]) => (
            <MenuItem key={value} value={value}>
              {label}
            </MenuItem>
          ))}
        </TextField>
      </div>
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Tipo</th>
              <th>Descripción / proveedor</th>
              <th>Registrado por</th>
              <th>Medio</th>
              <th>Monto</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e._id}>
                <td>{e.businessDate || dateTime(e.createdAt)}</td>
                <td>{expenseCategories[e.category]}</td>
                <td className="expense-description">{e.description}</td>
                <td>{e.createdBy?.name || 'Usuario'}</td>
                <td>{paymentLabels[e.paymentMethod]}</td>
                <td>{money(e.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!resource.loading && !entries.length && <Empty>No hay gastos para este filtro.</Empty>}
    </section>
  );
}
