import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import { Chip } from '@mui/material';
import { useResource } from '@9julio/ui';
import ConfigurationCatalog, { type ConfigurationOption } from './ConfigurationCatalog';
export function useExpenseCategories() {
  return useResource<ConfigurationOption[]>('/expense-categories');
}
export function ExpenseCategoryPill({
  code,
  categories,
}: {
  code: string;
  categories: ConfigurationOption[];
}) {
  const index = categories.findIndex((category) => category.code === code);
  const colors = ['secondary', 'warning', 'info', 'success', 'primary', 'error'] as const;
  return (
    <Chip
      size="small"
      label={categories[index]?.label || code}
      color={colors[Math.max(0, index) % colors.length]}
    />
  );
}
export default function ExpenseCategories() {
  return (
    <ConfigurationCatalog
      endpoint="/expense-categories"
      title="Tipos de gasto"
      singular="tipo de gasto"
      description="Agregá, editá o eliminá las categorías para registrar gastos."
      footnote="Deshabilitar permite volver a usar la opción después. Eliminar conserva las referencias históricas."
      maxLength={60}
      icon={<CategoryOutlined />}
    />
  );
}
