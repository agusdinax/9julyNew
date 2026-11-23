import { useTimedNotice } from './useTimedNotice';
import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, TextField, Chip } from '@mui/material';
import {
  api,
  PageTitle,
  ResourceState,
  useResource,
  currentMenuWeek,
  menuWeekOf,
  menuDate,
  menuCategories,
  type WeeklyMenu,
} from '@9julio/ui';

export default function DailyMenuPage() {
  const [historyPage, setHistoryPage] = useState(1);
  const history = useResource<{
    rows: Pick<WeeklyMenu, 'weekStart' | 'published' | 'revision'>[];
    total: number;
  }>(`/menus?page=${historyPage}`);
  const [week, setWeek] = useState('');
  const [chosenDate, setChosenDate] = useState('');
  const resource = useResource<WeeklyMenu>(`/menus/${week}`, !!week);
  const [draft, setDraft] = useState<WeeklyMenu | null>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useTimedNotice<string>('');
  const dirty = !!draft && JSON.stringify(draft) !== saved;
  useEffect(() => {
    if (history.data && !history.data.rows.length && historyPage > 1)
      setHistoryPage(Math.max(1, Math.ceil(history.data.total / 12)));
  }, [history.data, historyPage]);
  useEffect(() => {
    setDraft(resource.data);
    setSaved(JSON.stringify(resource.data));
  }, [resource.data]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function changeWeek(value: string) {
    if (!value) return;
    const next = menuWeekOf(value);
    if (next === week) {
      setChosenDate(next);
      return;
    }
    if (
      dirty &&
      !window.confirm('Hay cambios sin guardar. ¿Querés descartarlos para cambiar de semana?')
    )
      return;
    setChosenDate(next);
    setDraft(null);
    setWeek(next);
    setError('');
    setSuccess('');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { weekStart, ...body } = draft;
      const result = await api<WeeklyMenu>(`/menus/${weekStart}`, { method: 'PUT', body });
      setDraft(result);
      setSaved(JSON.stringify(result));
      void history.reload();
      setSuccess(
        result.published
          ? result.weekStart > currentMenuWeek()
            ? 'Menú guardado. Se publicará automáticamente al comenzar esa semana.'
            : result.weekStart === currentMenuWeek()
              ? 'Menú guardado y visible en la web esta semana.'
              : 'Menú histórico guardado. La web solo muestra la semana vigente.'
          : 'Menú guardado. No se muestra en la web.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function removeMenu() {
    if (!draft?.revision) return;
    const label = `semana del ${menuDate(week)} de ${week.slice(0, 4)}`;
    if (
      !window.confirm(
        `¿Eliminar el menú de la ${label}?${dirty ? ' También se perderán los cambios sin guardar.' : ''} Esta acción es definitiva.`,
      )
    )
      return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const blank = await api<WeeklyMenu>(`/menus/${week}`, {
        method: 'DELETE',
        body: { revision: draft.revision },
      });
      setDraft(blank);
      setSaved(JSON.stringify(blank));
      setSuccess(`Se eliminó el menú de la ${label}.`);
      await history.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/menus/${week}/pdf`, { credentials: 'include' });
      if (!response.ok)
        throw new Error((await response.json()).message || 'No se pudo descargar el PDF');
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `menu-semana-${week}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="PLANIFICACIÓN SEMANAL"
        title="Menú del día"
        description="Elegí la semana que querés cargar o abrí un menú de las semanas guardadas."
      />
      <div className="surface menu-week-toolbar">
        <form
          className="actions"
          onSubmit={(e) => {
            e.preventDefault();
            changeWeek(chosenDate);
          }}
        >
          <TextField
            label="Elegí un día de la semana"
            type="date"
            value={chosenDate}
            required
            disabled={busy}
            onChange={(e) => setChosenDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Button type="submit" variant="contained" disabled={busy || !chosenDate}>
            Abrir semana
          </Button>
        </form>
        <Button
          disabled={busy}
          onClick={() => {
            const d = new Date((week || currentMenuWeek()) + 'T12:00:00Z');
            d.setUTCDate(d.getUTCDate() - 7);
            changeWeek(d.toISOString().slice(0, 10));
          }}
        >
          Semana anterior
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            const d = new Date((week || currentMenuWeek()) + 'T12:00:00Z');
            d.setUTCDate(d.getUTCDate() + 7);
            changeWeek(d.toISOString().slice(0, 10));
          }}
        >
          Semana siguiente
        </Button>
        <Button disabled={busy} onClick={() => changeWeek(currentMenuWeek())}>
          Esta semana
        </Button>
      </div>
      <section className="surface menu-saved-weeks">
        <div className="surface-heading">
          <div>
            <h2>Semanas guardadas</h2>
            <span className="muted">Seleccioná una semana para ver o editar su menú.</span>
          </div>
        </div>
        <ResourceState loading={history.loading} error={history.error} retry={history.reload} />
        <div className="menu-week-pills">
          {history.data?.rows.map((m) => (
            <Button
              disabled={busy}
              key={m.weekStart}
              variant={week === m.weekStart ? 'contained' : 'outlined'}
              aria-pressed={week === m.weekStart}
              onClick={() => changeWeek(m.weekStart)}
            >
              Semana del {menuDate(m.weekStart)} · {m.weekStart.slice(0, 4)} ·{' '}
              {!m.published
                ? 'Sin publicar'
                : m.weekStart > currentMenuWeek()
                  ? 'Programada'
                  : m.weekStart === currentMenuWeek()
                    ? 'En la web'
                    : 'Histórica'}
            </Button>
          ))}
          {history.data?.total === 0 && (
            <p>Todavía no hay semanas guardadas. Completá el menú y guardalo.</p>
          )}
        </div>
        <div className="actions">
          <Button disabled={historyPage === 1 || busy} onClick={() => setHistoryPage((p) => p - 1)}>
            Anteriores en el listado
          </Button>
          <span>Página {historyPage}</span>
          <Button
            disabled={busy || historyPage * 12 >= (history.data?.total || 0)}
            onClick={() => setHistoryPage((p) => p + 1)}
          >
            Más semanas
          </Button>
        </div>
      </section>
      {week && (
        <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      )}
      {error && (
        <Alert
          severity="error"
          action={
            <Button
              color="inherit"
              onClick={() => {
                if (!dirty || window.confirm('¿Descartar tus cambios y cargar la última versión?'))
                  void resource.reload();
              }}
            >
              Recargar
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {success && <Alert severity="success">{success}</Alert>}
      {draft && (
        <form onSubmit={save} className="menu-editor">
          <fieldset disabled={busy}>
            <div className="surface menu-publish">
              <Chip
                label={`Semana del ${menuDate(week)} · ${week.slice(0, 4)}${draft.revision === 0 ? ' · Nueva, sin guardar' : ''}`}
                variant="outlined"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={draft.published}
                    onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
                  />
                }
                label="Publicar automáticamente cuando esta semana esté vigente"
              />
              <p>
                La web muestra automáticamente la semana vigente. Guardá los cambios para aplicarlos
                y habilitar la descarga.
              </p>
              <Button type="submit" variant="contained" disabled={busy}>
                {busy ? 'Procesando…' : 'Guardar menú'}
              </Button>
              <Button
                disabled={busy || draft.revision === 0 || dirty}
                variant="outlined"
                onClick={download}
              >
                Descargar PDF
              </Button>
              {!!draft.revision && (
                <Button disabled={busy} variant="outlined" color="error" onClick={removeMenu}>
                  Eliminar menú
                </Button>
              )}
              {dirty && <span role="status">Cambios sin guardar</span>}
            </div>
            <div className="menu-days-grid">
              {draft.days.map((day, index) => {
                const update = (patch: Partial<typeof day>) =>
                  setDraft({
                    ...draft,
                    days: draft.days.map((d, i) => (i === index ? { ...d, ...patch } : d)),
                  });
                return (
                  <section className="surface menu-day-editor" key={day.date}>
                    <h2>{menuDate(day.date)}</h2>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={day.closed}
                          onChange={(e) => update({ closed: e.target.checked })}
                        />
                      }
                      label="Sin servicio / feriado"
                    />
                    {day.closed ? (
                      <TextField
                        label="Motivo visible"
                        value={day.closedLabel}
                        onChange={(e) => update({ closedLabel: e.target.value })}
                        required
                        inputProps={{ maxLength: 40 }}
                      />
                    ) : (
                      Object.entries(menuCategories).map(([key, label]) => (
                        <TextField
                          key={key}
                          label={label}
                          multiline
                          minRows={2}
                          value={day[key as keyof typeof menuCategories]}
                          onChange={(e) => update({ [key]: e.target.value })}
                          inputProps={{ maxLength: 240 }}
                        />
                      ))
                    )}
                  </section>
                );
              })}
            </div>
            <div className="surface menu-shared-options">
              <h2>Opciones para todos los días de servicio</h2>
              <TextField
                label="Opciones vegetarianas"
                multiline
                minRows={3}
                value={draft.vegetarian}
                onChange={(e) => setDraft({ ...draft, vegetarian: e.target.value })}
                inputProps={{ maxLength: 600 }}
              />
              <TextField
                label="Opciones de ensaladas"
                multiline
                minRows={3}
                value={draft.salads}
                onChange={(e) => setDraft({ ...draft, salads: e.target.value })}
                inputProps={{ maxLength: 600 }}
              />
              <TextField
                label="Observaciones públicas"
                helperText="Se incluyen en la web y en el PDF."
                multiline
                minRows={2}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                inputProps={{ maxLength: 300 }}
              />
              <Button type="submit" variant="contained" disabled={busy}>
                Guardar menú
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}
