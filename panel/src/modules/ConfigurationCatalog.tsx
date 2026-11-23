import { useState, type ReactNode } from 'react';
import {
  Alert,
  Button,
  Switch,
  IconButton,
  Tooltip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from '@mui/material';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import Add from '@mui/icons-material/Add';
import { api, ResourceState, useResource } from '@9julio/ui';
import { useTimedNotice } from './useTimedNotice';
export type ConfigurationOption = {
  code: string;
  label: string;
  active: boolean;
  deleted?: boolean;
};
export default function ConfigurationCatalog({
  endpoint,
  title,
  singular,
  description,
  footnote,
  maxLength,
  icon,
}: {
  endpoint: string;
  title: string;
  singular: string;
  description: string;
  footnote: string;
  maxLength: number;
  icon: ReactNode;
}) {
  const resource = useResource<ConfigurationOption[]>(endpoint);
  const items = resource.data?.filter((item) => !item.deleted) || [];
  const [label, setLabel] = useState('');
  const [editing, setEditing] = useState<ConfigurationOption | null>(null);
  const [removing, setRemoving] = useState<ConfigurationOption | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useTimedNotice<string>('');
  async function save(body: { label?: string; active?: boolean }, code?: string, remove = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api(code ? `${endpoint}/${code}` : endpoint, {
        method: remove ? 'DELETE' : code ? 'PATCH' : 'POST',
        ...(remove ? {} : { body }),
      });
      if (!code) setLabel('');
      setEditing(null);
      setRemoving(null);
      setSuccess(
        remove ? 'Eliminado. Las operaciones anteriores se conservan.' : 'Cambios guardados.',
      );
      await resource.reload();
      if (endpoint === '/payment-methods')
        window.dispatchEvent(new Event('payment-methods-changed'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="surface configuration-card">
      <header className="configuration-card-heading">
        <span className="configuration-icon">{icon}</span>
        <h2>{title}</h2>
        <p>{description}</p>
        {resource.data && (
          <span className="configuration-count">
            {items.filter((item) => item.active).length} habilitados · {items.length} en total
          </span>
        )}
      </header>
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {error && !editing && !removing && <Alert severity="error">{error}</Alert>}
      {success && <Alert severity="success">{success}</Alert>}
      <div className="configuration-list">
        {items.map((item) => (
          <div className={`configuration-row${item.active ? '' : ' is-inactive'}`} key={item.code}>
            <div className="configuration-item-name">
              <strong>{item.label}</strong>
              <span>{item.active ? 'Disponible' : 'Deshabilitado'}</span>
            </div>
            <div className="configuration-item-actions">
              <Tooltip title="Editar nombre">
                <span>
                  <IconButton
                    disabled={busy}
                    aria-label={`Editar ${item.label}`}
                    onClick={() => {
                      setError('');
                      setEditing(item);
                      setEditLabel(item.label);
                    }}
                  >
                    <EditOutlined fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Eliminar">
                <span>
                  <IconButton
                    disabled={busy}
                    aria-label={`Eliminar ${item.label}`}
                    onClick={() => {
                      setError('');
                      setRemoving(item);
                    }}
                  >
                    <DeleteOutline fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Switch
                disabled={busy}
                checked={item.active}
                inputProps={{ 'aria-label': `Habilitar ${item.label}` }}
                onChange={(_, active) => save({ active }, item.code)}
              />
            </div>
          </div>
        ))}
      </div>
      <form
        className="actions configuration-add-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ label });
        }}
      >
        <TextField
          size="small"
          label={`Nuevo ${singular}`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          disabled={busy}
          required
          inputProps={{ minLength: 2, maxLength }}
        />
        <Button
          startIcon={<Add />}
          type="submit"
          variant="contained"
          disabled={busy || !resource.data || label.trim().length < 2}
        >
          Agregar
        </Button>
      </form>
      <p className="configuration-footnote">
        {footnote} Debe quedar al menos una opción habilitada.
      </p>
      <Dialog open={!!editing} onClose={() => !busy && setEditing(null)} fullWidth maxWidth="xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editing) void save({ label: editLabel }, editing.code);
          }}
        >
          <DialogTitle>Editar {singular}</DialogTitle>
          <DialogContent className="form-stack">
            <TextField
              autoFocus
              label="Nombre"
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
              disabled={busy}
              required
              inputProps={{ minLength: 2, maxLength }}
            />
            <p>El nuevo nombre también aparecerá en las operaciones anteriores.</p>
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={busy || editLabel.trim().length < 2}
            >
              Guardar cambios
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      <Dialog open={!!removing} onClose={() => !busy && setRemoving(null)} fullWidth maxWidth="xs">
        <DialogTitle>Eliminar {singular}</DialogTitle>
        <DialogContent>
          <p>
            ¿Eliminar <strong>{removing?.label}</strong>?
          </p>
          <p>
            Dejará de aparecer en Configuración y no se podrá elegir en nuevas operaciones. Los
            movimientos anteriores conservarán su referencia.
          </p>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setRemoving(null)}>
            Cancelar
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={busy}
            onClick={() => removing && save({}, removing.code, true)}
          >
            Eliminar
          </Button>
        </DialogActions>
      </Dialog>
    </section>
  );
}
