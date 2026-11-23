import { PaymentPill, usePayments } from './PaymentMethods';
import { useState } from 'react';
import { Button, MenuItem, TextField } from '@mui/material';
import { dateTime, Empty, money, ResourceState, type Expense } from '@9julio/ui';
import { ExpenseCategoryPill, useExpenseCategories } from './ExpenseCategories';
import ExpenseDialog from './ExpenseDialog';
export default function ExpenseHistory({
  expenses,
  editable,
  onSaved,
}: {
  expenses: Expense[];
  editable: boolean;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState<Expense | null>(null);
  const methods = usePayments();
  const categories = useExpenseCategories();
  const expenseCategories = Object.fromEntries(
    (categories.data || []).map((c) => [c.code, c.label]),
  );
  const [category, setCategory] = useState('ALL');
  const entries = expenses.filter((e) => category === 'ALL' || e.category === category) || [];
  return (
    <section className="surface">
      <div className="surface-heading">
        <div>
          <h2>Gastos y pagos del turno</h2>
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
      <ResourceState
        loading={categories.loading}
        error={categories.error}
        retry={categories.reload}
      />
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
              {editable && <th>Acción</th>}
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e._id}>
                <td>{e.businessDate || dateTime(e.createdAt)}</td>
                <td>
                  <ExpenseCategoryPill code={e.category} categories={categories.data || []} />
                </td>
                <td className="expense-description">{e.description}</td>
                <td>{e.createdBy?.name || 'Usuario'}</td>
                <td>
                  <PaymentPill code={e.paymentMethod} methods={methods.data || []} />
                </td>
                <td>{money(e.amountCents)}</td>
                {editable && (
                  <td>
                    <Button onClick={() => setEditing(e)}>Editar gasto</Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!entries.length && <Empty>No hay gastos para este filtro.</Empty>}
      {editable && editing && (
        <ExpenseDialog expense={editing} onClose={() => setEditing(null)} onSaved={onSaved} />
      )}
    </section>
  );
}
