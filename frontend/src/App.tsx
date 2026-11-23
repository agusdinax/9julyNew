import { useState } from 'react';
import { Alert, Button, TextField, Drawer, IconButton, Badge, Snackbar } from '@mui/material';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import Close from '@mui/icons-material/Close';
import Menu from '@mui/icons-material/Menu';
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import ArrowForward from '@mui/icons-material/ArrowForward';
import PlaceOutlined from '@mui/icons-material/PlaceOutlined';
import AccessTime from '@mui/icons-material/AccessTime';
import PhoneOutlined from '@mui/icons-material/PhoneOutlined';
import {
  api,
  Brand,
  Empty,
  money,
  ResourceState,
  useResource,
  type Product,
  type StoreSettings,
} from '@9julio/ui';
import BakeryArt from './BakeryArt';
import ProductGallery from './ProductGallery';
import DailyMenu from './DailyMenu';
export default function App() {
  const catalog = useResource<{ products: Product[]; settings: StoreSettings }>('/public/catalog');
  const [category, setCategory] = useState('Todo');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [notice, setNotice] = useState('');
  const products = catalog.data?.products || [];
  const settings = catalog.data?.settings;
  const selected = products.filter((p) => cart[p._id]);
  const total = selected.reduce((n, p) => n + Math.round(p.priceCents * cart[p._id]), 0);
  const visible = products.filter(
    (p) =>
      (category === 'Todo' || p.category === category) &&
      `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  function add(p: Product) {
    setCart((c) => ({
      ...c,
      [p._id]: Math.min(
        1000,
        Math.round(((c[p._id] || 0) + (p.unit === 'kg' ? 0.25 : 1)) * 1000) / 1000,
      ),
    }));
    setNotice(`${p.name} agregado`);
    setSuccess('');
  }
  async function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const result = await api<{ _id: string }>('/public/orders', {
        method: 'POST',
        body: {
          customerName: data.get('customerName'),
          phone: data.get('phone'),
          note: data.get('note'),
          items: selected.map((p) => ({ productId: p._id, quantity: cart[p._id] })),
        },
      });
      setSuccess(
        `Recibimos tu solicitud #${result._id.slice(-6).toUpperCase()}. Vamos a contactarte para confirmar disponibilidad y coordinar el retiro. Todavía no se realizó ningún pago.`,
      );
      setCart({});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submitInquiry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await api('/public/inquiries', { method: 'POST', body: Object.fromEntries(data) });
      setNotice('Consulta recibida. Te contactaremos al teléfono indicado.');
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="announcement">
        {settings?.announcement || 'PANADERÍA & CONFITERÍA · 9 DE JULIO'}
      </div>
      <header
        className="site-header"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && navOpen) {
            setNavOpen(false);
            event.currentTarget.querySelector<HTMLButtonElement>('.nav-toggle')?.focus();
          }
        }}
      >
        <a href="#inicio" aria-label="Ir al inicio">
          <Brand />
        </a>
        <IconButton
          className="nav-toggle"
          aria-label={navOpen ? 'Cerrar menú' : 'Abrir menú'}
          aria-controls="site-navigation"
          aria-expanded={navOpen}
          onClick={() => setNavOpen(!navOpen)}
        >
          {navOpen ? <Close /> : <Menu />}
        </IconButton>
        <nav
          id="site-navigation"
          aria-label="Navegación principal"
          data-open={navOpen}
          onClick={() => setNavOpen(false)}
        >
          <a href="#menu">Nuestro menú</a>
          <a href="#menu-del-dia">Menú del día</a>
          <a href="#nosotros">Nuestra esencia</a>
          <a href="#contacto">Contacto</a>
        </nav>
        <Button
          className="bag-button"
          variant="outlined"
          startIcon={
            <Badge badgeContent={selected.length} color="primary">
              <ShoppingBagOutlined />
            </Badge>
          }
          onClick={() => setOpen(true)}
        >
          Mi pedido
        </Button>
      </header>
      <main>
        <section id="inicio" className="hero">
          <div className="hero-copy">
            <span className="eyebrow">EL SABOR DE SENTIRSE EN CASA</span>
            <h1>{settings?.tagline || 'Lo de todos los días. Hecho con amor.'}</h1>
            <p>
              {settings?.description ||
                'Panes, facturas y algo rico para compartir. Elegí tus favoritos y prepará tu próximo encuentro.'}
            </p>
            <Button component="a" href="#menu" variant="contained" endIcon={<ArrowForward />}>
              Descubrí nuestro menú
            </Button>
            <div className="hero-note">
              <span>✦</span> Elaboración artesanal <i /> Para compartir
            </div>
          </div>
          <div className="hero-visual">
            <span className="art-label">
              De nuestro horno
              <br />
              <strong>a tu mesa.</strong>
            </span>
            <BakeryArt hero />
            <div className="round-seal">
              HECHO CON
              <br />
              <b>amor</b>
              <br />9 DE JULIO
            </div>
            <small>Ilustración · nuestros productos pueden variar</small>
          </div>
        </section>
        <div className="values-strip">
          <span>Panadería artesanal</span>
          <b>✦</b>
          <span>Pequeños momentos, grandes sabores</span>
          <b>✦</b>
          <span>Hecho para compartir</span>
        </div>
        <DailyMenu />
        <section id="menu" className="menu-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">ELEGÍ TU PRÓXIMO FAVORITO</span>
              <h2>Algo rico te espera.</h2>
            </div>
            <p>
              Armá tu pedido y coordinamos el retiro.
              <br />
              Precios en pesos argentinos.
            </p>
          </div>
          <div className="catalog-toolbar">
            <div className="categories" role="group" aria-label="Categorías">
              {['Todo', ...new Set(products.map((p) => p.category))].map((c) => (
                <button
                  key={c}
                  className={category === c ? 'selected' : ''}
                  onClick={() => setCategory(c)}
                >
                  {c}
                </button>
              ))}
            </div>
            <TextField
              label="Buscar un antojo"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="search"
            />
          </div>
          <ResourceState loading={catalog.loading} error={catalog.error} retry={catalog.reload} />
          <div className="product-grid">
            {visible.map((p) => (
              <article className="product-card" key={p._id}>
                <ProductGallery product={p} />
                <div className="product-info">
                  <span className="eyebrow">{p.category}</span>
                  <h3>{p.name}</h3>
                  <p>{p.description}</p>
                  <div className="product-bottom">
                    <div>
                      <strong>{money(p.priceCents)}</strong>
                      <small>por {p.unit}</small>
                    </div>
                    <IconButton
                      color="primary"
                      className="add-product"
                      aria-label={`Agregar ${p.name}`}
                      onClick={() => add(p)}
                    >
                      <Add />
                    </IconButton>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {!catalog.loading && !catalog.error && !visible.length && (
            <Empty>No encontramos productos para esta búsqueda.</Empty>
          )}
        </section>
        <section id="nosotros" className="story">
          <span className="eyebrow">NUESTRA ESENCIA</span>
          <h2>
            El encuentro empieza
            <br />
            con algo rico.
          </h2>
          <p>
            El desayuno sin apuro, el mate de la tarde, la mesa que se llena. Queremos estar en esos
            pequeños momentos que hacen grande tu día.
          </p>
          <Brand />
        </section>
        <section id="contacto" className="contact-section">
          <div>
            <span className="eyebrow">ESTAMOS CERCA</span>
            <h2>
              ¿Qué preparamos
              <br />
              para vos?
            </h2>
            <p>
              Pedidos especiales, celebraciones o una consulta.
              <br />
              Dejanos tu mensaje y te contactamos.
            </p>
            {settings?.address && (
              <p className="contact-line">
                <PlaceOutlined />
                {settings.address}
              </p>
            )}
            {settings?.hours && (
              <p className="contact-line">
                <AccessTime />
                {settings.hours}
              </p>
            )}
            {settings?.phone && (
              <p className="contact-line">
                <PhoneOutlined />
                {settings.phone}
              </p>
            )}
            {settings?.whatsapp && (
              <Button
                component="a"
                href={`https://wa.me/${settings.whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                variant="outlined"
              >
                Consultar por WhatsApp
              </Button>
            )}
          </div>
          <form onSubmit={submitInquiry} className="contact-form">
            <h3>Hablemos</h3>
            <TextField
              label="Tu nombre"
              name="customerName"
              required
              inputProps={{ minLength: 2, maxLength: 100 }}
            />
            <TextField
              label="Teléfono de contacto"
              name="phone"
              required
              type="tel"
              inputProps={{ minLength: 8, maxLength: 30 }}
            />
            <TextField
              label="¿En qué podemos ayudarte?"
              name="message"
              required
              multiline
              minRows={3}
              inputProps={{ minLength: 10, maxLength: 2000 }}
            />
            {error && !open && <Alert severity="error">{error}</Alert>}
            <Button disabled={busy} type="submit" variant="contained">
              {busy ? 'Enviando…' : 'Enviar consulta'}
            </Button>
            <small>Usamos tus datos únicamente para responder esta consulta.</small>
          </form>
        </section>
      </main>
      <footer>
        <Brand small />
        <span>El sabor de lo artesanal.</span>
        <span>
          © {new Date().getFullYear()} {settings?.businessName || '9 de Julio'}
        </span>
      </footer>
      <Drawer anchor="right" open={open} onClose={() => !busy && setOpen(false)}>
        <div className="cart">
          <div className="cart-heading">
            <h2>Tu pedido</h2>
            <IconButton aria-label="Cerrar pedido" onClick={() => setOpen(false)} disabled={busy}>
              <Close />
            </IconButton>
          </div>
          {success && <Alert severity="success">{success}</Alert>}
          {!selected.length && !success && (
            <Empty>Tu bolsa está esperando algo rico. Agregá productos del menú.</Empty>
          )}
          {selected.map((p) => (
            <div className="cart-line" key={p._id}>
              <div>
                <strong>{p.name}</strong>
                <small>
                  {money(p.priceCents)} / {p.unit}
                </small>
                <div className="quantity">
                  <IconButton
                    disabled={busy}
                    size="small"
                    aria-label={`Quitar ${p.name}`}
                    onClick={() =>
                      setCart((c) => ({
                        ...c,
                        [p._id]: Math.max(
                          0,
                          Math.round((c[p._id] - (p.unit === 'kg' ? 0.25 : 1)) * 1000) / 1000,
                        ),
                      }))
                    }
                  >
                    <Remove />
                  </IconButton>
                  <span>
                    {cart[p._id]} {p.unit}
                  </span>
                  <IconButton
                    disabled={busy}
                    size="small"
                    aria-label={`Sumar ${p.name}`}
                    onClick={() => add(p)}
                  >
                    <Add />
                  </IconButton>
                </div>
              </div>
              <strong>{money(Math.round(p.priceCents * cart[p._id]))}</strong>
            </div>
          ))}
          {!!selected.length && (
            <>
              <div className="cart-total">
                <span>Total estimado</span>
                <strong>{money(total)}</strong>
              </div>
              <Alert severity="info">
                Solicitud para retiro. Confirmamos disponibilidad y horario por teléfono.
              </Alert>
              <form onSubmit={submitOrder} className="order-form">
                <TextField
                  required
                  name="customerName"
                  label="Tu nombre"
                  inputProps={{ minLength: 2, maxLength: 100 }}
                />
                <TextField
                  required
                  name="phone"
                  label="Tu teléfono"
                  type="tel"
                  inputProps={{ minLength: 8, maxLength: 30 }}
                />
                <TextField
                  name="note"
                  label="Aclaraciones (opcional)"
                  multiline
                  rows={2}
                  inputProps={{ maxLength: 500 }}
                />
                {error && <Alert severity="error">{error}</Alert>}
                <Button type="submit" variant="contained" disabled={busy}>
                  {busy ? 'Enviando…' : 'Solicitar pedido'}
                </Button>
                <small>Tus datos se utilizan para coordinar este pedido.</small>
              </form>
            </>
          )}
        </div>
      </Drawer>
      <Snackbar
        open={!!notice}
        autoHideDuration={3500}
        onClose={() => setNotice('')}
        message={notice}
      />
    </>
  );
}
