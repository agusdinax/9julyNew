import { useEffect } from 'react';
import { Chip } from '@mui/material';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import { useResource } from '@9julio/ui';
import ConfigurationCatalog, { type ConfigurationOption } from './ConfigurationCatalog';
export type PaymentMethod = ConfigurationOption & {
  discountEnabled?: boolean;
  discountPercent?: number;
  discountPedidosYa?: boolean;
};
export function paymentDiscount(method?: PaymentMethod, channel = 'LOCAL') {
  return method?.active &&
    !method.deleted &&
    method.discountEnabled &&
    (channel !== 'PEDIDOS_YA' || method.discountPedidosYa)
    ? method.discountPercent || 0
    : 0;
}
export function discountAmount(subtotal: number, percent: number) {
  return Math.round((subtotal * Math.round(percent * 100)) / 10000);
}
export function usePayments() {
  const resource = useResource<PaymentMethod[]>('/payment-methods');
  useEffect(() => {
    const refresh = () => {
      void resource.reload();
    };
    window.addEventListener('payment-methods-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('payment-methods-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [resource.reload]);
  return resource;
}
export function PaymentPill({ code, methods }: { code: string; methods: PaymentMethod[] }) {
  const index = methods.findIndex((m) => m.code === code);
  const colors = ['success', 'info', 'secondary', 'warning', 'primary'] as const;
  return (
    <Chip
      size="small"
      label={methods[index]?.label || code}
      color={colors[Math.max(0, index) % colors.length]}
    />
  );
}
export default function PaymentMethods() {
  return (
    <ConfigurationCatalog
      endpoint="/payment-methods"
      title="Medios de pago"
      singular="medio de pago"
      description="Agregá, editá o eliminá las formas de cobro y pago."
      footnote="Deshabilitar permite volver a usar la opción después. Eliminar conserva las referencias históricas. Solo efectivo modifica el arqueo."
      maxLength={40}
      icon={<PaymentsOutlined />}
    />
  );
}
