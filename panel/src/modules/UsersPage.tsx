import { useTimedNotice } from './useTimedNotice';
import { useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  InputAdornment,
  IconButton,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
} from '@mui/material';
import {
  api,
  PageTitle,
  ResourceState,
  useResource,
  roleLabels,
  type AccessRole,
  type User,
} from '@9julio/ui';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import Close from '@mui/icons-material/Close';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import KeyOutlined from '@mui/icons-material/KeyOutlined';
import PeopleOutline from '@mui/icons-material/PeopleOutline';
import '../team.css';
const searchText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
export default function UsersPage({ currentId }: { currentId: string }) {
  const resource = useResource<User[]>('/users');
  const roleResource = useResource<AccessRole[]>('/roles');
  const [passwordUser, setPasswordUser] = useState<User | null>(null);
  const [message, setMessage] = useTimedNotice<string>('');
  const [passwordError, setPasswordError] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [role, setRole] = useState<User['role']>('MOSTRADOR');
  const users = resource.data || [];
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean);
  const filtered = users.filter((user) => {
    const haystack = searchText(
      [user.name, user.username, user.email, user.roleName || roleLabels[user.role] || user.role]
        .filter(Boolean)
        .join(' '),
    );
    return (
      terms.every((term) => haystack.includes(term)) &&
      (!roleFilter || user.role === roleFilter) &&
      (statusFilter === 'all' || user.active === (statusFilter === 'active'))
    );
  });
  const filterRoles = [
    ...new Map(
      users.map((user) => [user.role, user.roleName || roleLabels[user.role] || user.role]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const hasFilters = !!query || !!roleFilter || statusFilter !== 'all';
  function clearFilters() {
    setQuery('');
    setRoleFilter('');
    setStatusFilter('all');
  }
  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!passwordUser || busy) return;
    const form = new FormData(e.currentTarget);
    const password = String(form.get('password'));
    if (password !== form.get('confirmation')) {
      setPasswordError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    setPasswordError('');
    setMessage('');
    try {
      await api(`/users/${passwordUser._id}/password`, { method: 'PATCH', body: { password } });
      if (passwordUser._id === currentId) {
        window.location.reload();
        return;
      }
      setPasswordUser(null);
      setMessage(
        'Contraseña actualizada. La persona debe volver a ingresar con su nueva contraseña.',
      );
    } catch (e) {
      setPasswordError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(editing ? `/users/${editing._id}` : '/users', {
        method: editing ? 'PATCH' : 'POST',
        body: {
          ...Object.fromEntries(new FormData(e.currentTarget)),
          ...(editing?.role === 'ADMIN' ? {} : { role }),
        },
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
    <div className="team-page">
      <PageTitle
        eyebrow="ACCESOS"
        title="Tu equipo"
        description="Cada persona con su cuenta, cada operación con su responsable."
        action={
          <Button
            variant="contained"
            startIcon={<PersonAddAltOutlined />}
            onClick={() => {
              setEditing(null);
              setRole(
                roleResource.data?.find((r) => r._id === 'MOSTRADOR')?._id ||
                  roleResource.data?.find((r) => r._id !== 'ADMIN')?._id ||
                  '',
              );
              setOpen(true);
              setError('');
            }}
          >
            Agregar persona
          </Button>
        }
      />
      {message && (
        <Alert severity="success" onClose={() => setMessage('')}>
          {message}
        </Alert>
      )}
      {error && !open && <Alert severity="error">{error}</Alert>}
      <ResourceState
        loading={roleResource.loading}
        error={roleResource.error}
        retry={roleResource.reload}
      />
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      <section className="surface team-directory" aria-label="Directorio del equipo">
        <header className="team-directory-heading">
          <div className="team-heading-label">
            <span className="team-heading-icon">
              <PeopleOutline />
            </span>
            <div>
              <h2>Personas y accesos</h2>
              <p>Encontrá una persona y administrá su cuenta.</p>
            </div>
          </div>
          {resource.data && (
            <div className="team-counts">
              <Chip size="small" label={`${users.length} personas`} />
              <Chip
                size="small"
                color="success"
                variant="outlined"
                label={`${users.filter((user) => user.active).length} activas`}
              />
            </div>
          )}
        </header>
        <div className="team-filters">
          <TextField
            className="team-search"
            size="small"
            label="Buscar en el equipo"
            placeholder="Nombre, usuario, email o rol"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchOutlined />
                </InputAdornment>
              ),
              endAdornment: query ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setQuery('')}
                  >
                    <Close fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            }}
          />
          <TextField
            select
            size="small"
            label="Rol"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
          >
            <MenuItem value="">Todos los roles</MenuItem>
            {filterRoles.map(([key, label]) => (
              <MenuItem key={key} value={key}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Estado"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <MenuItem value="all">Todos los estados</MenuItem>
            <MenuItem value="active">Activos</MenuItem>
            <MenuItem value="inactive">Desactivados</MenuItem>
          </TextField>
        </div>
        <div className="team-results">
          <span role="status" aria-live="polite">
            {resource.loading
              ? 'Cargando equipo…'
              : resource.error
                ? 'No se pudo cargar el equipo'
                : `${filtered.length} de ${users.length} personas`}
          </span>
          {hasFilters && (
            <Button size="small" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          )}
        </div>
        <div className="team-grid">
          {filtered.map((u) => (
            <article className={`team-person${u.active ? '' : ' is-inactive'}`} key={u._id}>
              <div className="team-person-heading">
                <span className="team-avatar" aria-hidden="true">
                  {u.name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')
                    .toLocaleUpperCase('es')}
                </span>
                <div className="team-person-name">
                  <h3>{u.name}</h3>
                  <span>
                    {u.username ? `@${u.username}` : 'Sin alias'}
                    {u._id === currentId ? ' · Tu cuenta' : ''}
                  </span>
                </div>
                <Chip
                  size="small"
                  color={u.active ? 'success' : 'default'}
                  variant="outlined"
                  label={u.active ? 'Activo' : 'Desactivado'}
                />
              </div>
              <dl className="team-person-details">
                <div>
                  <dt>Rol</dt>
                  <dd>{u.roleName || roleLabels[u.role] || u.role}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{u.email || 'Sin email registrado'}</dd>
                </div>
              </dl>
              <div className="team-person-actions">
                <Button
                  size="small"
                  startIcon={<EditOutlined />}
                  disabled={busy}
                  onClick={() => {
                    setEditing(u);
                    setRole(u.role);
                    setError('');
                    setOpen(true);
                  }}
                >
                  Editar acceso
                </Button>
                <Button
                  size="small"
                  startIcon={<KeyOutlined />}
                  disabled={busy}
                  onClick={() => {
                    setPasswordUser(u);
                    setPasswordError('');
                  }}
                >
                  Contraseña
                </Button>
                <Button
                  size="small"
                  color={u.active ? 'inherit' : 'success'}
                  disabled={busy || u._id === currentId || u.role === 'ADMIN'}
                  onClick={() => toggle(u)}
                >
                  {u.active ? 'Desactivar' : 'Activar'}
                </Button>
              </div>
            </article>
          ))}
        </div>
        {!resource.loading && !resource.error && !filtered.length && (
          <div className="team-empty">
            <SearchOutlined />
            <h3>{users.length ? 'No encontramos coincidencias' : 'Todavía no hay personas'}</h3>
            <p>
              {users.length
                ? 'Probá con otro nombre, usuario, email o rol, o quitá los filtros.'
                : 'Agregá una persona para comenzar a organizar el equipo.'}
            </p>
            {hasFilters && <Button onClick={clearFilters}>Ver todo el equipo</Button>}
          </div>
        )}
      </section>
      <Dialog
        open={!!passwordUser}
        onClose={() => !busy && setPasswordUser(null)}
        fullWidth
        maxWidth="sm"
      >
        <form onSubmit={changePassword}>
          <DialogTitle>Cambiar contraseña de {passwordUser?.name}</DialogTitle>
          <DialogContent className="form-stack">
            <Alert severity="info">
              Se cerrarán las sesiones abiertas de esta cuenta.
              {passwordUser?._id === currentId ? ' Al guardar, tendrás que volver a ingresar.' : ''}
            </Alert>
            <TextField
              key={`password-${passwordUser?._id}`}
              autoFocus
              disabled={busy}
              label="Nueva contraseña"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              inputProps={{ minLength: 4, maxLength: 72 }}
              helperText="Entre 4 y 72 caracteres. Compartila por un canal seguro."
            />
            <TextField
              key={`confirmation-${passwordUser?._id}`}
              disabled={busy}
              label="Repetir nueva contraseña"
              name="confirmation"
              type="password"
              autoComplete="new-password"
              required
              inputProps={{ minLength: 4, maxLength: 72 }}
            />
            {passwordError && <Alert severity="error">{passwordError}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setPasswordUser(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar contraseña'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={create}>
          <DialogTitle>{editing ? 'Editar acceso' : 'Agregar persona'}</DialogTitle>
          <DialogContent className="form-stack">
            {!editing && (
              <TextField
                label="Nombre"
                name="name"
                required
                inputProps={{ minLength: 2, maxLength: 100 }}
              />
            )}
            <TextField
              label="Usuario / alias"
              name="username"
              required
              defaultValue={editing?.username || ''}
              autoComplete="off"
              helperText="Entre 2 y 40 caracteres: letras sin acentos, números, punto, guion o guion bajo."
              inputProps={{ minLength: 2, maxLength: 40, pattern: '[a-zA-Z0-9._\\-]+' }}
            />
            <TextField
              label="Email (opcional)"
              name="email"
              type="email"
              defaultValue={editing?.email || ''}
              autoComplete="off"
            />
            {!editing && (
              <TextField
                label="Contraseña inicial"
                name="password"
                type="password"
                required
                autoComplete="new-password"
                helperText="Entre 4 y 72 caracteres. Compartila por un canal seguro."
                inputProps={{ minLength: 4, maxLength: 72 }}
              />
            )}
            {editing?.role === 'ADMIN' ? (
              <Alert severity="info">
                El administrador se crea al inicializar el sistema, tiene acceso completo y es el
                único que ve los totales generales de caja y facturación.
              </Alert>
            ) : (
              <TextField
                select
                label="Rol"
                value={role}
                disabled={busy || roleResource.loading}
                onChange={(e) => setRole(e.target.value)}
                helperText="Los accesos se heredan del rol. Podés crearlos y modificarlos en Configuración → Roles y accesos."
              >
                {roleResource.data
                  ?.filter((r) => r._id !== 'ADMIN')
                  .map((r) => (
                    <MenuItem key={r._id} value={r._id}>
                      {r.name}
                    </MenuItem>
                  ))}
              </TextField>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              {editing ? 'Guardar acceso' : 'Crear cuenta'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </div>
  );
}
