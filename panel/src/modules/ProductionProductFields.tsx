import { useState } from 'react';
import { Autocomplete, TextField, MenuItem } from '@mui/material';
import { ResourceState, useResource } from '@9julio/ui';

type Unit = 'unidad' | 'docena' | 'kg';
type Option = {
  id: string;
  name: string;
  source: 'product' | 'menu' | 'other';
  unit: Unit;
  category?: string;
};
const other: Option = { id: 'other', name: 'Otro producto', source: 'other', unit: 'unidad' };

export default function ProductionProductFields({
  initialDate,
  initialProduct = '',
  initialUnit = 'unidad',
}: {
  initialDate: string;
  initialProduct?: string;
  initialUnit?: Unit;
}) {
  const [date, setDate] = useState(initialDate);
  const [product, setProduct] = useState(initialProduct);
  const [unit, setUnit] = useState<Unit>(initialUnit);
  const [selected, setSelected] = useState<Option | null>(initialProduct ? other : null);
  const [search, setSearch] = useState(initialProduct ? other.name : '');
  const resource = useResource<{
    date: string;
    options: Option[];
  }>(`/production-orders/options${date ? `?date=${date}` : ''}`);
  const options = resource.data?.options || [];
  return (
    <>
      <TextField
        type="date"
        label="Fecha programada"
        name="scheduledDate"
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
          if (selected?.source === 'menu') {
            setSelected(null);
            setProduct('');
            setSearch('');
          }
        }}
        InputLabelProps={{ shrink: true }}
        helperText="El buscador incluye el menú de esta fecha. Sin fecha, se consulta el menú de hoy."
      />
      <ResourceState loading={false} error={resource.error} retry={resource.reload} />
      <Autocomplete
        options={[...options, other]}
        value={selected}
        inputValue={search}
        onInputChange={(_, value, reason) => {
          if (reason === 'reset') return;
          setSearch(value);
          if (reason === 'input') {
            setSelected(null);
            setProduct('');
          }
        }}
        loading={resource.loading}
        loadingText="Cargando productos y menú…"
        openText="Ver opciones"
        closeText="Cerrar opciones"
        clearText="Limpiar"
        getOptionLabel={(option) => option.name}
        getOptionKey={(option) => option.id}
        isOptionEqualToValue={(option, value) => option.id === value.id}
        filterOptions={(items, { inputValue }) => {
          const normalize = (text: string) =>
            text
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
          const search = normalize(inputValue.trim());
          return items.filter(
            (item) =>
              item.source === 'other' ||
              normalize(`${item.name} ${item.category || ''}`).includes(search),
          );
        }}
        onChange={(_, value) => {
          setSelected(value);
          setProduct(value?.source === 'other' ? '' : value?.name || '');
          setSearch(value?.name || '');
          if (value && value.source !== 'other') setUnit(value.unit);
        }}
        renderOption={(props, option) => {
          const { key, ...rest } = props;
          return (
            <li key={key} {...rest}>
              <div>
                <div>{option.name}</div>
                <small>
                  {option.source === 'product'
                    ? `${option.category || 'Productos'} · ${option.unit}`
                    : option.source === 'menu'
                      ? `Menú semanal · ${resource.data?.date || date}`
                      : 'Escribir un producto para este pedido'}
                </small>
              </div>
            </li>
          );
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Buscar producto o menú"
            required={!selected}
            helperText="Buscá por nombre o categoría, o elegí Otro producto."
          />
        )}
      />
      {!resource.loading &&
        resource.data &&
        !options.some((option) => option.source === 'menu') && (
          <small>
            No hay opciones del menú cargadas para esta fecha, o es un día sin servicio.
          </small>
        )}
      {selected?.source === 'other' ? (
        <TextField
          label="Otro producto o menú"
          value={product}
          onChange={(e) => setProduct(e.target.value)}
          required
          autoFocus
          inputProps={{ minLength: 2, maxLength: 650 }}
        />
      ) : null}
      <input type="hidden" name="product" value={product} />
      <TextField
        select
        label="Tipo de unidad"
        name="unit"
        value={unit}
        onChange={(e) => setUnit(e.target.value as Unit)}
        required
      >
        <MenuItem value="unidad">Unidad</MenuItem>
        <MenuItem value="docena">Docena</MenuItem>
        <MenuItem value="kg">Kilogramo (kg)</MenuItem>
      </TextField>
    </>
  );
}
