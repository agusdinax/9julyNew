import { useTimedNotice } from './useTimedNotice';
import { useState } from 'react';
import { Alert, Button, TextField } from '@mui/material';
import { api, PageTitle, ResourceState, useResource, type StoreSettings } from '@9julio/ui';
export default function SettingsPage() {
  const resource = useResource<StoreSettings>('/settings');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useTimedNotice<string>('');
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api('/settings', {
        method: 'PUT',
        body: Object.fromEntries(new FormData(e.currentTarget)),
      });
      setSuccess('La información de tu web fue actualizada.');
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
        eyebrow="CONTENIDO EDITABLE"
        title="Tu panadería en la web"
        description="Actualizá la información del sitio sin tocar código."
      />
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {resource.data && (
        <form
          className="surface settings-form form-stack"
          onSubmit={save}
          key={JSON.stringify(resource.data)}
        >
          <h2>Identidad y bienvenida</h2>
          <TextField
            label="Nombre del comercio"
            name="businessName"
            defaultValue={resource.data.businessName}
            required
            inputProps={{ minLength: 2, maxLength: 100 }}
          />
          <TextField
            label="Título de bienvenida"
            name="tagline"
            defaultValue={resource.data.tagline}
            inputProps={{ maxLength: 160 }}
          />
          <TextField
            label="Descripción de la panadería"
            name="description"
            multiline
            minRows={3}
            defaultValue={resource.data.description}
            inputProps={{ maxLength: 1000 }}
          />
          <TextField
            label="Aviso superior (promoción o novedad)"
            name="announcement"
            defaultValue={resource.data.announcement}
            inputProps={{ maxLength: 200 }}
          />
          <h2>Contacto y horarios</h2>
          <TextField
            label="Dirección"
            name="address"
            defaultValue={resource.data.address}
            inputProps={{ maxLength: 200 }}
          />
          <TextField
            label="Horarios de atención"
            name="hours"
            defaultValue={resource.data.hours}
            inputProps={{ maxLength: 200 }}
          />
          <div className="form-row">
            <TextField
              label="Teléfono visible"
              name="phone"
              defaultValue={resource.data.phone}
              inputProps={{ maxLength: 40 }}
            />
            <TextField
              label="WhatsApp (ej. 5491123456789)"
              name="whatsapp"
              defaultValue={resource.data.whatsapp}
              helperText="Código de país y número, sin + ni espacios. Vacío para ocultar."
              inputProps={{ pattern: '[0-9]{8,15}|', maxLength: 15 }}
            />
          </div>
          {error && <Alert severity="error">{error}</Alert>}
          {success && <Alert severity="success">{success}</Alert>}
          <div>
            <Button variant="contained" type="submit" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar cambios en la web'}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
