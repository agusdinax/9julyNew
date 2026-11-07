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
  MenuItem,
  Switch,
  TextField,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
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
} from '@9julio/ui';
const blank: Omit<Product, '_id'> = {
  name: '',
  description: '',
  category: 'Panes',
  priceCents: 0,
  unit: 'unidad',
  active: true,
  featured: false,
};
export default function ProductsPage({ admin }: { admin: boolean }) {
  const resource = useResource<Product[]>('/products');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('all');
  const [images, setImages] = useState<string[]>([]);
  const [processing, setProcessing] = useState(false);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [editing, setEditing] = useState<Product | Omit<Product, '_id'> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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
  const filtered =
    resource.data?.filter(
      (p) =>
        (!category || p.category === category) &&
        (status === 'all' || p.active === (status === 'active')) &&
        `${p.name} ${p.category}`
          .toLocaleLowerCase('es')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .includes(
            search
              .trim()
              .toLocaleLowerCase('es')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, ''),
          ),
    ) || [];
  return (
    <>
      <PageTitle
        eyebrow="CATÁLOGO"
        title="Productos y precios"
        description="Un único listado para el mostrador y tu sitio web."
        action={
          <div className="actions">
            <Button variant="outlined" startIcon={<PrintOutlined />} onClick={() => window.print()}>
              Imprimir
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
      <section className="surface">
        <div className="surface-heading">
          <TextField
            label="Buscar por nombre o categoría"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: 360 }}
          />
          <span className="muted" role="status" aria-live="polite">
            {filtered.length} productos · ARS
          </span>
        </div>
        <div className="product-pill-filters">
          <div className="product-filter-group" role="group" aria-label="Filtrar por categoría">
            <span className="product-filter-label">Categoría</span>
            <div className="product-filter-options">
              {[
                { value: '', label: 'Todas' },
                ...[...new Set(resource.data?.map((p) => p.category) || [])]
                  .sort((a, b) => a.localeCompare(b, 'es'))
                  .map((c) => ({ value: c, label: c })),
              ].map((option) => (
                <Button
                  key={option.value}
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
              disabled={!search && !category && status === 'all'}
              onClick={() => {
                setSearch('');
                setCategory('');
                setStatus('all');
              }}
            >
              Limpiar filtros
            </Button>
          </div>
        </div>
        <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Unidad de venta</th>
                <th>Precio</th>
                <th>Web</th>
                {admin && <th>Acción</th>}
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
                  <td className="price">{money(p.priceCents)}</td>
                  <td>
                    <Chip
                      size="small"
                      label={p.active ? 'Visible' : 'Oculto'}
                      color={p.active ? 'success' : 'default'}
                      variant="outlined"
                    />
                  </td>
                  {admin && (
                    <td>
                      <Button
                        size="small"
                        disabled={busy}
                        onClick={() => {
                          edit(p);
                        }}
                      >
                        Editar
                      </Button>
                      <Button size="small" disabled={busy} onClick={() => changeProduct(p)}>
                        {p.active ? 'Desactivar' : 'Activar'}
                      </Button>
                      <Button
                        size="small"
                        color="error"
                        disabled={busy}
                        onClick={() => {
                          setDeleting(p);
                          setError('');
                        }}
                      >
                        Eliminar
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!resource.loading && !filtered.length && <Empty>No hay productos que coincidan.</Empty>}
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
                  label="Disponible para vender y visible en la web"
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
