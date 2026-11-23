import { useTimedNotice } from './useTimedNotice';
import { useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Tooltip,
  MenuItem,
  Switch,
  TextField,
} from '@mui/material';
import { printPriceList } from './priceListPrint';
import Add from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import Close from '@mui/icons-material/Close';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import { optimizeProductImage } from './productImages';
import {
  api,
  Empty,
  money,
  PageTitle,
  ResourceState,
  toCents,
  useResource,
  type Product,
  type StoreSettings,
} from '@9julio/ui';
const blank: Omit<Product, '_id'> = {
  name: '',
  description: '',
  category: 'Panes',
  priceCents: 0,
  unit: 'unidad',
  active: true,
  webVisible: true,
  featured: false,
};
export default function ProductsPage({ admin }: { admin: boolean }) {
  const resource = useResource<Product[]>('/products');
  const settings = useResource<{ settings: StoreSettings }>('/public/catalog');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [processing, setProcessing] = useState(false);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [editing, setEditing] = useState<Product | Omit<Product, '_id'> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useTimedNotice<string>('');
  function edit(product: Product | Omit<Product, '_id'>) {
    setEditing(product);
    setImages(product.images || []);
    setError('');
  }
  async function addImages(files: File[]) {
    if (images.length + files.length > 6) {
      setError('Podés cargar hasta 6 fotos por producto.');
      return;
    }
    setProcessing(true);
    setError('');
    try {
      const prepared: string[] = [];
      for (const file of files) prepared.push(await optimizeProductImage(file));
      setImages((current) => [...current, ...prepared]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProcessing(false);
    }
  }
  async function changeProduct(product: Product, remove = false) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/products/${product._id}${remove ? '' : '/status'}`, {
        method: remove ? 'DELETE' : 'PATCH',
        ...(remove ? {} : { body: { active: !product.active } }),
      });
      setDeleting(null);
      setMessage(
        remove
          ? 'Producto eliminado del catálogo. Se conserva el historial de ventas y pedidos.'
          : 'Disponibilidad actualizada.',
      );
      await resource.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || processing || busy) return;
    const f = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const body = {
        name: f.get('name'),
        description: f.get('description'),
        category: f.get('category'),
        priceCents: toCents(String(f.get('price'))),
        unit: f.get('unit'),
        active: f.get('active') === 'on',
        webVisible: f.get('webVisible') === 'on',
        featured: f.get('featured') === 'on',
        images,
      };
      await api('/products' + ('_id' in editing ? `/${editing._id}` : ''), {
        method: '_id' in editing ? 'PUT' : 'POST',
        body,
      });
      setEditing(null);
      setMessage('Producto guardado. El catálogo web ya refleja los cambios.');
      await resource.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const normalizeSearch = (value: string) =>
    value
      .trim()
      .toLocaleLowerCase('es')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const filtered = (resource.data || [])
    .filter(
      (product) =>
        (!category || product.category === category) &&
        (status === 'all' || product.active === (status === 'active')) &&
        normalizeSearch(product.name).includes(normalizeSearch(appliedSearch)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const filterSummary = [
    category || 'Todas las categorías',
    status === 'all' ? 'Todos los estados' : status === 'active' ? 'Activos' : 'Inactivos',
    appliedSearch ? `Búsqueda por nombre: ${appliedSearch}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  function clearSearch() {
    setSearch('');
    setAppliedSearch('');
  }
  return (
    <>
      <PageTitle
        eyebrow="CATÁLOGO"
        title="Productos y precios"
        description="Un único listado para el mostrador y tu sitio web."
        action={
          <div className="actions">
            <Button
              variant="outlined"
              startIcon={<PrintOutlined />}
              disabled={resource.loading || !!resource.error || !filtered.length}
              onClick={() => {
                try {
                  printPriceList(
                    filtered,
                    filterSummary,
                    settings.data?.settings.businessName || '9 de Julio · Confitería y Panadería',
                  );
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Imprimir listado
            </Button>
            {admin && (
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={() => {
                  edit(blank);
                }}
              >
                Nuevo producto
              </Button>
            )}
          </div>
        }
      />
      {message && (
        <Alert severity="success" onClose={() => setMessage('')}>
          {message}
        </Alert>
      )}
      {error && !editing && !deleting && (
        <Alert severity="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      <section className="surface price-list">
        <form
          className="surface-heading price-list-search-form"
          role="search"
          aria-label="Buscar productos"
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedSearch(search.trim());
          }}
        >
          <TextField
            label="Buscar por nombre"
            placeholder="Nombre del producto"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="price-list-search"
            size="small"
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  {(search || appliedSearch) && (
                    <Tooltip title="Limpiar búsqueda">
                      <IconButton size="small" aria-label="Limpiar búsqueda" onClick={clearSearch}>
                        <Close fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                  <Tooltip title="Buscar">
                    <IconButton
                      type="submit"
                      size="small"
                      color="primary"
                      aria-label="Buscar productos por nombre"
                    >
                      <SearchOutlined fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </InputAdornment>
              ),
            }}
          />
        </form>
        <div className="product-pill-filters">
          <div className="product-filter-group" role="group" aria-label="Filtrar por categoría">
            <span className="product-filter-label">Categoría</span>
            <div className="product-filter-options">
              {[
                { value: '', label: 'Todas' },
                ...[...new Set(resource.data?.map((p) => p.category) || [])]
                  .sort((a, b) => a.localeCompare(b, 'es'))
                  .map((value) => ({ value, label: value })),
              ].map((option) => (
                <Button
                  key={option.value}
                  size="small"
                  className="product-filter-pill"
                  variant={category === option.value ? 'contained' : 'outlined'}
                  aria-pressed={category === option.value}
                  onClick={() => setCategory(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="product-filter-bottom">
            <div className="product-filter-group" role="group" aria-label="Filtrar por estado">
              <span className="product-filter-label">Estado</span>
              <div className="product-filter-options">
                {[
                  { value: 'all', label: 'Todos' },
                  { value: 'active', label: 'Activos' },
                  { value: 'inactive', label: 'Inactivos' },
                ].map((option) => (
                  <Button
                    key={option.value}
                    size="small"
                    className="product-filter-pill"
                    variant={status === option.value ? 'contained' : 'outlined'}
                    aria-pressed={status === option.value}
                    onClick={() => setStatus(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>
            <Button
              size="small"
              disabled={!search && !appliedSearch && !category && status === 'all'}
              onClick={() => {
                clearSearch();
                setCategory('');
                setStatus('all');
              }}
            >
              Limpiar filtros
            </Button>
          </div>
        </div>
        <div className="price-list-summary">
          <span role="status" aria-live="polite">
            <strong>{filtered.length}</strong> de {resource.data?.length || 0} productos
            {appliedSearch && (
              <>
                {' '}
                · Nombre: <strong>{appliedSearch}</strong>
              </>
            )}
          </span>
          <span className="muted">
            Precios en ARS · Orden alfabético · Se imprime el listado mostrado
          </span>
        </div>
        <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Unidad de venta</th>
                <th className="price-list-amount">Precio (ARS)</th>
                <th>Venta</th>
                <th>Web</th>
                {admin && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p._id}>
                  <td>
                    <strong>{p.name}</strong>
                    <small className="table-description">{p.description}</small>
                  </td>
                  <td>{p.category}</td>
                  <td>{p.unit}</td>
                  <td className="price price-list-amount">{money(p.priceCents)}</td>
                  <td>
                    <Chip
                      size="small"
                      label={p.active ? 'Disponible' : 'No disponible'}
                      color={p.active ? 'success' : 'default'}
                      variant="outlined"
                    />
                  </td>
                  <td>
                    <Chip
                      size="small"
                      label={
                        p.webVisible !== false
                          ? p.active
                            ? 'Visible'
                            : 'Visible al habilitar venta'
                          : 'Oculto'
                      }
                      variant="outlined"
                    />
                  </td>
                  {admin && (
                    <td className="price-list-actions">
                      <div className="price-list-row-actions">
                        <Tooltip title="Editar producto">
                          <span>
                            <IconButton
                              size="small"
                              disabled={busy}
                              aria-label={`Editar ${p.name}`}
                              onClick={() => edit(p)}
                            >
                              <EditOutlined fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title={p.active ? 'Desactivar producto' : 'Activar producto'}>
                          <span>
                            <Switch
                              size="small"
                              disabled={busy}
                              checked={p.active}
                              inputProps={{
                                'aria-label': `${p.active ? 'Desactivar' : 'Activar'} ${p.name}`,
                              }}
                              onChange={() => changeProduct(p)}
                            />
                          </span>
                        </Tooltip>
                        <Tooltip title="Eliminar producto">
                          <span>
                            <IconButton
                              size="small"
                              color="error"
                              disabled={busy}
                              aria-label={`Eliminar ${p.name}`}
                              onClick={() => {
                                setDeleting(p);
                                setError('');
                              }}
                            >
                              <DeleteOutline fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!resource.loading && !resource.error && !filtered.length && (
          <Empty>No hay productos que coincidan.</Empty>
        )}
      </section>
      <Dialog
        open={!!editing}
        onClose={() => !busy && !processing && setEditing(null)}
        fullWidth
        maxWidth="sm"
      >
        <form onSubmit={save}>
          <DialogTitle>
            {editing && '_id' in editing ? 'Editar producto' : 'Nuevo producto'}
          </DialogTitle>
          <DialogContent className="form-stack">
            {editing && (
              <>
                <TextField
                  autoFocus
                  label="Nombre"
                  name="name"
                  defaultValue={editing.name}
                  required
                  inputProps={{ maxLength: 100, minLength: 2 }}
                />
                <TextField
                  label="Descripción"
                  name="description"
                  defaultValue={editing.description}
                  multiline
                  rows={2}
                  inputProps={{ maxLength: 500 }}
                />
                <div className="form-row">
                  <TextField
                    label="Categoría"
                    name="category"
                    defaultValue={editing.category}
                    required
                    inputProps={{ minLength: 2, maxLength: 60 }}
                  />
                  <TextField select label="Unidad de venta" name="unit" defaultValue={editing.unit}>
                    {['unidad', 'docena', 'kg'].map((u) => (
                      <MenuItem key={u} value={u}>
                        {u}
                      </MenuItem>
                    ))}
                  </TextField>
                </div>
                <TextField
                  label="Precio (ARS)"
                  name="price"
                  defaultValue={editing.priceCents / 100}
                  type="number"
                  required
                  inputProps={{ min: 0, max: 1000000, step: 0.01 }}
                />
                <FormControlLabel
                  control={<Switch name="active" defaultChecked={editing.active} />}
                  label="Disponible para vender"
                />
                <FormControlLabel
                  control={
                    <Switch name="webVisible" defaultChecked={editing.webVisible !== false} />
                  }
                  label="Visible en la web"
                />
                <FormControlLabel
                  control={<Switch name="featured" defaultChecked={editing.featured} />}
                  label="Destacar como favorito"
                />
                <section aria-label="Fotos del producto">
                  <strong>Fotos para la web ({images.length}/6)</strong>
                  <p className="muted">
                    JPG, PNG o WebP. Se optimizan automáticamente a un máximo de 250 KB por foto. La
                    primera es la portada.
                  </p>
                  <Button
                    component="label"
                    variant="outlined"
                    disabled={busy || processing || images.length >= 6}
                  >
                    {processing ? 'Optimizando fotos…' : 'Agregar fotos'}
                    <input
                      hidden
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={busy || processing || images.length >= 6}
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        void addImages(files);
                      }}
                    />
                  </Button>
                  <div className="product-image-editor">
                    {images.map((image, index) => (
                      <div key={`${index}-${image.slice(-24)}`}>
                        <img
                          src={
                            image.startsWith('data:')
                              ? image
                              : `/api/products/${'_id' in editing ? editing._id : ''}/images/${image}`
                          }
                          alt={`Foto ${index + 1}`}
                        />
                        <small>{index === 0 ? 'Portada' : `Foto ${index + 1}`}</small>
                        <Button
                          size="small"
                          disabled={busy || processing || index === 0}
                          onClick={() =>
                            setImages((items) => [
                              items[index],
                              ...items.filter((_, i) => i !== index),
                            ])
                          }
                        >
                          Usar de portada
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          disabled={busy || processing}
                          onClick={() => setImages((items) => items.filter((_, i) => i !== index))}
                        >
                          Quitar
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>
                {error && <Alert severity="error">{error}</Alert>}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy || processing} onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy || processing}>
              {busy ? 'Guardando…' : 'Guardar producto'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      <Dialog open={!!deleting} onClose={() => !busy && setDeleting(null)}>
        <DialogTitle>Eliminar producto</DialogTitle>
        <DialogContent>
          ¿Eliminar «{deleting?.name}» del catálogo? Se quitarán sus fotos. Las ventas y pedidos
          históricos se conservan. Esta acción no se puede deshacer.
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setDeleting(null)}>
            Cancelar
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={busy}
            onClick={() => deleting && changeProduct(deleting, true)}
          >
            {busy ? 'Eliminando…' : 'Eliminar producto'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
