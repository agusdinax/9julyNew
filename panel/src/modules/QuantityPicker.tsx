import { Button, TextField } from '@mui/material';

export default function QuantityPicker({
  unit,
  value,
  onChange,
  disabled = false,
  name,
}: {
  unit: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  name: string;
}) {
  const kg = unit === 'kg';
  const setGrams = (grams: number) =>
    onChange(Math.min(1000000, Math.max(1, Math.round(grams))) / 1000);
  return (
    <div className="quantity-picker">
      <TextField
        disabled={disabled}
        required
        label={kg ? `Peso de ${name} (kg)` : `Cantidad de ${name} (${unit})`}
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        inputProps={{ min: kg ? 0.001 : 1, max: 1000, step: kg ? 0.001 : 1 }}
      />
      {kg && (
        <>
          <div className="weight-presets" role="group" aria-label={`Elegir peso de ${name}`}>
            {[
              { g: 250, label: '¼ kg · 250 g' },
              { g: 500, label: '½ kg · 500 g' },
              { g: 750, label: '¾ kg · 750 g' },
              { g: 1000, label: '1 kg' },
            ].map((p) => (
              <Button
                key={p.g}
                size="small"
                variant={Math.round(value * 1000) === p.g ? 'contained' : 'outlined'}
                disabled={disabled}
                onClick={() => setGrams(p.g)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="weight-increments" role="group" aria-label={`Sumar peso a ${name}`}>
            <Button
              size="small"
              disabled={disabled || value <= 0.25}
              onClick={() => setGrams(value * 1000 - 250)}
            >
              −250 g
            </Button>
            {[250, 500, 1000].map((g) => (
              <Button
                key={g}
                size="small"
                disabled={disabled || value >= 1000}
                onClick={() => setGrams(value * 1000 + g)}
              >
                +{g === 1000 ? '1 kg' : `${g} g`}
              </Button>
            ))}
          </div>
          <small className="muted">
            Seleccionado:{' '}
            {new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(value)} kg ·{' '}
            {Math.round(value * 1000)} g
          </small>
        </>
      )}
    </div>
  );
}
