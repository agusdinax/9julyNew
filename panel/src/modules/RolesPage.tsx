import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  IconButton,
  Tooltip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  TextField,
} from '@mui/material';
import {
  api,
  useResource,
  ResourceState,
  accessLabels,
  roleLabels,
  type AccessRole,
} from '@9julio/ui';
import AdminPanelSettingsOutlined from '@mui/icons-material/AdminPanelSettingsOutlined';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import EditOutlined from '@mui/icons-material/EditOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import Add from '@mui/icons-material/Add';
import { useTimedNotice } from './useTimedNotice';
export default function RolesPage() {
  const resource = useResource<AccessRole[]>('/roles');
  const [editing, setEditing] = useState<AccessRole | null>(null);
  const [removing, setRemoving] = useState<AccessRole | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [zones, setZones] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useTimedNotice<string>('');
  function edit(role: AccessRole | null) {
    setEditing(role);
    setName(role?.name || newName);
    setPermissions(role?.permissions || []);
    setZones(role?.zones || []);
    setError('');
    setOpen(true);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(editing ? `/roles/${editing._id}` : '/roles', {
        method: editing ? 'PATCH' : 'POST',
        body: { name, permissions, zones },
      });
      setOpen(false);
      if (!editing) setNewName('');
      setNotice(
        editing
          ? 'Rol actualizado. Los accesos se aplican a todos sus usuarios.'
          : 'Rol creado. Ya podés asignarlo a las personas desde Equipo.',
      );
      await resource.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function removeRole() {
    if (!removing || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/roles/${removing._id}`, { method: 'DELETE' });
      setRemoving(null);
      setNotice('Rol eliminado. Ya no está disponible para asignar a usuarios.');
      await resource.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="surface configuration-card">
      <header className="configuration-card-heading">
        <span className="configuration-icon">
          <AdminPanelSettingsOutlined />
        </span>
        <h2>Roles y accesos</h2>
        <p>Organizá las vistas y áreas disponibles para cada rol del equipo.</p>
        {resource.data && (
          <span className="configuration-count">
            {resource.data.filter((role) => !role.locked).length} editables · {resource.data.length}{' '}
            en total
          </span>
        )}
      </header>
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      <div className="configuration-list">
        {resource.data?.map((role) => (
          <div className="configuration-row" key={role._id}>
            <div className="configuration-item-name">
              <strong>{role.name}</strong>
              <span>
                {role.locked
                  ? 'Preconfigurado · acceso completo'
                  : `${role.permissions.length} vistas · ${role.zones.length} áreas`}
              </span>
              {!role.locked && (
                <small className="configuration-item-detail">
                  {role.permissions
                    .map((key) => accessLabels[key as keyof typeof accessLabels])
                    .join(' · ') || 'Sin vistas habilitadas'}
                </small>
              )}
            </div>
            <div className="configuration-item-actions">
              {role.locked ? (
                <Tooltip title="Administrador preconfigurado. Sus permisos no se pueden modificar.">
                  <span className="configuration-locked" aria-label="Rol administrador protegido">
                    <LockOutlined fontSize="small" />
                  </span>
                </Tooltip>
              ) : (
                <>
                  <Tooltip title="Editar rol y permisos">
                    <span>
                      <IconButton
                        disabled={busy}
                        aria-label={`Editar ${role.name}`}
                        onClick={() => edit(role)}
                      >
                        <EditOutlined fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title="Eliminar rol">
                    <span>
                      <IconButton
                        disabled={busy}
                        aria-label={`Eliminar ${role.name}`}
                        onClick={() => {
                          setError('');
                          setRemoving(role);
                        }}
                      >
                        <DeleteOutline fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <form
        className="actions configuration-add-form"
        onSubmit={(event) => {
          event.preventDefault();
          edit(null);
        }}
      >
        <TextField
          size="small"
          label="Nuevo rol"
          value={newName}
          disabled={busy || open}
          onChange={(event) => setNewName(event.target.value)}
          inputProps={{ maxLength: 80 }}
        />
        <Button
          startIcon={<Add />}
          type="submit"
          variant="contained"
          disabled={busy || !resource.data}
        >
          Agregar
        </Button>
      </form>
      <p className="configuration-footnote">
        Asigná los roles desde Equipo. Solo el administrador puede consultar el detalle y los
        totales de caja.
      </p>
      <Dialog open={!!removing} onClose={() => !busy && setRemoving(null)} fullWidth maxWidth="xs">
        <DialogTitle>Eliminar rol</DialogTitle>
        <DialogContent>
          <p>
            ¿Eliminar <strong>{removing?.name}</strong>?
          </p>
          <p>
            Dejará de aparecer en Configuración y en la selección de roles. Si tiene usuarios
            asignados, primero reasignalos desde Equipo.
          </p>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setRemoving(null)}>
            Cancelar
          </Button>
          <Button disabled={busy} variant="contained" color="error" onClick={removeRole}>
            Eliminar
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={save}>
          <DialogTitle>{editing ? 'Editar rol' : 'Crear rol'}</DialogTitle>
          <DialogContent className="form-stack configuration-role-form">
            <TextField
              autoFocus
              required
              label="Nombre del rol"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
              inputProps={{ minLength: 2, maxLength: 80 }}
              placeholder="Por ejemplo: Encargado de producción"
            />
            <fieldset className="configuration-permissions" disabled={busy}>
              <legend>Vistas y funcionalidades</legend>
              {Object.entries(accessLabels).map(([key, label]) => (
                <FormControlLabel
                  key={key}
                  label={label}
                  control={
                    <Checkbox
                      checked={permissions.includes(key)}
                      onChange={(_, checked) =>
                        setPermissions(
                          checked ? [...permissions, key] : permissions.filter((p) => p !== key),
                        )
                      }
                    />
                  }
                />
              ))}
            </fieldset>
            <fieldset className="configuration-permissions" disabled={busy}>
              <legend>Áreas de pedidos y proveedores</legend>
              {Object.entries(roleLabels).map(([key, label]) => (
                <FormControlLabel
                  key={key}
                  label={label}
                  control={
                    <Checkbox
                      checked={zones.includes(key)}
                      onChange={(_, checked) =>
                        setZones(checked ? [...zones, key] : zones.filter((z) => z !== key))
                      }
                    />
                  }
                />
              ))}
            </fieldset>
            <Alert severity="info">
              Los cambios afectan a todas las personas con este rol. Operar caja permite registrar
              operaciones; el detalle de ventas, los totales y los reportes quedan reservados al
              administrador.
            </Alert>
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={busy} variant="contained" type="submit">
              {busy ? 'Guardando…' : 'Guardar rol'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </section>
  );
}
