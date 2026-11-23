const defaultLabels: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
};

export function paymentLabel(code: string, configuredLabel?: string) {
  const label = configuredLabel?.trim();
  return label && label !== code ? label : defaultLabels[code] || label || code;
}
