import { PageTitle } from '@9julio/ui';
import { useState } from 'react';
import { Tab, Tabs } from '@mui/material';
import Discounts from './Discounts';
import RolesPage from './RolesPage';
import PaymentMethods from './PaymentMethods';
import ExpenseCategories from './ExpenseCategories';
import '../configuration.css';

export default function ConfigurationPage() {
  const [tab, setTab] = useState('payments');
  return (
    <div className="configuration-page">
      <PageTitle
        eyebrow="ADMINISTRACIÓN"
        title="Configuración"
        description="Administrá los roles y accesos, los medios de pago, los descuentos y los tipos de gasto."
      />
      <Tabs
        className="report-tabs"
        value={tab}
        onChange={(_, value) => setTab(value)}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="Secciones de configuración"
      >
        <Tab
          value="payments"
          label="Medios de pago"
          id="config-payments"
          aria-controls="configuration-content"
        />
        <Tab
          value="discounts"
          label="Descuentos"
          id="config-discounts"
          aria-controls="configuration-content"
        />
        <Tab
          value="expenses"
          label="Tipos de gasto"
          id="config-expenses"
          aria-controls="configuration-content"
        />
        <Tab
          value="roles"
          label="Roles y accesos"
          id="config-roles"
          aria-controls="configuration-content"
        />
      </Tabs>
      <div id="configuration-content" role="tabpanel" aria-labelledby={`config-${tab}`}>
        {tab === 'roles' && <RolesPage />}
        {tab === 'payments' && <PaymentMethods />}
        {tab === 'discounts' && <Discounts />}
        {tab === 'expenses' && <ExpenseCategories />}
      </div>
    </div>
  );
}
