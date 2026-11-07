import { useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
} from '@mui/material';
import { api, PageTitle, ResourceState, useResource, roleLabels, type User } from '@9julio/ui';
export default function UsersPage({ currentId }: { currentId: string }) {
  const resource = useResource<User[]>('/users');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/users', {
        method: 'POST',
        body: Object.fromEntries(new FormData(e.currentTarget)),
      });
      setOpen(false);
      await resource.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(u: User) {
    setBusy(true);
    setError('');
    try {
      await api(`/users/${u._id}`, { method: 'PATCH', body: { active: !u.active } });
      await resource.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="ACCESOS"
        title="Tu equipo"
        description="Cada persona con su cuenta, cada operación con su responsable."
        action={
          <Button
            variant="contained"
            onClick={() => {
              setOpen(true);
              setError('');
            }}
          >
            Agregar persona
          </Button>
        }
      />
      {error && !open && <Alert severity="error">{error}</Alert>}
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      <section className="surface table-scroll">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Email</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            {resource.data?.map((u) => (
              <tr key={u._id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{roleLabels[u.role]}</td>
                <td>
                  <Chip size="small" label={u.active ? 'Activo' : 'Desactivado'} />
                </td>
                <td>
                  <Button disabled={busy || u._id === currentId} onClick={() => toggle(u)}>
                    {u.active ? 'Desactivar' : 'Activar'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={create}>
          <DialogTitle>Agregar persona</DialogTitle>
          <DialogContent className="form-stack">
            <TextField
              label="Nombre"
              name="name"
              required
              inputProps={{ minLength: 2, maxLength: 100 }}
            />
            <TextField label="Email" name="email" type="email" required autoComplete="off" />
            <TextField
              label="Contraseña inicial"
              name="password"
              type="password"
              required
              autoComplete="new-password"
              helperText="Entre 12 y 72 caracteres. Compartila por un canal seguro."
              inputProps={{ minLength: 12, maxLength: 72 }}
            />
            <TextField select label="Rol" name="role" defaultValue="MOSTRADOR">
              {Object.entries(roleLabels).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              Crear cuenta
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
